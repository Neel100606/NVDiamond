// Handovers: every move of a packet between the office, a manager and a karigar.
// One handover = one entry. The weight and piece count typed at the handover are the
// weight the packet has now, and they are the "before" for the next person.
// A batch is many packets handed to one receiver; all of them share one slip number.
// The whole batch runs in one transaction: either every packet moves or none does.
import { withTransaction } from './db.js';
import { audit } from './audit.js';

export class RuleError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

const round2 = (n) => Math.round(n * 100) / 100;
const KINDS = ['office', 'manager', 'karigar'];

// Lock a packet row so two handovers cannot change it at the same time.
async function lockPacket(client, code) {
  const packet = (await client.query('SELECT * FROM packets WHERE code = $1 FOR UPDATE', [code])).rows[0];
  if (!packet) throw new RuleError(404, `packet ${code} not found`, { packet_code: code });
  if (packet.status === 'sent_out' || packet.status === 'removed') {
    throw new RuleError(409, `${code} has left the workplace (${packet.status.replace('_', ' ')}) and cannot be moved`, { packet_code: code });
  }
  return packet;
}

// Where a packet is now: with a karigar, with a manager, or in the office.
function holderOf(packet) {
  if (packet.holder_worker_id) return { kind: 'karigar', id: packet.holder_worker_id };
  if (packet.manager_id) return { kind: 'manager', id: packet.manager_id };
  return { kind: 'office', id: null };
}

