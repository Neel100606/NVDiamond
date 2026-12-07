import { Router } from 'express';
import { pool } from '../db.js';
import { hashPin } from '../pin.js';
import { audit } from '../audit.js';

const router = Router();

// Owner-only (enforced by the policy in auth.js). Lists logins without password hashes.
router.get('/', async (_req, res) => {
  const { rows } = await pool.query('SELECT id, username, role, active, created_at FROM users ORDER BY username');
  res.json(rows);
});

// Body: { username, password, role: 'owner' | 'manager' }
router.post('/', async (req, res) => {
  const username = String(req.body?.username ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');
  const role = req.body?.role;
  if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
    return res.status(400).json({ error: 'username: 3 to 30 letters, digits, dot, dash or underscore' });
  }
  if (password.length < 8) return res.status(400).json({ error: 'password must be at least 8 characters' });
  if (!['owner', 'manager'].includes(role)) return res.status(400).json({ error: 'role must be owner or manager' });

  const { rows } = await pool.query(
    `INSERT INTO users (username, password_hash, role) VALUES ($1, $2, $3)
     ON CONFLICT (username) DO NOTHING
     RETURNING id, username, role, active, created_at`,
    [username, hashPin(password), role],
  );
  if (!rows[0]) return res.status(409).json({ error: 'that username already exists' });
  await audit(null, { action: 'user.create', entity: 'user', entityId: rows[0].id, details: { username, role } });
  res.status(201).json(rows[0]);
});

export default router;
