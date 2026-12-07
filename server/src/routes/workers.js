import { Router } from 'express';
import { pool } from '../db.js';
import { hashPin } from '../pin.js';
import { audit } from '../audit.js';
import { isManager } from '../scope.js';

const router = Router();

// List active karigars. A manager sees only the karigars assigned to them.
// The PIN hash is never sent to the client.
router.get('/', async (req, res) => {
  const params = [];
  let where = 'WHERE active';
  if (isManager(req)) {
    params.push(req.user.id);
    where += ` AND manager_id = $1`;
  }
  const { rows } = await pool.query(
    `SELECT id, name, grade, active, manager_id, created_at FROM workers ${where} ORDER BY name`,
    params,
  );
  res.json(rows);
});

// Add a karigar. PIN must be 4 to 8 digits. The owner can assign a manager at the same time.
router.post('/', async (req, res) => {
  const { name, grade, pin, manager_id } = req.body ?? {};
  if (!name || typeof name !== 'string') return res.status(400).json({ error: 'name is required' });
  if (!/^\d{4,8}$/.test(String(pin ?? ''))) {
    return res.status(400).json({ error: 'PIN must be 4 to 8 digits' });
  }
  const { rows } = await pool.query(
    `INSERT INTO workers (name, grade, pin_hash, manager_id) VALUES ($1, $2, $3, $4)
     RETURNING id, name, grade, active, manager_id, created_at`,
    [name, grade ?? null, hashPin(pin), manager_id ?? null],
  );
  await audit(null, { action: 'worker.create', entity: 'worker', entityId: rows[0].id, details: { name, grade: grade ?? null } });
  res.status(201).json(rows[0]);
});

// Owner assigns a karigar to a manager (or clears it with manager_id: null).
router.patch('/:id', async (req, res) => {
  const { manager_id } = req.body ?? {};
  if (manager_id !== null && manager_id !== undefined) {
    const { rows: m } = await pool.query("SELECT id FROM users WHERE id = $1 AND role = 'manager' AND active", [manager_id]);
    if (!m[0]) return res.status(404).json({ error: 'manager not found' });
  }
  const { rows } = await pool.query(
    `UPDATE workers SET manager_id = $2 WHERE id = $1
     RETURNING id, name, grade, active, manager_id, created_at`,
    [req.params.id, manager_id ?? null],
  );
  if (!rows[0]) return res.status(404).json({ error: 'karigar not found' });
  await audit(null, { action: 'worker.assign', entity: 'worker', entityId: rows[0].id, details: { manager_id: manager_id ?? null } });
  res.json(rows[0]);
});

export default router;
