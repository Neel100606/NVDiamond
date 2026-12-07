import { Router } from 'express';
import { pool } from '../db.js';
import { audit } from '../audit.js';
import { isValidPacketCode } from '../barcode.js';

const router = Router();
const round2 = (n) => Math.round(n * 100) / 100;

// Owner dashboard: one call gives every number on the screen.
router.get('/', async (_req, res) => {
  const [lots, status, byKarigar, overdue, byStage, turnaround, lastStage] = await Promise.all([
    pool.query(`
      SELECT COUNT(*) AS lot_count,
             COALESCE(SUM(total_carats), 0) AS rough_carats,
             COALESCE(SUM(total_carats * COALESCE(purchase_rate, 0)), 0) AS rough_cost
        FROM lots`),
    pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE holder_worker_id IS NULL AND polished_at IS NULL) AS in_office,
        COUNT(*) FILTER (WHERE holder_worker_id IS NOT NULL) AS with_karigar,
        COUNT(*) FILTER (WHERE polished_at IS NOT NULL) AS polished,
        COALESCE(SUM(carats) FILTER (WHERE polished_at IS NOT NULL), 0) AS polished_carats
        FROM packets`),
    // WIP value: carats out with each karigar, valued at the lot's purchase rate.
    pool.query(`
      SELECT w.id, w.name,
             COUNT(p.id) AS packets,
             COALESCE(SUM(p.carats), 0) AS carats,
             COALESCE(SUM(p.carats * COALESCE(l.purchase_rate, 0)), 0) AS wip_value,
             COUNT(p.id) FILTER (
               WHERE s.expected_days IS NOT NULL
                 AND p.holder_since < now() - make_interval(days => s.expected_days)
             ) AS overdue
        FROM workers w
        LEFT JOIN packets p ON p.holder_worker_id = w.id
        LEFT JOIN lots l ON l.id = p.lot_id
        LEFT JOIN stages s ON s.id = p.current_stage_id
       WHERE w.active
       GROUP BY w.id, w.name
       ORDER BY w.name`),
    // Packets held longer than their stage's expected days.
    pool.query(`
      SELECT p.code, w.name AS karigar, s.name AS stage, s.expected_days,
             ROUND(EXTRACT(EPOCH FROM (now() - p.holder_since)) / 86400, 1) AS days_out
        FROM packets p
        JOIN workers w ON w.id = p.holder_worker_id
        JOIN stages s ON s.id = p.current_stage_id
       WHERE s.expected_days IS NOT NULL
         AND p.holder_since < now() - make_interval(days => s.expected_days)
       ORDER BY days_out DESC`),
    // Packets currently at each stage.
    pool.query(`
      SELECT s.id, s.position, s.name,
             COUNT(p.id) AS packets,
             COALESCE(SUM(p.carats), 0) AS carats
        FROM stages s
        LEFT JOIN packets p ON p.current_stage_id = s.id AND p.polished_at IS NULL
       GROUP BY s.id ORDER BY s.position`),
    // Average days from issue to return, per karigar.
    pool.query(`
      SELECT w.name,
             ROUND(AVG(EXTRACT(EPOCH FROM (r.created_at - i.created_at)) / 86400)::numeric, 1) AS avg_days,
             COUNT(*) AS returns
        FROM packet_events r
        JOIN LATERAL (
          SELECT created_at FROM packet_events i
           WHERE i.packet_id = r.packet_id AND i.event_type = 'issue' AND i.created_at <= r.created_at
           ORDER BY i.created_at DESC, i.id DESC LIMIT 1
        ) i ON true
        JOIN workers w ON w.id = r.worker_id
       WHERE r.event_type = 'return'
       GROUP BY w.name
       ORDER BY w.name`),
    pool.query('SELECT id, name FROM stages ORDER BY position DESC LIMIT 1'),
  ]);

  const roughCarats = Number(lots.rows[0].rough_carats);
  const polishedCarats = Number(status.rows[0].polished_carats);
  res.json({
    rough: {
      lots: Number(lots.rows[0].lot_count),
      carats: round2(roughCarats),
      cost: round2(Number(lots.rows[0].rough_cost)),
    },
    packets: {
      in_office: Number(status.rows[0].in_office),
      with_karigar: Number(status.rows[0].with_karigar),
      polished: Number(status.rows[0].polished),
    },
    yield: {
      // Polished carats as a share of all rough carats bought. Only meaningful once
      // the owner has approved some polished packets.
      polished_carats: round2(polishedCarats),
      yield_pct: roughCarats > 0 ? round2((polishedCarats / roughCarats) * 100) : null,
    },
    wip_by_karigar: byKarigar.rows.map((r) => ({
      worker_id: r.id,
      name: r.name,
      packets: Number(r.packets),
      carats: round2(Number(r.carats)),
      wip_value: round2(Number(r.wip_value)),
      overdue: Number(r.overdue),
    })),
    overdue: overdue.rows.map((r) => ({
      code: r.code, karigar: r.karigar, stage: r.stage,
      expected_days: r.expected_days, days_out: Number(r.days_out),
    })),
    stages: byStage.rows.map((r) => ({
      position: r.position, name: r.name,
      packets: Number(r.packets), carats: round2(Number(r.carats)),
    })),
    turnaround: turnaround.rows.map((r) => ({
      name: r.name, avg_days: Number(r.avg_days), returns: Number(r.returns),
    })),
    final_stage: lastStage.rows[0]?.name ?? null,
  });
});

// Owner approves a packet as polished stock. Only allowed after the last stage,
// and only while the packet is in the office.
router.post('/polish/:code', async (req, res) => {
  const code = req.params.code.toUpperCase();
  if (!isValidPacketCode(code)) return res.status(400).json({ error: 'not a valid packet code' });

  const { rows: last } = await pool.query('SELECT id, name FROM stages ORDER BY position DESC LIMIT 1');
  const { rows } = await pool.query(
    `UPDATE packets
        SET polished_at = now(), status = 'polished'
      WHERE code = $1
        AND holder_worker_id IS NULL
        AND polished_at IS NULL
        AND current_stage_id = $2
      RETURNING code, carats, pieces`,
    [code, last[0].id],
  );
  if (!rows[0]) {
    return res.status(409).json({
      error: `${code} can only be approved as polished after "${last[0].name}" and when it is in the office`,
    });
  }
  await audit(null, { action: 'packet.polish', entity: 'packet', entityId: code, details: { carats: rows[0].carats } });
  res.json(rows[0]);
});

export default router;
