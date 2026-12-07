import { Router } from 'express';
import { pool } from '../db.js';
import { currentMonth, monthOf } from '../wages.js';
import { audit } from '../audit.js';

const router = Router();
const MONTH_RE = /^\d{4}-\d{2}$/;

// ---- Rate card ----------------------------------------------------------

router.get('/rates', async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT r.*, s.name AS stage_name
       FROM wage_rates r JOIN stages s ON s.id = r.stage_id
      ORDER BY s.position, r.basis, r.min_carats, r.effective_from DESC`,
  );
  res.json(rows);
});

// Body: { stage_id, basis: 'carat'|'piece', rate, min_carats?, max_carats?, effective_from? }
router.post('/rates', async (req, res) => {
  const { stage_id, basis, rate, min_carats, max_carats, effective_from } = req.body ?? {};
  if (!stage_id) return res.status(400).json({ error: 'stage_id is required' });
  if (!['carat', 'piece'].includes(basis)) return res.status(400).json({ error: 'basis must be carat or piece' });
  if (!(Number(rate) >= 0)) return res.status(400).json({ error: 'rate must be 0 or more' });
  const min = Number(min_carats ?? 0);
  if (!(min >= 0)) return res.status(400).json({ error: 'min_carats must be 0 or more' });
  const max = max_carats === undefined || max_carats === null || max_carats === '' ? null : Number(max_carats);
  if (max !== null && !(max > min)) return res.status(400).json({ error: 'max_carats must be greater than min_carats' });

  const { rows } = await pool.query(
    `INSERT INTO wage_rates (stage_id, basis, min_carats, max_carats, rate, effective_from)
     VALUES ($1, $2, $3, $4, $5, COALESCE($6::date, CURRENT_DATE))
     RETURNING *`,
    [stage_id, basis, min, max, rate, effective_from ?? null],
  );
  await audit(null, { action: 'rate.create', entity: 'wage_rate', entityId: rows[0].id, details: { stage_id, basis, rate, min, max } });
  res.status(201).json(rows[0]);
});

// ---- Advances and deductions -------------------------------------------

// Body: { worker_id, amount, note?, given_on? (YYYY-MM-DD) }
router.post('/advances', async (req, res) => {
  const { worker_id, amount, note, given_on } = req.body ?? {};
  if (!worker_id) return res.status(400).json({ error: 'worker_id is required' });
  if (!(Number(amount) > 0)) return res.status(400).json({ error: 'amount must be greater than 0' });
  const on = given_on || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const { rows } = await pool.query(
    `INSERT INTO advances (worker_id, amount, note, given_on, period_month)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [worker_id, amount, note ?? null, on, monthOf(on)],
  );
  await audit(null, { action: 'advance.create', entity: 'worker', entityId: worker_id, details: { amount, note: note ?? null } });
  res.status(201).json(rows[0]);
});

// Body: { worker_id, amount, reason, on_date? (YYYY-MM-DD) }
router.post('/deductions', async (req, res) => {
  const { worker_id, amount, reason, on_date } = req.body ?? {};
  if (!worker_id) return res.status(400).json({ error: 'worker_id is required' });
  if (!(Number(amount) > 0)) return res.status(400).json({ error: 'amount must be greater than 0' });
  if (!reason) return res.status(400).json({ error: 'reason is required' });
  const on = on_date || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const { rows } = await pool.query(
    `INSERT INTO deductions (worker_id, amount, reason, on_date, period_month)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [worker_id, amount, reason, on, monthOf(on)],
  );
  await audit(null, { action: 'deduction.create', entity: 'worker', entityId: worker_id, details: { amount, reason } });
  res.status(201).json(rows[0]);
});

// ---- Payroll ------------------------------------------------------------

// Every active karigar for one month: earnings, advances, deductions, net payable.
router.get('/payroll', async (req, res) => {
  const month = req.query.month || currentMonth();
  if (!MONTH_RE.test(month)) return res.status(400).json({ error: 'month must look like 2026-12' });

  const { rows } = await pool.query(
    `SELECT w.id, w.name, w.grade,
            COALESCE((SELECT SUM(amount) FROM earnings e  WHERE e.worker_id = w.id AND e.period_month = $1), 0) AS earnings,
            COALESCE((SELECT SUM(amount) FROM advances a  WHERE a.worker_id = w.id AND a.period_month = $1), 0) AS advances,
            COALESCE((SELECT SUM(amount) FROM deductions d WHERE d.worker_id = w.id AND d.period_month = $1), 0) AS deductions
       FROM workers w
      WHERE w.active
      ORDER BY w.name`,
    [month],
  );
  const lines = rows.map((r) => {
    const earnings = Number(r.earnings);
    const advances = Number(r.advances);
    const deductions = Number(r.deductions);
    return {
      worker_id: r.id,
      name: r.name,
      grade: r.grade,
      earnings,
      advances,
      deductions,
      net_payable: Math.round((earnings - advances - deductions) * 100) / 100,
    };
  });
  res.json({ month, lines });
});

// One karigar's payslip detail for a month.
router.get('/payroll/:workerId', async (req, res) => {
  const month = req.query.month || currentMonth();
  if (!MONTH_RE.test(month)) return res.status(400).json({ error: 'month must look like 2026-12' });
  const workerId = Number(req.params.workerId);

  const { rows: w } = await pool.query('SELECT id, name, grade FROM workers WHERE id = $1', [workerId]);
  if (!w[0]) return res.status(404).json({ error: 'karigar not found' });

  const { rows: earnings } = await pool.query(
    `SELECT e.id, e.amount, e.basis, e.quantity, e.rate, e.created_at,
            p.code AS packet_code, s.name AS stage_name
       FROM earnings e
       JOIN packet_events ev ON ev.id = e.packet_event_id
       JOIN packets p ON p.id = ev.packet_id
       JOIN stages s ON s.id = e.stage_id
      WHERE e.worker_id = $1 AND e.period_month = $2
      ORDER BY e.created_at`,
    [workerId, month],
  );
  const { rows: advances } = await pool.query(
    'SELECT * FROM advances WHERE worker_id = $1 AND period_month = $2 ORDER BY given_on, id',
    [workerId, month],
  );
  const { rows: deductions } = await pool.query(
    'SELECT * FROM deductions WHERE worker_id = $1 AND period_month = $2 ORDER BY on_date, id',
    [workerId, month],
  );

  const sum = (list) => list.reduce((t, x) => t + Number(x.amount), 0);
  const totals = {
    earnings: Math.round(sum(earnings) * 100) / 100,
    advances: Math.round(sum(advances) * 100) / 100,
    deductions: Math.round(sum(deductions) * 100) / 100,
  };
  totals.net_payable = Math.round((totals.earnings - totals.advances - totals.deductions) * 100) / 100;

  res.json({ worker: w[0], month, earnings, advances, deductions, totals });
});

export default router;
