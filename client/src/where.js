// Where a packet is now, worked out from who holds it (not from its status field,
// which some older records never updated when a packet was given to a manager).
export function whereNow(p) {
  if (p.holder_name) return `Karigar ${p.holder_name}`;
  if (p.manager_id) {
    return p.manager_accepted_at === null || p.manager_accepted_at === undefined
      ? `Manager ${p.manager_name} (not yet accepted)`
      : `Manager ${p.manager_name}`;
  }
  return 'Office';
}

// Short form for dropdown labels.
export function whereShort(p) {
  if (p.holder_name) return `with ${p.holder_name}`;
  if (p.manager_id) return `with ${p.manager_name}`;
  return 'office';
}
