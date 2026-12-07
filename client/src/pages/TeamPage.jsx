import { useEffect, useState } from 'react';
import { api } from '../api.js';

// Create a login for a manager (or another owner). Passwords are at least 8 characters.
function UsersSection() {
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState({ username: '', password: '', role: 'manager' });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = () => api.listUsers().then(setUsers).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);

  async function add(e) {
    e.preventDefault();
    setErr(''); setMsg('');
    try {
      await api.createUser(form);
      setMsg(`Login "${form.username}" created as ${form.role}.`);
      setForm({ username: '', password: '', role: 'manager' });
      load();
    } catch (ex) {
      setErr(ex.message);
    }
  }

  return (
    <>
      <ul>
        {users.map((u) => <li key={u.id}>{u.username} – {u.role}</li>)}
      </ul>
      <form onSubmit={add} className="form">
        <label>Username<input required value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} /></label>
        <label>Temporary password (8+ characters)<input required type="password" minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
        <label>Role
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            <option value="manager">Manager</option>
            <option value="owner">Owner</option>
          </select>
        </label>
        <button type="submit">Create login</button>
      </form>
      {msg && <p className="ok">{msg}</p>}
      {err && <p className="error">{err}</p>}
    </>
  );
}

// Pick which manager each karigar belongs to.
function AssignWorkersSection() {
  const [workers, setWorkers] = useState([]);
  const [managers, setManagers] = useState([]);
  const [err, setErr] = useState('');

  const load = () => {
    api.listWorkers().then(setWorkers).catch((e) => setErr(e.message));
    api.listUsers().then((u) => setManagers(u.filter((x) => x.role === 'manager' && x.active))).catch((e) => setErr(e.message));
  };
  useEffect(load, []);

  async function change(w, value) {
    setErr('');
    try {
      await api.assignWorker(w.id, value === '' ? null : Number(value));
      load();
    } catch (e) {
      setErr(e.message);
    }
  }

  return (
    <>
      <table>
        <thead><tr><th>Karigar</th><th>Manager</th></tr></thead>
        <tbody>
          {workers.map((w) => (
            <tr key={w.id}>
              <td>{w.name}</td>
              <td>
                <select value={w.manager_id ?? ''} onChange={(e) => change(w, e.target.value)}>
                  <option value="">Not assigned (owner only)</option>
                  {managers.map((m) => <option key={m.id} value={m.id}>{m.username}</option>)}
                </select>
              </td>
            </tr>
          ))}
          {workers.length === 0 && <tr><td colSpan="2">No karigars yet.</td></tr>}
        </tbody>
      </table>
      {err && <p className="error">{err}</p>}
    </>
  );
}

// Give packets (by barcode, comma or space separated) to one manager.
function AssignPacketsSection() {
  const [managers, setManagers] = useState([]);
  const [manager, setManager] = useState('');
  const [codes, setCodes] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    api.listUsers().then((u) => setManagers(u.filter((x) => x.role === 'manager' && x.active))).catch((e) => setErr(e.message));
  }, []);

  async function give(e) {
    e.preventDefault();
    setErr(''); setMsg('');
    const list = codes.split(/[\s,]+/).map((c) => c.trim().toUpperCase()).filter(Boolean);
    try {
      const r = await api.assignPackets({ codes: list, manager_id: Number(manager) });
      setMsg(`${r.assigned.length} packet(s) given to ${r.manager}. Waiting for acceptance.`);
      setCodes('');
    } catch (ex) {
      setErr(ex.message + (ex.body?.missing ? `: ${ex.body.missing.join(', ')}` : ''));
    }
  }

  return (
    <form onSubmit={give} className="form">
      <label>Manager
        <select required value={manager} onChange={(e) => setManager(e.target.value)}>
          <option value="" disabled>Choose a manager</option>
          {managers.map((m) => <option key={m.id} value={m.id}>{m.username}</option>)}
        </select>
      </label>
      <label>Packet codes (scan or type, separated by spaces or commas)
        <textarea required rows="3" value={codes} onChange={(e) => setCodes(e.target.value)} />
      </label>
      <button type="submit">Give to manager</button>
      {msg && <p className="ok">{msg}</p>}
      {err && <p className="error">{err}</p>}
    </form>
  );
}

