// Creates the first owner login (and any other login) from the command line.
// The password is read from the NVD_PASSWORD environment variable, so it is not typed
// into shell history.
//
// Usage:  node src/create-user.js <owner|manager> <username>
import { pool } from './db.js';
import { hashPin } from './pin.js';

const [role, usernameArg] = process.argv.slice(2);
const username = String(usernameArg ?? '').trim().toLowerCase();
const password = process.env.NVD_PASSWORD ?? '';

if (!['owner', 'manager'].includes(role) || !username) {
  console.error('Usage: node src/create-user.js <owner|manager> <username>   (set NVD_PASSWORD first)');
  process.exit(1);
}
if (password.length < 8) {
  console.error('NVD_PASSWORD must be set and at least 8 characters.');
  process.exit(1);
}

const { rows } = await pool.query(
  `INSERT INTO users (username, password_hash, role) VALUES ($1, $2, $3)
   ON CONFLICT (username) DO NOTHING RETURNING username, role`,
  [username, hashPin(password), role],
);
console.log(rows[0] ? `created ${rows[0].role} login "${rows[0].username}"` : 'a user with that name already exists');
await pool.end();
