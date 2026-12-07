// Audit trail: one row for every important change.
// Pass a transaction client when the change is part of a transaction, so the audit row
// is saved or rolled back together with the change.
import { pool } from './db.js';

export async function audit(client, { action, entity, entityId = null, details = {}, actor = 'system' }) {
  const db = client ?? pool;
  await db.query(
    `INSERT INTO audit_log (action, entity, entity_id, details, actor)
     VALUES ($1, $2, $3, $4, $5)`,
    [action, entity, entityId === null ? null : String(entityId), JSON.stringify(details), actor],
  );
}
