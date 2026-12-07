// Manager scope: a manager may only touch packets the owner assigned to them (and accepted),
// and karigars the owner assigned to them. The owner is never limited here.
import { pool } from './db.js';
import { RuleError } from './movements.js';

export const isManager = (req) => req.user?.role === 'manager';

// Throws 403 if any packet is not assigned to this manager, and 409 if it is assigned but
// not yet accepted (when mustAccept is set). The owner passes straight through.
export async function checkPackets(req, codes, { mustAccept = true } = {}) {
  if (!isManager(req)) return;
  const { rows } = await pool.query(
    'SELECT code, manager_id, manager_accepted_at FROM packets WHERE code = ANY($1)',
    [codes],
  );
  const byCode = new Map(rows.map((r) => [r.code, r]));
  for (const code of codes) {
    const p = byCode.get(code);
    if (!p || p.manager_id !== req.user.id) {
      throw new RuleError(403, `${code} is not assigned to you`, { packet_code: code });
    }
    if (mustAccept && !p.manager_accepted_at) {
      throw new RuleError(409, `${code} is assigned to you but not accepted yet; accept it first`, { packet_code: code });
    }
  }
}

// Throws 403 if this karigar is not one of the manager's karigars.
export async function checkWorker(req, workerId) {
  if (!isManager(req)) return;
  const { rows } = await pool.query('SELECT manager_id FROM workers WHERE id = $1', [workerId]);
  if (!rows[0] || rows[0].manager_id !== req.user.id) {
    throw new RuleError(403, 'this karigar is not assigned to you');
  }
}
