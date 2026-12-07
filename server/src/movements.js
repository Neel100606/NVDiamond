// Business rules for moving packets between karigars and checking weight.
// Route handlers call these; each runs inside one transaction.
import { withTransaction } from './db.js';
import { verifyPin } from './pin.js';

export class RuleError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

const round2 = (n) => Math.round(n * 100) / 100;

// Issue a packet to a karigar for the next stage in the pipeline.
// The karigar's PIN is checked so a packet cannot be issued to someone else by mistake.
export function issuePacket({ code, workerId, pin, stageId, overrideReason }) {
  return withTransaction(async (client) => {
    const packet = (
      await client.query('SELECT * FROM packets WHERE code = $1 FOR UPDATE', [code])
    ).rows[0];
    if (!packet) throw new RuleError(404, 'packet not found');
    if (packet.holder_worker_id) {
      throw new RuleError(409, 'packet is already with a karigar; return it first');
    }

    const worker = (await client.query('SELECT * FROM workers WHERE id = $1 AND active', [workerId])).rows[0];
    if (!worker) throw new RuleError(404, 'karigar not found');
    if (!verifyPin(pin, worker.pin_hash)) throw new RuleError(401, 'wrong PIN');

    const stages = (await client.query('SELECT * FROM stages ORDER BY position')).rows;
    const nextPosition = packet.current_stage_id
      ? stages.find((s) => s.id === packet.current_stage_id).position + 1
      : 1;
    const nextStage = stages.find((s) => s.position === nextPosition);
    if (!nextStage) throw new RuleError(409, 'packet has finished every stage');

    // Issuing a stage out of order is allowed only with a written reason.
    const requestedStage = stageId ? stages.find((s) => s.id === Number(stageId)) : nextStage;
    if (!requestedStage) throw new RuleError(404, 'stage not found');
    if (requestedStage.id !== nextStage.id && !overrideReason) {
      throw new RuleError(409, `packet must go to "${nextStage.name}" next; give an override reason to skip`, {
        expected_stage: nextStage.name,
      });
    }

    await client.query(
      `UPDATE packets
         SET holder_worker_id = $1, holder_since = now(), current_stage_id = $2, status = 'with_karigar'
       WHERE id = $3`,
      [worker.id, requestedStage.id, packet.id],
    );

    const { rows } = await client.query(
      `INSERT INTO packet_events
         (packet_id, event_type, stage_id, worker_id, carats_before, pieces_before, override_reason)
       VALUES ($1, 'issue', $2, $3, $4, $5, $6)
       RETURNING *`,
      [packet.id, requestedStage.id, worker.id, packet.carats, packet.pieces, overrideReason ?? null],
    );
    return rows[0];
  });
}

// Return a packet from a karigar: record the weight and piece count, and check for problems.
// If something is wrong, the return is refused (409) until an override reason is given.
export function returnPacket({ code, carats, pieces, overrideReason }) {
  return withTransaction(async (client) => {
    const packet = (
      await client.query('SELECT * FROM packets WHERE code = $1 FOR UPDATE', [code])
    ).rows[0];
    if (!packet) throw new RuleError(404, 'packet not found');
    if (!packet.holder_worker_id) throw new RuleError(409, 'packet is not with a karigar');

    const issue = (
      await client.query(
        `SELECT * FROM packet_events WHERE packet_id = $1 AND event_type = 'issue'
         ORDER BY created_at DESC, id DESC LIMIT 1`,
        [packet.id],
      )
    ).rows[0];
    const stage = (await client.query('SELECT * FROM stages WHERE id = $1', [packet.current_stage_id])).rows[0];

    const before = Number(issue.carats_before);
    const loss = before > 0 ? round2(((before - carats) / before) * 100) : 0;

    // Work out every problem with this return.
    const problems = [];
    if (carats > before) {
      problems.push(`weight went UP from ${before} ct to ${carats} ct`);
    } else if (stage.max_loss_pct !== null && loss > Number(stage.max_loss_pct)) {
      problems.push(`loss ${loss}% is above the ${stage.name} limit of ${stage.max_loss_pct}%`);
    }
    if (Number(pieces) !== Number(issue.pieces_before)) {
      problems.push(`piece count ${pieces} does not match ${issue.pieces_before} issued`);
    }

    const alert = problems.length > 0;
    if (alert && !overrideReason) {
      throw new RuleError(409, 'return needs an override reason: ' + problems.join('; '), {
        alerts: problems,
        loss_pct: loss,
      });
    }

    await client.query(
      `UPDATE packets
         SET carats = $1, pieces = $2, holder_worker_id = NULL, holder_since = NULL, status = 'in_office'
       WHERE id = $3`,
      [carats, pieces, packet.id],
    );

    const { rows } = await client.query(
      `INSERT INTO packet_events
         (packet_id, event_type, stage_id, worker_id, carats_before, pieces_before,
          carats_after, pieces_after, loss_pct, alert, alert_reason, override_reason)
       VALUES ($1, 'return', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING *`,
      [
        packet.id,
        stage.id,
        issue.worker_id,
        before,
        issue.pieces_before,
        carats,
        pieces,
        loss,
        alert,
        alert ? problems.join('; ') : null,
        overrideReason ?? null,
      ],
    );
    return rows[0];
  });
}