// Money-free rules for who may give to whom:
//  - the admin can move anything anywhere;
//  - a manager can only give their own packets to their own karigars, and take them back;
//  - a karigar can only hand packets back to a manager (never straight to another karigar).
export function handOver({ items, to, stageId, overrideReason, note, user }) {
  if (!Array.isArray(items) || items.length === 0) throw new RuleError(400, 'no packets given');
  const codes = items.map((i) => String(i.code).toUpperCase());
  if (new Set(codes).size !== codes.length) throw new RuleError(400, 'the same packet appears twice');
  for (const it of items) {
    if (!(Number(it.carats) >= 0)) throw new RuleError(400, `${it.code}: enter the weight in carats`);
    if (!Number.isInteger(Number(it.pieces)) || Number(it.pieces) < 0) {
      throw new RuleError(400, `${it.code}: enter the number of pieces`);
    }
  }
  if (!KINDS.includes(to?.kind)) throw new RuleError(400, 'choose who receives the packets');
  const isOwner = user.role === 'owner';
  const toId = to.kind === 'office' ? null : Number(to.id);
  if (to.kind !== 'office' && !(toId > 0)) throw new RuleError(400, 'choose who receives the packets');
  if (!isOwner && to.kind === 'office') throw new RuleError(403, 'only the admin can put packets back in the office');
  if (!isOwner && to.kind === 'manager' && toId !== user.id) throw new RuleError(403, 'you can only take packets to yourself');

  return withTransaction(async (client) => {
    let receiver = { name: 'Office' };
    let stage = null;
    if (to.kind === 'karigar') {
      const w = (await client.query('SELECT * FROM workers WHERE id = $1 AND active', [toId])).rows[0];
      if (!w) throw new RuleError(404, 'karigar not found');
      if (!isOwner && w.manager_id !== user.id) throw new RuleError(403, 'this karigar is not yours');
      receiver = { name: w.name, managerId: w.manager_id };
      stage = (await client.query('SELECT * FROM stages WHERE id = $1', [Number(stageId)])).rows[0];
      if (!stage) throw new RuleError(400, 'choose the work stage the karigar will do');
    } else if (to.kind === 'manager') {
      const m = (await client.query("SELECT * FROM users WHERE id = $1 AND role = 'manager' AND active", [toId])).rows[0];
      if (!m) throw new RuleError(404, 'manager not found');
      receiver = { name: m.username };
    }

    // Check every packet first. Nothing is written until the whole batch is allowed.
    const prepared = [];
    for (const it of items) {
      const code = String(it.code).toUpperCase();
      const packet = await lockPacket(client, code);
      if (!isOwner && packet.manager_id !== user.id) {
        throw new RuleError(403, `${code} is not assigned to you`, { packet_code: code });
      }
      const from = holderOf(packet);
      if (from.kind === to.kind && from.id === toId) {
        throw new RuleError(409, `${code} is already with ${to.kind === 'office' ? 'the office' : receiver.name}`, { packet_code: code });
      }
      if (from.kind === 'karigar' && to.kind === 'karigar') {
        throw new RuleError(409, `${code} is with a karigar; hand it back to the manager first`, { packet_code: code });
      }
      if (from.kind === 'karigar' && to.kind === 'office' && !isOwner) {
        throw new RuleError(403, 'only the admin can put packets back in the office');
      }

      const weight = round2(Number(it.carats));
      const pieces = Number(it.pieces);
      const row = { code, packet, from, weight, pieces, alert: false, alerts: [], lossPct: null, stageId: null };

      // Checks apply when a karigar gives a packet back: compare with the weight they received.
      if (from.kind === 'karigar') {
        const received = (await client.query(
          `SELECT h.*, s.name AS stage_name, s.max_loss_pct
             FROM handovers h LEFT JOIN stages s ON s.id = h.stage_id
            WHERE h.packet_id = $1 AND h.to_kind = 'karigar' AND h.to_id = $2
            ORDER BY h.created_at DESC, h.id DESC LIMIT 1`,
          [packet.id, from.id],
        )).rows[0];
        const base = received
          ? { carats: Number(received.carats), pieces: received.pieces, stageId: received.stage_id, stageName: received.stage_name, maxLoss: received.max_loss_pct }
          : { carats: Number(packet.carats), pieces: packet.pieces, stageId: packet.current_stage_id, stageName: null, maxLoss: null };
        row.stageId = base.stageId;
        row.lossPct = base.carats > 0 ? round2(((base.carats - weight) / base.carats) * 100) : 0;
        if (weight > base.carats) {
          row.alerts.push(`${code}: weight went UP from ${base.carats} ct to ${weight} ct`);
        } else if (base.maxLoss !== null && base.maxLoss !== undefined && row.lossPct > Number(base.maxLoss)) {
          row.alerts.push(`${code}: loss ${row.lossPct}% is above the ${base.stageName} limit of ${base.maxLoss}%`);
        }
        if (pieces !== base.pieces) {
          row.alerts.push(`${code}: piece count ${pieces} does not match ${base.pieces} when it was given out`);
        }
        row.alert = row.alerts.length > 0;
      }
      if (to.kind === 'karigar') row.stageId = stage.id;
      prepared.push(row);
    }

    const alerts = prepared.flatMap((r) => r.alerts);
    if (alerts.length > 0 && !overrideReason) {
      throw new RuleError(409, 'this needs an override reason: ' + alerts.join('; '), { alerts });
    }

    const { rows: seq } = await client.query("SELECT nextval('handover_batch_seq') AS seq");
    const batchNo = `HO-${String(seq[0].seq).padStart(6, '0')}`;

    for (const r of prepared) {
      const { packet } = r;
      const toKarigar = to.kind === 'karigar';
      const newManager =
        to.kind === 'manager' ? toId
        : to.kind === 'karigar' ? (packet.manager_id ?? receiver.managerId ?? null)
        : null;
      // Handing a packet to a manager counts as accepting it, so the manager can act at once.
      const accepted =
        to.kind === 'manager' ? new Date()
        : to.kind === 'karigar' ? (packet.manager_accepted_at ?? new Date())
        : null;
      const status = to.kind === 'karigar' ? 'with_karigar' : to.kind === 'manager' ? 'with_manager' : 'in_office';

      await client.query(
        `UPDATE packets
            SET carats = $2, pieces = $3,
                holder_worker_id = $4,
                holder_since = CASE WHEN $5 THEN now() ELSE NULL END,
                current_stage_id = COALESCE($6, current_stage_id),
                manager_id = $7,
                manager_accepted_at = $8,
                status = $9
          WHERE id = $1`,
        [
          packet.id, r.weight, r.pieces,
          toKarigar ? toId : null,
          toKarigar,
          r.stageId,
          newManager,
          accepted,
          status,
        ],
      );
      await client.query(
        `INSERT INTO handovers
           (batch_no, packet_id, from_kind, from_id, to_kind, to_id, stage_id, carats, pieces,
            loss_pct, alert, alert_reason, override_reason, note, actor)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
        [
          batchNo, packet.id, r.from.kind, r.from.id, to.kind, toId, r.stageId, r.weight, r.pieces,
          r.lossPct, r.alert, r.alerts.length ? r.alerts.join('; ') : null,
          overrideReason ?? null, note ?? null, user.username,
        ],
      );
    }

    await audit(client, {
      action: 'handover',
      entity: 'batch',
      entityId: batchNo,
      details: {
        to: to.kind === 'office' ? 'office' : `${to.kind} ${receiver.name}`,
        codes: prepared.map((r) => r.code),
        alerts,
        override_reason: overrideReason ?? null,
      },
      actor: user.username,
    });
    return { batch_no: batchNo, count: prepared.length, alerts, to: to.kind === 'office' ? 'Office' : receiver.name };
  });
}
