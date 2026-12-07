// Wage rules: which rate applies, how much a return earns, and the payroll month.
const INDIA = 'Asia/Kolkata';

// The payroll month (YYYY-MM) in Indian time, so a return at 1 a.m. IST
// is not counted in the previous month because of the UTC clock.
export function currentMonth(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: INDIA, year: 'numeric', month: '2-digit' })
    .formatToParts(date);
  const y = parts.find((p) => p.type === 'year').value;
  const m = parts.find((p) => p.type === 'month').value;
  return `${y}-${m}`;
}

export function monthOf(isoDate) {
  return String(isoDate).slice(0, 7);
}

const round2 = (n) => Math.round(n * 100) / 100;

// Find the rate for a stage at a given carat weight. The band is min <= carats < max.
// If several rows match, the one with the latest effective date wins.
async function findRate(client, stageId, carats) {
  const { rows } = await client.query(
    `SELECT * FROM wage_rates
      WHERE stage_id = $1
        AND effective_from <= CURRENT_DATE
        AND min_carats <= $2
        AND (max_carats IS NULL OR $2 < max_carats)
      ORDER BY effective_from DESC, min_carats DESC, id DESC
      LIMIT 1`,
    [stageId, carats],
  );
  return rows[0] ?? null;
}

// Record what a karigar earned for one returned packet.
// Returns null when no rate is set for that stage and weight, so the return still goes through.
export async function recordEarning(client, { eventId, workerId, stageId, carats, pieces, code }) {
  const rate = await findRate(client, stageId, carats);
  if (!rate) return { missingRate: true, code };

  const quantity = rate.basis === 'carat' ? carats : pieces;
  const amount = round2(quantity * Number(rate.rate));
  await client.query(
    `INSERT INTO earnings (packet_event_id, worker_id, stage_id, basis, quantity, rate, amount, period_month)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [eventId, workerId, stageId, rate.basis, quantity, rate.rate, amount, currentMonth()],
  );
  return { amount, code };
}
