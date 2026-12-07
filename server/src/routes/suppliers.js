import { Router } from 'express';
import { pool } from '../db.js';
import { audit } from '../audit.js';

const router = Router();

// Suppliers: the companies that sell rough to the business.
router.get('/', async (_req, res) => {
  const { rows } = await pool.query(`
    SELECT s.*, COUNT(l.id) AS lot_count
      FROM suppliers s
      LEFT JOIN lots l ON l.supplier_id = s.id
     GROUP BY s.id
     ORDER BY s.name`);
  res.json(rows);
});

router.post('/', async (req, res) => {
  const name = String(req.body?.name ?? '').trim();
  const phone = String(req.body?.phone ?? '').trim() || null;
  const city = String(req.body?.city ?? '').trim() || null;
  if (!name) return res.status(400).json({ error: 'supplier name is required' });

  const exists = await pool.query('SELECT 1 FROM suppliers WHERE lower(name) = lower($1)', [name]);
  if (exists.rowCount > 0) return res.status(409).json({ error: `supplier "${name}" is already added` });

  const { rows } = await pool.query(
    'INSERT INTO suppliers (name, phone, city) VALUES ($1, $2, $3) RETURNING *',
    [name, phone, city],
  );
  await audit(null, { action: 'supplier.create', entity: 'supplier', entityId: rows[0].id, details: { name } });
  res.status(201).json(rows[0]);
});

export default router;
