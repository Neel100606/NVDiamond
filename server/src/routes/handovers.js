import { Router } from 'express';
import { pool } from '../db.js';
import { isValidPacketCode } from '../barcode.js';
import { handOver } from '../movements.js';
import { isManager } from '../scope.js';

const router = Router();

// Who can receive packets, as the logged-in user is allowed to see them.
// Admin: every active manager and karigar. Manager: themselves and their own karigars.
router.get('/receivers', async (req, res) => {
  const owner = !isManager(req);
  const managers = owner
    ? (await pool.query("SELECT id, username FROM users WHERE role = 'manager' AND active ORDER BY username")).rows
    : [{ id: req.user.id, username: req.user.username }];
  const karigars = (await pool.query(
    `SELECT id, name, manager_id FROM workers WHERE active ${owner ? '' : 'AND manager_id = $1'} ORDER BY name`,
    owner ? [] : [req.user.id],
  )).rows;
  res.json({ managers, karigars });
});

// Hand packets over. Body:
// { items: [{ code, carats, pieces }], to_kind: 'office'|'manager'|'karigar', to_id?, stage_id?,
//   override_reason?, note? }
router.post('/', async (req, res) => {
  const { items, to_kind, to_id, stage_id, override_reason, note } = req.body ?? {};
  if (!Array.isArray(items) || items.length === 0) return res.status(400).json({ error: 'no packets given' });
  const clean = items.map((i) => ({ code: String(i.code ?? '').toUpperCase(), carats: i.carats, pieces: i.pieces }));
  if (!clean.every((i) => isValidPacketCode(i.code))) return res.status(400).json({ error: 'every packet needs a valid code' });

  const result = await handOver({
    items: clean,
    to: { kind: to_kind, id: to_id },
    stageId: stage_id,
    overrideReason: override_reason ? String(override_reason).trim() : null,
    note: note ? String(note).trim() : null,
    user: req.user,
  });
  res.status(201).json(result);
});

// Slip: every packet in one handover batch.
router.get('/batch/:no', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT h.*, p.code, p.kind, p.shape, p.colour, p.clarity,
            s.name AS stage_name,
            COALESCE(fw.name, fu.username, 'Office') AS from_name,
            COALESCE(tw.name, tu.username, 'Office') AS to_name,
            tu.id AS to_user_id, fu.id AS from_user_id
       FROM handovers h
       JOIN packets p ON p.id = h.packet_id
       LEFT JOIN stages s ON s.id = h.stage_id
       LEFT JOIN workers fw ON h.from_kind = 'karigar' AND fw.id = h.from_id
       LEFT JOIN users fu ON h.from_kind = 'manager' AND fu.id = h.from_id
       LEFT JOIN workers tw ON h.to_kind = 'karigar' AND tw.id = h.to_id
       LEFT JOIN users tu ON h.to_kind = 'manager' AND tu.id = h.to_id
      WHERE h.batch_no = $1
      ORDER BY p.code`,
    [req.params.no.toUpperCase()],
  );
  if (rows.length === 0) return res.status(404).json({ error: 'slip not found' });
  // A manager sees a slip only if one of its packets went through them.
  if (isManager(req) && !rows.some((r) => r.from_user_id === req.user.id || r.to_user_id === req.user.id)) {
    return res.status(404).json({ error: 'slip not found' });
  }
  res.json({ batch_no: rows[0].batch_no, created_at: rows[0].created_at, actor: rows[0].actor, rows });
});

export default router;
