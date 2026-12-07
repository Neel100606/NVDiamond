// Business rules for moving packets between the office and karigars.
// A movement is always a batch: every packet in the batch goes on one jangad (transfer slip).
// A single packet is just a batch of one. Each batch runs in one transaction,
// so either every packet moves or none does.
import { withTransaction } from './db.js';
import { verifyPin } from './pin.js';
import { recordEarning } from './wages.js';
import { audit } from './audit.js';

export class RuleError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

const round2 = (n) => Math.round(n * 100) / 100;

// Lock a packet row by its barcode value so two scans cannot change it at the same time.
async function lockPacket(client, code) {
  const packet = (await client.query('SELECT * FROM packets WHERE code = $1 FOR UPDATE', [code])).rows[0];
  if (!packet) throw new RuleError(404, `packet ${code} not found`, { packet_code: code });
  return packet;
}

// Create the jangad row with a sequential number like JG-000007.
async function createJangad(client, { direction, workerId, stageId, packetCount, totalCarats, totalPieces }) {
  const { rows: seq } = await client.query("SELECT nextval('jangad_no_seq') AS seq");
  const jangadNo = `JG-${String(seq[0].seq).padStart(6, '0')}`;
  const { rows } = await client.query(
    `INSERT INTO jangads (jangad_no, direction, worker_id, stage_id, packet_count, total_carats, total_pieces)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING *`,
    [jangadNo, direction, workerId, stageId, packetCount, totalCarats, totalPieces],
  );
  return rows[0];
}

// Issue a batch of packets to one karigar for one stage.
// stageId: optional. Without it, each packet goes to its next stage in order,
// and all packets in the batch must share the same next stage.
export function issueBatch({ codes, workerId, pin, stageId, overrideReason }) {
  if (!Array.isArray(codes) || codes.length === 0) throw new RuleError(400, 'no packets given');
  if (new Set(codes).size !== codes.length) throw new RuleError(400, 'the same packet appears twice');

  return withTransaction(async (client) => {
    const worker = (await client.query('SELECT * FROM workers WHERE id = $1 AND active', [workerId])).rows[0];
    if (!worker) throw new RuleError(404, 'karigar not found');
    if (!verifyPin(pin, worker.pin_hash)) throw new RuleError(401, 'wrong PIN');

    const stages = (await client.query('SELECT * FROM stages ORDER BY position')).rows;
    const nextStageFor = (packet) => {
      const nextPosition = packet.current_stage_id
        ? stages.find((s) => s.id === packet.current_stage_id).position + 1
        : 1;
      return stages.find((s) => s.position === nextPosition);
    };

    const requestedStage = stageId ? stages.find((s) => s.id === Number(stageId)) : null;
    if (stageId && !requestedStage) throw new RuleError(404, 'stage not found');

    const packets = [];
    for (const code of codes) {
      const packet = await lockPacket(client, code);
      if (packet.holder_worker_id) {
        throw new RuleError(409, `${code} is already with a karigar; return it first`, { packet_code: code });
      }
      const next = nextStageFor(packet);
      if (!next) throw new RuleError(409, `${code} has finished every stage`, { packet_code: code });

      const target = requestedStage ?? next;
      if (target.id !== next.id && !overrideReason) {
        throw new RuleError(409, `${code} must go to "${next.name}" next; give an override reason to skip`, {
          packet_code: code,
          expected_stage: next.name,
        });
      }
      packets.push({ packet, target });
    }

    // One jangad is one stage, so every packet must be going to the same stage.
    const stageIds = new Set(packets.map((p) => p.target.id));
    if (stageIds.size > 1) {
      throw new RuleError(409, 'these packets are at different stages; split them into separate jangads');
    }
    const stage = packets[0].target;

    const totals = packets.reduce(
      (t, { packet }) => ({ carats: t.carats + Number(packet.carats), pieces: t.pieces + Number(packet.pieces) }),
      { carats: 0, pieces: 0 },
    );
    const jangad = await createJangad(client, {
      direction: 'issue',
      workerId: worker.id,
      stageId: stage.id,
      packetCount: packets.length,
      totalCarats: round2(totals.carats),
      totalPieces: totals.pieces,
    });

    for (const { packet } of packets) {
      await client.query(
        `UPDATE packets
           SET holder_worker_id = $1, holder_since = now(), current_stage_id = $2, status = 'with_karigar'
         WHERE id = $3`,
        [worker.id, stage.id, packet.id],
      );
      await client.query(
        `INSERT INTO packet_events
           (packet_id, event_type, stage_id, worker_id, carats_before, pieces_before, override_reason, jangad_id)
         VALUES ($1, 'issue', $2, $3, $4, $5, $6, $7)`,
        [packet.id, stage.id, worker.id, packet.carats, packet.pieces, overrideReason ?? null, jangad.id],
      );
    }
    await audit(client, {
      action: 'jangad.issue',
      entity: 'jangad',
      entityId: jangad.jangad_no,
      details: { karigar: worker.name, stage: stage.name, codes, override_reason: overrideReason ?? null },
    });
    return { jangad, count: packets.length };
  });
}

