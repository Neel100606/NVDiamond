import { Router } from 'express';
import { pool } from '../db.js';

const router = Router();

// Newest first. Optional filters: ?action=jangad.issue&entity=lot&limit=200
router.get('/', async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 200, 1000);
  const where = [];
  const params = [];
  if (req.query.action) {
    params.push(String(req.query.action));
    where.push(`action = $${params.length}`);
  }
  if (req.query.entity) {
    params.push(String(req.query.entity));
    where.push(`entity = $${params.length}`);
  }
  params.push(limit);
  const { rows } = await pool.query(
    `SELECT * FROM audit_log ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY created_at DESC, id DESC
      LIMIT $${params.length}`,
    params,
  );
  res.json(rows);
});

export default router;
