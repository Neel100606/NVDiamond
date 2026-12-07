import { Router } from 'express';
import { pool } from '../db.js';
import { barcodeSvg, isValidPacketCode } from '../barcode.js';
import { issueBatch, returnBatch } from '../movements.js';

const router = Router();

// Packet fields plus current stage and holder names, used by list and lookup.
const PACKET_SELECT = `
  SELECT p.*, l.supplier,
         s.name AS stage_name,
         w.name AS holder_name
  FROM packets p
  JOIN lots l ON l.id = p.lot_id
  LEFT JOIN stages s ON s.id = p.current_stage_id
  LEFT JOIN workers w ON w.id = p.holder_worker_id`;

// List packets. ?unlabeled=1 shows packets whose label was never printed.
router.get('/', async (req, res) => {
  const where = req.query.unlabeled === '1' ? 'WHERE p.label_printed_at IS NULL' : '';
  const { rows } = await pool.query(`${PACKET_SELECT} ${where} ORDER BY p.id DESC LIMIT 500`);
  res.json(rows);
});

// Look up a packet by its barcode value (what the scanner sends).
router.get('/by-code/:code', async (req, res) => {
  const code = req.params.code.toUpperCase();
  if (!isValidPacketCode(code)) {
    return res.status(400).json({ error: 'not a valid packet code (check digit failed)' });
  }
  const { rows } = await pool.query(`${PACKET_SELECT} WHERE p.code = $1`, [code]);
  if (!rows[0]) return res.status(404).json({ error: 'packet not found' });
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

// Full history of a packet: every issue and return, oldest first.
router.get('/by-code/:code/history', async (req, res) => {
  const code = req.params.code.toUpperCase();
  if (!isValidPacketCode(code)) return res.status(400).json({ error: 'not a valid packet code' });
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
  const result = await returnBatch({
    items: [{ code, carats: Number(carats), pieces: Number(pieces) }],
    overrideReason: override_reason,
  });
  res.status(201).json(result);
});

export default router;