// Owner screen: add karigars, and set the loss limit and expected days for each stage.
export default function TeamPage() {
  const [workers, setWorkers] = useState([]);
  const [stages, setStages] = useState([]);
  const [worker, setWorker] = useState({ name: '', grade: '', pin: '' });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = () => {
    api.listWorkers().then(setWorkers).catch((e) => setError(e.message));
    api.listStages().then(setStages).catch((e) => setError(e.message));
  };
  useEffect(load, []);

  async function addWorker(e) {
    e.preventDefault();
    setError(''); setMessage('');
    try {
      const w = await api.createWorker(worker);
      setMessage(`${w.name} added.`);
      setWorker({ name: '', grade: '', pin: '' });
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveStage(stage, field, value) {
    setError(''); setMessage('');
    try {
      const body = field === 'max_loss_pct'
        ? { max_loss_pct: value === '' ? null : Number(value) }
        : { expected_days: value === '' ? null : Number(value) };
      await api.updateStage(stage.id, body);
      setMessage(`${stage.name} updated.`);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="grid-2">
      <section className="card">
        <h2>Add a karigar</h2>
        <form onSubmit={addWorker} className="form">
          <label>Name<input required value={worker.name} onChange={(e) => setWorker({ ...worker, name: e.target.value })} /></label>
          <label>Grade (A to D)<input value={worker.grade} onChange={(e) => setWorker({ ...worker, grade: e.target.value })} /></label>
          <label>PIN (4 to 8 digits)<input required type="password" inputMode="numeric" pattern="\d{4,8}" value={worker.pin} onChange={(e) => setWorker({ ...worker, pin: e.target.value })} /></label>
          <button type="submit">Add karigar</button>
        </form>
        <h2 style={{ marginTop: 24 }}>Karigars</h2>
        <ul>
          {workers.map((w) => <li key={w.id}>{w.name}{w.grade ? ` (${w.grade})` : ''}</li>)}
          {workers.length === 0 && <li>None yet.</li>}
        </ul>
      </section>

      <section className="card">
        <h2>Pipeline and loss limits</h2>
        <p className="hint">Leave the loss limit empty for no limit. A return above the limit is refused until someone gives an override reason.</p>
        <table>
          <thead><tr><th>#</th><th>Stage</th><th>Max loss %</th><th>Expected days</th></tr></thead>
          <tbody>
            {stages.map((s) => (
              <tr key={s.id}>
                <td>{s.position}</td>
                <td>{s.name}</td>
                <td><input type="number" step="0.1" min="0" defaultValue={s.max_loss_pct ?? ''} onBlur={(e) => e.target.value !== String(s.max_loss_pct ?? '') && saveStage(s, 'max_loss_pct', e.target.value)} /></td>
                <td><input type="number" min="1" defaultValue={s.expected_days ?? ''} onBlur={(e) => e.target.value !== String(s.expected_days ?? '') && saveStage(s, 'expected_days', e.target.value)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2>Logins (owner and managers)</h2>
        <UsersSection />
      </section>

      <section className="card">
        <h2>Karigars under a manager</h2>
        <p className="hint">A manager sees and uses only the karigars assigned to them.</p>
        <AssignWorkersSection />
      </section>

      <section className="card">
        <h2>Give packets to a manager</h2>
        <p className="hint">The manager must accept each packet before issuing or returning it.</p>
        <AssignPacketsSection />
      </section>

      <section className="card wide">
        {message && <p className="ok">{message}</p>}
        {error && <p className="error">{error}</p>}
      </section>
    </div>
  );
}
