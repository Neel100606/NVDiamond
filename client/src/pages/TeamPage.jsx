import { useEffect, useState } from 'react';
import { api } from '../api.js';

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

      <section className="card wide">
        {message && <p className="ok">{message}</p>}
        {error && <p className="error">{error}</p>}
      </section>
    </div>
  );
}
