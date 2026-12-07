import { Router } from 'express';
import { pool } from '../db.js';
import { hashPin, verifyPin } from '../pin.js';
import { createHash } from 'node:crypto';

const sha256 = (s) => createHash('sha256').update(s).digest('hex');
import { audit } from '../audit.js';
import {
  authenticate, clearSessionCookie, createSession, deleteSession, readCookie, setSessionCookie, SESSION_COOKIE,
} from '../auth.js';

const router = Router();

// Too many wrong passwords for one username locks it for 15 minutes.
const failures = new Map();   // username -> { count, firstAt }
const MAX_FAILS = 5;
const WINDOW_MS = 15 * 60 * 1000;

function locked(username) {
  const f = failures.get(username);
  if (!f) return false;
  if (Date.now() - f.firstAt > WINDOW_MS) { failures.delete(username); return false; }
  return f.count >= MAX_FAILS;
}

router.post('/login', async (req, res) => {
  const username = String(req.body?.username ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');
  if (!username || !password) return res.status(400).json({ error: 'username and password are required' });
  if (locked(username)) {
    return res.status(429).json({ error: 'too many wrong passwords; try again in 15 minutes' });
  }

  const { rows } = await pool.query('SELECT * FROM users WHERE username = $1 AND active', [username]);
  const user = rows[0];
  if (!user || !verifyPin(password, user.password_hash)) {
    const f = failures.get(username) ?? { count: 0, firstAt: Date.now() };
    f.count += 1;
    failures.set(username, f);
    return res.status(401).json({ error: 'wrong username or password' });
  }

  failures.delete(username);
  const { token, expires } = await createSession(user.id);
  setSessionCookie(res, token, expires);
  await audit(null, { action: 'auth.login', entity: 'user', entityId: user.id, actor: user.username });
  res.json({ username: user.username, role: user.role });
});

router.post('/logout', async (req, res) => {
  const token = readCookie(req, SESSION_COOKIE);
  if (token) await deleteSession(token);
  clearSessionCookie(res);
  res.json({ ok: true });
});

// Change my own password. Needs the current password. All other sessions of this user end.
router.post('/password', authenticate, async (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'please log in' });
  const current = String(req.body?.current_password ?? '');
  const next = String(req.body?.new_password ?? '');
  if (next.length < 8) return res.status(400).json({ error: 'new password must be at least 8 characters' });

  const { rows } = await pool.query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
  if (!rows[0] || !verifyPin(current, rows[0].password_hash)) {
    return res.status(401).json({ error: 'current password is wrong' });
  }
  await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hashPin(next), req.user.id]);
  const token = readCookie(req, SESSION_COOKIE);
  await pool.query('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [req.user.id, sha256(token ?? '')]);
  await audit(null, { action: 'auth.password_change', entity: 'user', entityId: req.user.id });
  res.json({ ok: true });
});

// Who is logged in right now (the page calls this on load).
router.get('/me', authenticate, (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'please log in' });
  res.json({ username: req.user.username, role: req.user.role });
});

export default router;
