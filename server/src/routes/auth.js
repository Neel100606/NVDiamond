import { Router } from 'express';
import { pool } from '../db.js';
import { verifyPin } from '../pin.js';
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

// Who is logged in right now (the page calls this on load).
router.get('/me', authenticate, (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'please log in' });
  res.json({ username: req.user.username, role: req.user.role });
});

export default router;
