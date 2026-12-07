// Login sessions, the request-user context, and the role policy.
import { createHash, randomBytes } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { pool } from './db.js';

export const SESSION_COOKIE = 'nvd_session';
const SESSION_HOURS = 12;

// Holds the logged-in user for the current request, so the audit log can record who acted.
export const requestContext = new AsyncLocalStorage();

const sha256 = (s) => createHash('sha256').update(s).digest('hex');

export function readCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}

// Create a session for a user and return the token (sent to the browser once, never stored).
export async function createSession(userId) {
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_HOURS * 3600 * 1000);
  await pool.query(
    'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)',
    [sha256(token), userId, expires],
  );
  return { token, expires };
}

export async function deleteSession(token) {
  await pool.query('DELETE FROM sessions WHERE token_hash = $1', [sha256(token)]);
}

// In production the cookie is sent only over HTTPS ("Secure"). Local development uses plain HTTP.
const SECURE = process.env.NODE_ENV === 'production' ? '; Secure' : '';

export function setSessionCookie(res, token, expires) {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Expires=${expires.toUTCString()}${SECURE}`,
  );
}

export function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${SECURE}`);
}

// Look up the logged-in user from the session cookie. Attaches req.user if valid.
export async function authenticate(req, res, next) {
  const token = readCookie(req, SESSION_COOKIE);
  let user = null;
  if (token) {
    const { rows } = await pool.query(
      `SELECT u.id, u.username, u.role
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = $1 AND s.expires_at > now() AND u.active`,
      [sha256(token)],
    );
    user = rows[0] ?? null;
  }
  req.user = user;
  if (!user) return next();
  requestContext.run({ user }, () => next());
}

// Owner-only areas. Everything else under /api needs a login, but managers can use it too.
// Matching: method (optional), path prefix, and optional path suffix.
const OWNER_ONLY = [
  { prefix: '/api/lots' },                        // adding lots from suppliers
  { prefix: '/api/suppliers' },                   // adding suppliers
  { prefix: '/api/dashboard' },                   // stock and progress overview
  { prefix: '/api/audit' },
  { prefix: '/api/users' },
  { method: 'PATCH', suffix: '/details' },        // typing packet details
  { method: 'POST', suffix: '/remove' },          // removing a packet
  { method: 'POST', suffix: '/sent-out' },        // sending a packet out
  { prefix: '/api/assignments' },                 // giving packets to a manager
  { method: 'PATCH', prefix: '/api/workers' },    // giving a karigar to a manager
  { method: 'POST', prefix: '/api/workers' },     // adding karigars
  { method: 'PATCH', prefix: '/api/stages' },     // loss limits
  { method: 'GET', suffix: '/label.svg' },        // label printing
  { method: 'POST', suffix: '/label-printed' },
];

export function policy(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'please log in' });
  if (req.user.role === 'owner') return next();

  const path = req.originalUrl.split('?')[0];
  const blocked = OWNER_ONLY.some((r) =>
    (!r.method || r.method === req.method) &&
    (!r.prefix || path.startsWith(r.prefix)) &&
    (!r.suffix || path.endsWith(r.suffix)),
  );
  if (blocked) return res.status(403).json({ error: 'only the owner can do this' });
  next();
}
