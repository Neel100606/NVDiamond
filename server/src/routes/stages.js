import { Router } from 'express';
import { pool } from '../db.js';
import { audit } from '../audit.js';

const router = Router();

// The pipeline, in order.
router.get('/', async (_req, res) => {
  const { rows } = await pool.query('SELECT * FROM stages ORDER BY position');
  res.json(rows);
});

// Owner sets the loss limit and expected days for a stage.
// max_loss_pct: null means no limit.
router.patch('/:id', async (req, res) => {
  const { max_loss_pct, expected_days } = req.body ?? {};
  if (max_loss_pct !== undefined && max_loss_pct !== null && !(Number(max_loss_pct) >= 0)) {
    return res.status(400).json({ error: 'max_loss_pct must be 0 or more, or null' });
  }
  const { rows } = await pool.query(
    `UPDATE stages
        SET max_loss_pct  = CASE WHEN $2::boolean THEN $3 ELSE max_loss_pct END,
            expected_days = CASE WHEN $4::boolean THEN $5 ELSE expected_days END
      WHERE id = $1
      RETURNING *`,
    [
      req.params.id,
      max_loss_pct !== undefined, max_loss_pct ?? null,
      expected_days !== undefined, expected_days ?? null,
    ],
  );
  if (!rows[0]) return res.status(404).json({ error: 'stage not found' });
  await audit(null, { action: 'stage.update', entity: 'stage', entityId: rows[0].id, details: { max_loss_pct, expected_days } });
  res.json(rows[0]);
});

export default router;
