import { useState } from 'react';
import { api } from '../api.js';

// Any logged-in user changes their own password.
export default function PasswordPage() {
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  async function save(e) {
    e.preventDefault();
    setErr(''); setMsg('');
    if (form.next !== form.confirm) return setErr('the new passwords do not match');
    try {
      await api.changePassword({ current_password: form.current, new_password: form.next });
      setMsg('Password changed. Other devices were signed out.');
      setForm({ current: '', next: '', confirm: '' });
    } catch (ex) {
      setErr(ex.message);
    }
  }

  return (
    <div className="card narrow">
      <h2>Change my password</h2>
      <form onSubmit={save} className="form">
        <label>Current password<input required type="password" value={form.current} onChange={(e) => setForm({ ...form, current: e.target.value })} autoComplete="current-password" /></label>
        <label>New password (8+ characters)<input required type="password" minLength={8} value={form.next} onChange={(e) => setForm({ ...form, next: e.target.value })} autoComplete="new-password" /></label>
        <label>Repeat new password<input required type="password" minLength={8} value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} autoComplete="new-password" /></label>
        <button type="submit">Change password</button>
      </form>
      {msg && <p className="ok">{msg}</p>}
      {err && <p className="error">{err}</p>}
    </div>
  );
}
