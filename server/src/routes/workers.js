import { Router } from 'express';
import { pool } from '../db.js';
import { hashPin } from '../pin.js';
import { audit } from '../audit.js';

const router = Router();

// List active karigars. The PIN hash is never sent to the client.
router.get('/', async (_req, res) => {
  const { rows } = await pool.query(
    'SELECT id, name, grade, active, created_at FROM workers WHERE active ORDER BY name',
  );
  res.json(rows);
});

// Add a karigar. PIN must be 4 to 8 digits.
router.post('/', async (req, res) => {
  const { name, grade, pin } = req.body ?? {};
  if (!name || typeof name !== 'string') return res.status(400).json({ error: 'name is required' });
  if (!/^\d{4,8}$/.test(String(pin ?? ''))) {
    return res.status(400).json({ error: 'PIN must be 4 to 8 digits' });
  }
  const { rows } = await pool.query(
    'INSERT INTO workers (name, grade, pin_hash) VALUES ($1, $2, $3) RETURNING id, name, grade, active, created_at',
    [name, grade ?? null, hashPin(pin)],
  );
  await audit(null, { action: 'worker.create', entity: 'worker', entityId: rows[0].id, details: { name, grade: grade ?? null } });
  res.status(201).json(rows[0]);
});

export default router;
