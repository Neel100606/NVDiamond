import { Router } from 'express';
import { pool } from '../db.js';
import { barcodeSvg, isValidPacketCode } from '../barcode.js';
import { issueBatch, returnBatch } from '../movements.js';
import { audit } from '../audit.js';
import { checkPackets, checkWorker, isManager } from '../scope.js';

const router = Router();

// Packet fields plus current stage, holder, and manager names, used by list and lookup.
const PACKET_SELECT = `
  SELECT p.*, l.supplier,
         s.name AS stage_name,
         w.name AS holder_name,
         mu.username AS manager_name
  FROM packets p
  JOIN lots l ON l.id = p.lot_id
  LEFT JOIN stages s ON s.id = p.current_stage_id
  LEFT JOIN workers w ON w.id = p.holder_worker_id
  LEFT JOIN users mu ON mu.id = p.manager_id`;

// A manager sees only their packets. For a packet that is not theirs, return 404,
// so a manager cannot even tell that it exists.
function hideForManager(req, packet) {
  return !isManager(req) || (packet && packet.manager_id === req.user.id);
}

// List packets. ?unlabeled=1 shows packets whose label was never printed.
router.get('/', async (req, res) => {
  const where = [];
  const params = [];
  if (req.query.unlabeled === '1') where.push('p.label_printed_at IS NULL');
  if (isManager(req)) {
    params.push(req.user.id);
    where.push(`p.manager_id = $${params.length}`);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const { rows } = await pool.query(`${PACKET_SELECT} ${clause} ORDER BY p.id DESC LIMIT 500`, params);
  res.json(rows);
});

// Look up a packet by its barcode value (what the scanner sends).
router.get('/by-code/:code', async (req, res) => {
  const code = req.params.code.toUpperCase();
  if (!isValidPacketCode(code)) {
    return res.status(400).json({ error: 'not a valid packet code (check digit failed)' });
  }
  const { rows } = await pool.query(`${PACKET_SELECT} WHERE p.code = $1`, [code]);
  if (!rows[0] || !hideForManager(req, rows[0])) return res.status(404).json({ error: 'packet not found' });
  res.json(rows[0]);
});

// Barcode image for one packet, as SVG. Used on the print page.
router.get('/by-code/:code/label.svg', async (req, res) => {
  const code = req.params.code.toUpperCase();
  if (!isValidPacketCode(code)) return res.status(400).send('invalid code');
  res.type('image/svg+xml').send(barcodeSvg(code));
});

// Record that a label was printed (so unlabeled packets can be found later).
router.post('/by-code/:code/label-printed', async (req, res) => {
  const code = req.params.code.toUpperCase();
  const { rowCount } = await pool.query(
    'UPDATE packets SET label_printed_at = COALESCE(label_printed_at, now()) WHERE code = $1',
    [code],
  );
  if (rowCount === 0) return res.status(404).json({ error: 'packet not found' });
  res.json({ ok: true });
});

// Manager accepts a packet the owner assigned to them. Only then can they issue or return it.
router.post('/by-code/:code/accept', async (req, res) => {
  const code = req.params.code.toUpperCase();
  if (!isValidPacketCode(code)) return res.status(400).json({ error: 'not a valid packet code' });
  if (!isManager(req)) return res.status(403).json({ error: 'only a manager accepts packets' });
  const { rows } = await pool.query(
    `UPDATE packets SET manager_accepted_at = now()
      WHERE code = $1 AND manager_id = $2 AND manager_accepted_at IS NULL
      RETURNING code`,
    [code, req.user.id],
  );
  if (!rows[0]) return res.status(409).json({ error: `${code} is not waiting for your acceptance` });
  await audit(null, { action: 'packet.accept', entity: 'packet', entityId: code });
  res.json({ ok: true, code });
});

// Full history of a packet: every issue and return, oldest first.
router.get('/by-code/:code/history', async (req, res) => {
  const code = req.params.code.toUpperCase();
  if (!isValidPacketCode(code)) return res.status(400).json({ error: 'not a valid packet code' });
  const { rows: owner } = await pool.query('SELECT manager_id FROM packets WHERE code = $1', [code]);
  if (!owner[0] || !hideForManager(req, owner[0])) return res.status(404).json({ error: 'packet not found' });
  const { rows } = await pool.query(
    `SELECT e.*, s.name AS stage_name, w.name AS worker_name
       FROM packet_events e
       JOIN packets p ON p.id = e.packet_id
       JOIN stages s ON s.id = e.stage_id
       JOIN workers w ON w.id = e.worker_id
      WHERE p.code = $1
      ORDER BY e.created_at, e.id`,
    [code],
  );
  res.json(rows);
});

// Issue a packet to a karigar for the next stage.
// Body: { worker_id, pin, stage_id?, override_reason? }
router.post('/by-code/:code/issue', async (req, res) => {
  const code = req.params.code.toUpperCase();
  if (!isValidPacketCode(code)) return res.status(400).json({ error: 'not a valid packet code' });
  const { worker_id, pin, stage_id, override_reason } = req.body ?? {};
  if (!worker_id || !pin) return res.status(400).json({ error: 'worker_id and pin are required' });
  await checkPackets(req, [code]);
  await checkWorker(req, Number(worker_id));
  // A single issue is a batch of one, so it also gets its own jangad.
  const result = await issueBatch({
    codes: [code],
    workerId: worker_id,
    pin,
    stageId: stage_id,
    overrideReason: override_reason,
  });
  res.status(201).json(result);
});

// Return a packet from a karigar with the weighed carats and piece count.
// Body: { carats, pieces, override_reason? }
router.post('/by-code/:code/return', async (req, res) => {
  const code = req.params.code.toUpperCase();
  if (!isValidPacketCode(code)) return res.status(400).json({ error: 'not a valid packet code' });
  const { carats, pieces, override_reason } = req.body ?? {};
  if (!(Number(carats) >= 0) || !Number.isInteger(Number(pieces)) || Number(pieces) < 0) {
    return res.status(400).json({ error: 'carats and pieces are required' });
  }
  await checkPackets(req, [code]);
  const result = await returnBatch({
    items: [{ code, carats: Number(carats), pieces: Number(pieces) }],
    overrideReason: override_reason,
  });
  res.status(201).json(result);
});

export default router;