// Return a batch of packets from one karigar, with the weighed carats and pieces for each.
// Every problem in the batch is listed. The batch is refused until an override reason is given.
export function returnBatch({ items, overrideReason }) {
  if (!Array.isArray(items) || items.length === 0) throw new RuleError(400, 'no packets given');
  const codes = items.map((i) => i.code);
  if (new Set(codes).size !== codes.length) throw new RuleError(400, 'the same packet appears twice');

  return withTransaction(async (client) => {
    const prepared = [];
    for (const item of items) {
      const packet = await lockPacket(client, item.code);
      if (!packet.holder_worker_id) {
        throw new RuleError(409, `${item.code} is not with a karigar`, { packet_code: item.code });
      }
      const issue = (
        await client.query(
          `SELECT * FROM packet_events WHERE packet_id = $1 AND event_type = 'issue'
           ORDER BY created_at DESC, id DESC LIMIT 1`,
          [packet.id],
        )
      ).rows[0];
      const stage = (await client.query('SELECT * FROM stages WHERE id = $1', [packet.current_stage_id])).rows[0];
      prepared.push({ packet, issue, stage, carats: item.carats, pieces: item.pieces });
    }

    // A jangad comes back from one karigar at one stage.
    const holders = new Set(prepared.map((p) => p.packet.holder_worker_id));
    const stages = new Set(prepared.map((p) => p.stage.id));
    if (holders.size > 1) throw new RuleError(409, 'these packets are with different karigars; return them separately');
    if (stages.size > 1) throw new RuleError(409, 'these packets are at different stages; return them separately');

    // Check each packet for problems.
    const alerts = [];
    for (const p of prepared) {
      const before = Number(p.issue.carats_before);
      const loss = before > 0 ? round2(((before - p.carats) / before) * 100) : 0;
      const problems = [];
      if (p.carats > before) {
        problems.push(`${p.packet.code}: weight went UP from ${before} ct to ${p.carats} ct`);
      } else if (p.stage.max_loss_pct !== null && loss > Number(p.stage.max_loss_pct)) {
        problems.push(`${p.packet.code}: loss ${loss}% is above the ${p.stage.name} limit of ${p.stage.max_loss_pct}%`);
      }
      if (Number(p.pieces) !== Number(p.issue.pieces_before)) {
        problems.push(`${p.packet.code}: piece count ${p.pieces} does not match ${p.issue.pieces_before} issued`);
      }
      p.loss = loss;
      p.problems = problems;
      alerts.push(...problems);
    }
    if (alerts.length > 0 && !overrideReason) {
      throw new RuleError(409, 'return needs an override reason: ' + alerts.join('; '), { alerts });
    }

    const totals = prepared.reduce(
      (t, p) => ({ carats: t.carats + p.carats, pieces: t.pieces + Number(p.pieces) }),
      { carats: 0, pieces: 0 },
    );
    const jangad = await createJangad(client, {
      direction: 'return',
      workerId: prepared[0].packet.holder_worker_id,
      stageId: prepared[0].stage.id,
      packetCount: prepared.length,
      totalCarats: round2(totals.carats),
      totalPieces: totals.pieces,
    });

    const missingRates = [];
    for (const p of prepared) {
      const alert = p.problems.length > 0;
      await client.query(
        `UPDATE packets
           SET carats = $1, pieces = $2, holder_worker_id = NULL, holder_since = NULL, status = 'in_office'
         WHERE id = $3`,
        [p.carats, p.pieces, p.packet.id],
      );
      const { rows: ev } = await client.query(
        `INSERT INTO packet_events
           (packet_id, event_type, stage_id, worker_id, carats_before, pieces_before,
            carats_after, pieces_after, loss_pct, alert, alert_reason, override_reason, jangad_id)
         VALUES ($1, 'return', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         RETURNING id`,
        [
          p.packet.id,
          p.stage.id,
          p.issue.worker_id,
          p.issue.carats_before,
          p.issue.pieces_before,
          p.carats,
          p.pieces,
          p.loss,
          alert,
          alert ? p.problems.join('; ') : null,
          overrideReason ?? null,
          jangad.id,
        ],
      );

      // Wages: what this karigar earns for the stage, at the rate in force now.
      const earning = await recordEarning(client, {
        eventId: ev[0].id,
        workerId: p.issue.worker_id,
        stageId: p.stage.id,
        carats: p.carats,
        pieces: Number(p.pieces),
        code: p.packet.code,
      });
      if (earning.missingRate) missingRates.push(`${p.packet.code} (${p.stage.name})`);
    }
    await audit(client, {
      action: 'jangad.return',
      entity: 'jangad',
      entityId: jangad.jangad_no,
      details: {
        stage: prepared[0].stage.name,
        codes: prepared.map((p) => p.packet.code),
        alerts,
        override_reason: overrideReason ?? null,
        missing_rates: missingRates,
      },
    });
    return { jangad, count: prepared.length, alerts, missing_rates: missingRates };
  });
}
