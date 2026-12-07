import { Router } from 'express';
import { pool } from '../db.js';
import { audit } from '../audit.js';
import { isValidPacketCode } from '../barcode.js';

const router = Router();

// Owner assigns packets to a manager. The manager must accept them before acting on them.
// Body: { codes: [...], manager_id }
router.post('/', async (req, res) => {
  const { codes, manager_id } = req.body ?? {};
  if (!Array.isArray(codes) || codes.length === 0) return res.status(400).json({ error: 'codes must be a non-empty list' });
  const clean = codes.map((c) => String(c).toUpperCase());
  if (!clean.every(isValidPacketCode)) return res.status(400).json({ error: 'codes must be valid packet codes' });

  const { rows: mgr } = await pool.query(
    "SELECT id, username FROM users WHERE id = $1 AND role = 'manager' AND active",
    [manager_id],
  );
  if (!mgr[0]) return res.status(404).json({ error: 'manager not found' });

  const { rows } = await pool.query(
    `UPDATE packets SET manager_id = $1, manager_accepted_at = NULL, status = 'with_manager'
      WHERE code = ANY($2) AND holder_worker_id IS NULL AND polished_at IS NULL
      RETURNING code`,
    [mgr[0].id, clean],
  );
  if (rows.length !== clean.length) {
    const ok = new Set(rows.map((r) => r.code));
    const missing = clean.filter((c) => !ok.has(c));
    return res.status(409).json({
      error: 'some packets cannot be assigned (not found, with a karigar, or polished)',
      missing,
    });
  }
  await audit(null, { action: 'packet.assign', entity: 'manager', entityId: mgr[0].id, details: { manager: mgr[0].username, codes: clean } });
  res.status(201).json({ manager: mgr[0].username, assigned: clean });
});

export default router;
