import { Router } from 'express';
import { pool } from '../db.js';
import { isValidPacketCode } from '../barcode.js';
import { issueBatch, returnBatch } from '../movements.js';
import { checkPackets, checkWorker, isManager } from '../scope.js';

const router = Router();

// Every jangad, newest first (the list page). A manager sees only their karigars' slips.
router.get('/', async (req, res) => {
  const params = [];
  let where = '';
  if (isManager(req)) {
    params.push(req.user.id);
    where = 'WHERE w.manager_id = $1';
  }
  const { rows } = await pool.query(`
    SELECT j.*, w.name AS worker_name, s.name AS stage_name
    FROM jangads j
    JOIN workers w ON w.id = j.worker_id
    JOIN stages s ON s.id = j.stage_id
    ${where}
    ORDER BY j.id DESC
    LIMIT 200
  `, params);
  res.json(rows);
});

// One jangad with its packets (the printable slip).
router.get('/:no', async (req, res) => {
  const { rows: head } = await pool.query(
    `SELECT j.*, w.name AS worker_name, s.name AS stage_name, w.manager_id AS worker_manager_id
       FROM jangads j
       JOIN workers w ON w.id = j.worker_id
       JOIN stages s ON s.id = j.stage_id
      WHERE j.jangad_no = $1`,
    [req.params.no.toUpperCase()],
  );
  if (!head[0]) return res.status(404).json({ error: 'jangad not found' });
  if (isManager(req) && head[0].worker_manager_id !== req.user.id) {
    return res.status(404).json({ error: 'jangad not found' });
  }

  const { rows: packets } = await pool.query(
    `SELECT p.code, p.kind, e.carats_before, e.pieces_before, e.carats_after, e.pieces_after,
            e.loss_pct, e.alert, e.alert_reason, e.override_reason
       FROM packet_events e
       JOIN packets p ON p.id = e.packet_id
      WHERE e.jangad_id = $1
      ORDER BY p.code`,
    [head[0].id],
  );
  res.json({ ...head[0], packets });
});

// Issue many packets to one karigar in one slip.
// Body: { codes: [...], worker_id, pin, stage_id?, override_reason? }
router.post('/issue', async (req, res) => {
  const { codes, worker_id, pin, stage_id, override_reason } = req.body ?? {};
  if (!Array.isArray(codes) || !codes.every((c) => isValidPacketCode(String(c).toUpperCase()))) {
    return res.status(400).json({ error: 'codes must be a list of valid packet codes' });
  }
  if (!worker_id || !pin) return res.status(400).json({ error: 'worker_id and pin are required' });
  const upper = codes.map((c) => c.toUpperCase());
  await checkPackets(req, upper);
  await checkWorker(req, Number(worker_id));
  const result = await issueBatch({
    codes: codes.map((c) => c.toUpperCase()),
    workerId: worker_id,
    pin,
    stageId: stage_id,
    overrideReason: override_reason,
  });
  res.status(201).json(result);
});

// Return many packets from one karigar in one slip.
// Body: { items: [{ code, carats, pieces }], override_reason? }
router.post('/return', async (req, res) => {
  const { items, override_reason } = req.body ?? {};
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'items must be a non-empty list' });
  }
  for (const it of items) {
    if (!isValidPacketCode(String(it.code ?? '').toUpperCase())) {
      return res.status(400).json({ error: `invalid packet code: ${it.code}` });
    }
    if (!(Number(it.carats) >= 0) || !Number.isInteger(Number(it.pieces)) || Number(it.pieces) < 0) {
      return res.status(400).json({ error: `carats and pieces are required for ${it.code}` });
    }
  }
  await checkPackets(req, items.map((it) => it.code.toUpperCase()));
  const result = await returnBatch({
    items: items.map((it) => ({
      code: it.code.toUpperCase(),
      carats: Number(it.carats),
      pieces: Number(it.pieces),
    })),
    overrideReason: override_reason,
  });
  res.status(201).json(result);
});

export default router;
