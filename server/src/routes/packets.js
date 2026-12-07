import { Router } from 'express';
import { pool } from '../db.js';
import { barcodeSvg, isValidPacketCode } from '../barcode.js';
import { audit } from '../audit.js';
import { isManager } from '../scope.js';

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
  // Packets that left the workplace are history only: hidden unless asked for.
  if (req.query.include !== 'all') where.push(`p.status NOT IN ('sent_out', 'removed')`);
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

// Admin types the details the barcode does not carry (shape, colour, clarity, note).
router.patch('/by-code/:code/details', async (req, res) => {
  const code = req.params.code.toUpperCase();
  if (!isValidPacketCode(code)) return res.status(400).json({ error: 'not a valid packet code' });
  const clean = (v) => (v == null ? null : String(v).trim() || null);
  const d = req.body ?? {};
  const { rows } = await pool.query(
    `UPDATE packets SET shape = $2, colour = $3, clarity = $4, packet_note = $5
      WHERE code = $1 RETURNING *`,
    [code, clean(d.shape), clean(d.colour), clean(d.clarity), clean(d.packet_note)],
  );
  if (!rows[0]) return res.status(404).json({ error: 'packet not found' });
  await audit(null, { action: 'packet.details', entity: 'packet', entityId: code });
  res.json(rows[0]);
});

// Remove a packet from the workplace, with a reason. Only when it is in the office.
router.post('/by-code/:code/remove', async (req, res) => {
  const code = req.params.code.toUpperCase();
  if (!isValidPacketCode(code)) return res.status(400).json({ error: 'not a valid packet code' });
  const reason = String(req.body?.reason ?? '').trim();
  if (!reason) return res.status(400).json({ error: 'a reason is required to remove a packet' });
  const { rows } = await pool.query(
    `UPDATE packets SET status = 'removed', removed_at = now(), removed_reason = $2
      WHERE code = $1 AND holder_worker_id IS NULL AND status NOT IN ('sent_out', 'removed')
      RETURNING code`,
    [code, reason],
  );
  if (!rows[0]) return res.status(409).json({ error: `${code} is with a karigar or has already left; return it first` });
  await audit(null, { action: 'packet.remove', entity: 'packet', entityId: code, details: { reason } });
  res.json({ ok: true });
});

// Send a finished packet out of the workplace. Only when it is in the office.
router.post('/by-code/:code/sent-out', async (req, res) => {
  const code = req.params.code.toUpperCase();
  if (!isValidPacketCode(code)) return res.status(400).json({ error: 'not a valid packet code' });
  const { rows } = await pool.query(
    `UPDATE packets SET status = 'sent_out', sent_out_at = now()
      WHERE code = $1 AND holder_worker_id IS NULL AND status NOT IN ('sent_out', 'removed')
      RETURNING code`,
    [code],
  );
  if (!rows[0]) return res.status(409).json({ error: `${code} is with a karigar or has already left; return it first` });
  await audit(null, { action: 'packet.sent_out', entity: 'packet', entityId: code });
  res.json({ ok: true });
});

// Lifeline of a packet: every handover, oldest first. A manager sees it only for their own packets.
router.get('/by-code/:code/history', async (req, res) => {
  const code = req.params.code.toUpperCase();
  if (!isValidPacketCode(code)) return res.status(400).json({ error: 'not a valid packet code' });
  const { rows: owner } = await pool.query('SELECT manager_id FROM packets WHERE code = $1', [code]);
  if (!owner[0] || !hideForManager(req, owner[0])) return res.status(404).json({ error: 'packet not found' });
  const { rows } = await pool.query(
    `SELECT h.*, s.name AS stage_name,
            COALESCE(fw.name, fu.username, 'Office') AS from_name,
            COALESCE(tw.name, tu.username, 'Office') AS to_name
       FROM handovers h
       JOIN packets p ON p.id = h.packet_id
       LEFT JOIN stages s ON s.id = h.stage_id
       LEFT JOIN workers fw ON h.from_kind = 'karigar' AND fw.id = h.from_id
       LEFT JOIN users fu ON h.from_kind = 'manager' AND fu.id = h.from_id
       LEFT JOIN workers tw ON h.to_kind = 'karigar' AND tw.id = h.to_id
       LEFT JOIN users tu ON h.to_kind = 'manager' AND tu.id = h.to_id
      WHERE p.code = $1
      ORDER BY h.created_at, h.id`,
    [code],
  );
  res.json(rows);
});

export default router;
