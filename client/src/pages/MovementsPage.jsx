import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';

// Scan a packet, then issue it to a karigar or take it back with the weighed carats.
// If the server refuses a step because of a rule (wrong stage, weight loss, piece count),
// the reason is shown and an override box appears. The override reason is saved with the event.
export default function MovementsPage({ user }) {
  const [code, setCode] = useState('');
  const [packet, setPacket] = useState(null);
  const [history, setHistory] = useState([]);
  const [workers, setWorkers] = useState([]);
  const [stages, setStages] = useState([]);
  const [mode, setMode] = useState('issue');
  const [form, setForm] = useState({ worker_id: '', pin: '', stage_id: '', carats: '', pieces: '' });
  const [override, setOverride] = useState('');
  const [needsOverride, setNeedsOverride] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const scanRef = useRef(null);

  useEffect(() => {
    api.listWorkers().then(setWorkers).catch((e) => setError(e.message));
    api.listStages().then(setStages).catch((e) => setError(e.message));
    scanRef.current?.focus();
  }, []);

  async function refresh(value) {
    const [p, h] = await Promise.all([api.findPacket(value), api.packetHistory(value)]);
    setPacket(p);
    setHistory(h);
    setMode(p.holder_worker_id ? 'return' : 'issue');
    setForm((f) => ({ ...f, carats: '', pieces: '', pin: '' }));
  }

  async function onScan(e) {
    e.preventDefault();
    const value = code.trim().toUpperCase();
    if (!value) return;
    setError(''); setMessage(''); setNeedsOverride(false); setOverride('');
    try {
      await refresh(value);
    } catch (err) {
      setPacket(null); setHistory([]);
      setError(err.message);
    } finally {
      setCode('');
      scanRef.current?.focus();
    }
  }

  async function submit(e) {
    e.preventDefault();
    if (!packet) return;
    setError(''); setMessage('');
    try {
      if (mode === 'issue') {
        await api.issuePacket(packet.code, {
          worker_id: Number(form.worker_id),
          pin: form.pin,
          stage_id: form.stage_id ? Number(form.stage_id) : undefined,
          override_reason: override || undefined,
        });
        setMessage(`${packet.code} issued.`);
      } else {
        await api.returnPacket(packet.code, {
          carats: Number(form.carats),
          pieces: Number(form.pieces),
          override_reason: override || undefined,
        });
        setMessage(`${packet.code} returned.`);
      }
      setNeedsOverride(false); setOverride('');
      await refresh(packet.code);
    } catch (err) {
      // Rule failures from the server (409) explain why and ask for an override.
      if (err.body?.alerts || err.message.includes('override')) {
        setNeedsOverride(true);
      }
      setError(err.message);
    }
  }

  return (
    <div className="grid-2">
      <section className="card">
        <h2>Scan packet</h2>
        <form onSubmit={onScan}>
          <input ref={scanRef} className="scan-input" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Scan barcode" autoComplete="off" />
        </form>
        {packet && user?.role === 'manager' && packet.manager_name && !packet.manager_accepted_at && (
          <div className="accept-box">
            <p>This packet was given to you. Accept it before you issue or return it.</p>
            <button type="button" onClick={async () => {
              setError('');
              try {
                await api.acceptPacket(packet.code);
                setMessage(`${packet.code} accepted.`);
                await refresh(packet.code);
              } catch (e) { setError(e.message); }
            }}>Accept packet</button>
          </div>
        )}
        {packet && (
          <dl className="details">
            <dt>Code</dt><dd>{packet.code}</dd>
            <dt>Stage</dt><dd>{packet.stage_name || 'Not started'}</dd>
            <dt>With</dt><dd>{packet.holder_name || 'Office'}</dd>
            <dt>Carats</dt><dd>{Number(packet.carats).toFixed(3)}</dd>
            <dt>Pieces</dt><dd>{packet.pieces}</dd>
          </dl>
        )}
      </section>

      {packet && !(user?.role === 'manager' && packet.manager_name && !packet.manager_accepted_at) && (
        <section className="card">
          <div className="toolbar">
            <button type="button" className={mode === 'issue' ? '' : 'secondary'} disabled={!!packet.holder_worker_id} onClick={() => setMode('issue')}>Issue to karigar</button>
            <button type="button" className={mode === 'return' ? '' : 'secondary'} disabled={!packet.holder_worker_id} onClick={() => setMode('return')}>Return from karigar</button>
          </div>
          <form onSubmit={submit} className="form">
            {mode === 'issue' ? (
              <>
                <label>Karigar
                  <select required value={form.worker_id} onChange={(e) => setForm({ ...form, worker_id: e.target.value })}>
                    <option value="" disabled>Choose a karigar</option>
                    {workers.map((w) => <option key={w.id} value={w.id}>{w.name}{w.grade ? ` (${w.grade})` : ''}</option>)}
                  </select>
                </label>
                <label>PIN<input required type="password" inputMode="numeric" value={form.pin} onChange={(e) => setForm({ ...form, pin: e.target.value })} /></label>
                <label>Stage (leave blank for the next stage)
                  <select value={form.stage_id} onChange={(e) => setForm({ ...form, stage_id: e.target.value })}>
                    <option value="">Next stage</option>
                    {stages.map((s) => <option key={s.id} value={s.id}>{s.position}. {s.name}</option>)}
                  </select>
                </label>
              </>
            ) : (
              <>
                <label>Weight returned (ct)<input required type="number" step="0.001" min="0" value={form.carats} onChange={(e) => setForm({ ...form, carats: e.target.value })} /></label>
                <label>Pieces returned<input required type="number" min="0" value={form.pieces} onChange={(e) => setForm({ ...form, pieces: e.target.value })} /></label>
              </>
            )}
            {needsOverride && (
              <label className="alert">Override reason (required to continue)
                <input required value={override} onChange={(e) => setOverride(e.target.value)} placeholder="e.g. stone cracked, owner approved" />
              </label>
            )}
            <button type="submit">{mode === 'issue' ? 'Issue packet' : 'Return packet'}{needsOverride ? ' with override' : ''}</button>
          </form>
          {message && <p className="ok">{message}</p>}
          {error && <p className="error">{error}</p>}
        </section>
      )}

      {packet && (
        <section className="card wide">
          <h2>History of {packet.code}</h2>
          <table>
            <thead><tr><th>When</th><th>Event</th><th>Stage</th><th>Karigar</th><th>Weight in → out</th><th>Loss</th><th>Alert / override</th></tr></thead>
            <tbody>
              {history.map((e) => (
                <tr key={e.id} className={e.alert ? 'alert-row' : ''}>
                  <td>{new Date(e.created_at).toLocaleString()}</td>
                  <td>{e.event_type}</td>
                  <td>{e.stage_name}</td>
                  <td>{e.worker_name}</td>
                  <td>{Number(e.carats_before).toFixed(3)} → {e.carats_after != null ? Number(e.carats_after).toFixed(3) : '–'}</td>
                  <td>{e.loss_pct != null ? `${Number(e.loss_pct).toFixed(2)}%` : '–'}</td>
                  <td>{e.alert ? `${e.alert_reason}${e.override_reason ? ` — override: ${e.override_reason}` : ''}` : (e.override_reason ? `override: ${e.override_reason}` : '')}</td>
                </tr>
              ))}
              {history.length === 0 && <tr><td colSpan="7">No movements yet.</td></tr>}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
