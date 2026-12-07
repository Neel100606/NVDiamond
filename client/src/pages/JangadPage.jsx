import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';

// Make a jangad (transfer slip): scan several packets, issue them to a karigar
// or take them back, then print the numbered slip.
export default function JangadPage() {
  const [mode, setMode] = useState('issue');
  const [scanCode, setScanCode] = useState('');
  const [items, setItems] = useState([]);           // [{ packet, carats, pieces }]
  const [workers, setWorkers] = useState([]);
  const [stages, setStages] = useState([]);
  const [recent, setRecent] = useState([]);
  const [slip, setSlip] = useState(null);           // jangad shown for printing
  const [form, setForm] = useState({ worker_id: '', pin: '', stage_id: '' });
  const [override, setOverride] = useState('');
  const [needsOverride, setNeedsOverride] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const scanRef = useRef(null);

  const loadRecent = () => api.listJangads().then(setRecent).catch((e) => setError(e.message));
  useEffect(() => {
    api.listWorkers().then(setWorkers).catch((e) => setError(e.message));
    api.listStages().then(setStages).catch((e) => setError(e.message));
    loadRecent();
    scanRef.current?.focus();
  }, []);

  // Changing mode clears the list, so an issue list never gets sent as a return.
  function changeMode(next) {
    setMode(next); setItems([]); setSlip(null); setError(''); setMessage(''); setNeedsOverride(false);
  }

  async function addCode(e) {
    e.preventDefault();
    const value = scanCode.trim().toUpperCase();
    setScanCode('');
    if (!value) return;
    setError(''); setMessage('');
    if (items.some((i) => i.packet.code === value)) {
      setError(`${value} is already in this list`);
      return scanRef.current?.focus();
    }
    try {
      const packet = await api.findPacket(value);
      if (mode === 'issue' && packet.holder_worker_id) {
        throw new Error(`${value} is with ${packet.holder_name}; use Return instead`);
      }
      if (mode === 'return' && !packet.holder_worker_id) {
        throw new Error(`${value} is in the office, not with a karigar`);
      }
      setItems((list) => [...list, { packet, carats: String(packet.carats), pieces: String(packet.pieces) }]);
    } catch (err) {
      setError(err.message);
    } finally {
      scanRef.current?.focus();
    }
  }

  function updateItem(code, field, value) {
    setItems((list) => list.map((i) => (i.packet.code === code ? { ...i, [field]: value } : i)));
  }

  async function submit(e) {
    e.preventDefault();
    setError(''); setMessage('');
    try {
      let result;
      if (mode === 'issue') {
        result = await api.issueJangad({
          codes: items.map((i) => i.packet.code),
          worker_id: Number(form.worker_id),
          pin: form.pin,
          stage_id: form.stage_id ? Number(form.stage_id) : undefined,
          override_reason: override || undefined,
        });
      } else {
        result = await api.returnJangad({
          items: items.map((i) => ({ code: i.packet.code, carats: Number(i.carats), pieces: Number(i.pieces) })),
          override_reason: override || undefined,
        });
      }
      setMessage(`Jangad ${result.jangad.jangad_no} saved: ${result.count} packet(s).`);
      setItems([]); setOverride(''); setNeedsOverride(false); setForm({ ...form, pin: '' });
      const full = await api.getJangad(result.jangad.jangad_no);
      setSlip(full);
      loadRecent();
    } catch (err) {
      if (err.body?.alerts || err.message.includes('override')) setNeedsOverride(true);
      setError(err.message);
    }
  }

  async function openSlip(no) {
    setError('');
    try {
      setSlip(await api.getJangad(no));
    } catch (err) {
      setError(err.message);
    }
  }

  const totalCarats = items.reduce((t, i) => t + Number(mode === 'issue' ? i.packet.carats : i.carats || 0), 0);

  return (
    <>
      <div className="grid-2 no-print">
        <section className="card wide">
          <div className="toolbar">
            <button type="button" className={mode === 'issue' ? '' : 'secondary'} onClick={() => changeMode('issue')}>Issue jangad (office to karigar)</button>
            <button type="button" className={mode === 'return' ? '' : 'secondary'} onClick={() => changeMode('return')}>Return jangad (karigar to office)</button>
          </div>
          <form onSubmit={addCode}>
            <input ref={scanRef} className="scan-input" value={scanCode} onChange={(e) => setScanCode(e.target.value)} placeholder="Scan packets one by one" autoComplete="off" />
          </form>
          {error && <p className="error">{error}</p>}
          {message && <p className="ok">{message}</p>}
        </section>

        {items.length > 0 && (
          <section className="card wide">
            <h2>{mode === 'issue' ? 'Packets to issue' : 'Packets coming back'} ({items.length})</h2>
            <table>
              <thead>
                <tr><th>Code</th><th>Stage / holder</th>{mode === 'return' && <th>Carats in</th>}{mode === 'return' && <th>Pieces in</th>}<th>{mode === 'issue' ? 'Carats' : 'Issued pieces'}</th><th /></tr>
              </thead>
              <tbody>
                {items.map(({ packet, carats, pieces }) => (
                  <tr key={packet.code}>
                    <td>{packet.code}</td>
                    <td>{packet.stage_name || 'Not started'}{packet.holder_name ? ` · ${packet.holder_name}` : ''}</td>
                    {mode === 'return' && <td><input type="number" step="0.001" min="0" value={carats} onChange={(e) => updateItem(packet.code, 'carats', e.target.value)} /></td>}
                    {mode === 'return' && <td><input type="number" min="0" value={pieces} onChange={(e) => updateItem(packet.code, 'pieces', e.target.value)} /></td>}
                    <td>{mode === 'issue' ? `${Number(packet.carats).toFixed(3)} ct · ${packet.pieces} pc` : packet.pieces}</td>
                    <td><button type="button" className="secondary" onClick={() => setItems((l) => l.filter((i) => i.packet.code !== packet.code))}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="hint">Total: {totalCarats.toFixed(3)} ct</p>

            <form onSubmit={submit} className="form">
              {mode === 'issue' && (
                <>
                  <label>Karigar
                    <select required value={form.worker_id} onChange={(e) => setForm({ ...form, worker_id: e.target.value })}>
                      <option value="" disabled>Choose a karigar</option>
                      {workers.map((w) => <option key={w.id} value={w.id}>{w.name}{w.grade ? ` (${w.grade})` : ''}</option>)}
                    </select>
                  </label>
                  <label>PIN<input required type="password" inputMode="numeric" value={form.pin} onChange={(e) => setForm({ ...form, pin: e.target.value })} /></label>
                  <label>Stage (blank = each packet's next stage)
                    <select value={form.stage_id} onChange={(e) => setForm({ ...form, stage_id: e.target.value })}>
                      <option value="">Next stage</option>
                      {stages.map((s) => <option key={s.id} value={s.id}>{s.position}. {s.name}</option>)}
                    </select>
                  </label>
                </>
              )}
              {needsOverride && (
                <label className="alert">Override reason (applies to the whole jangad)
                  <input required value={override} onChange={(e) => setOverride(e.target.value)} placeholder="e.g. one stone chipped, owner checked" />
                </label>
              )}
              <button type="submit">{mode === 'issue' ? 'Issue jangad' : 'Return jangad'}{needsOverride ? ' with override' : ''}</button>
            </form>
          </section>
        )}

        <section className="card wide">
          <h2>Recent jangads</h2>
          <table>
            <thead><tr><th>Jangad</th><th>Date</th><th>Direction</th><th>Karigar</th><th>Stage</th><th>Packets</th><th>Carats</th><th /></tr></thead>
            <tbody>
              {recent.map((j) => (
                <tr key={j.id}>
                  <td>{j.jangad_no}</td>
                  <td>{new Date(j.created_at).toLocaleString()}</td>
                  <td>{j.direction}</td>
                  <td>{j.worker_name}</td>
                  <td>{j.stage_name}</td>
                  <td>{j.packet_count}</td>
                  <td>{Number(j.total_carats).toFixed(3)}</td>
                  <td><button type="button" className="secondary" onClick={() => openSlip(j.jangad_no)}>View / print</button></td>
                </tr>
              ))}
              {recent.length === 0 && <tr><td colSpan="8">No jangads yet.</td></tr>}
            </tbody>
          </table>
        </section>
      </div>

      {slip && (
        <section className="slip">
          <div className="slip-head">
            <div>
              <h2>Jangad {slip.jangad_no}</h2>
              <div>{slip.direction === 'issue' ? 'Issued to' : 'Returned by'}: <strong>{slip.worker_name}</strong></div>
              <div>Stage: {slip.stage_name}</div>
              <div>Date: {new Date(slip.created_at).toLocaleString()}</div>
            </div>
            <div className="no-print">
              <button type="button" onClick={() => window.print()}>Print slip</button>
              <button type="button" className="secondary" onClick={() => setSlip(null)}>Close</button>
            </div>
          </div>
          <table>
            <thead>
              <tr><th>#</th><th>Packet</th><th>Type</th><th>{slip.direction === 'issue' ? 'Carats out' : 'Carats in'}</th><th>{slip.direction === 'issue' ? 'Pieces out' : 'Pieces in'}</th>{slip.direction === 'return' && <th>Loss</th>}{slip.direction === 'return' && <th>Note</th>}</tr>
            </thead>
            <tbody>
              {slip.packets.map((p, idx) => (
                <tr key={p.code}>
                  <td>{idx + 1}</td>
                  <td>{p.code}</td>
                  <td>{p.kind}</td>
                  <td>{Number(slip.direction === 'issue' ? p.carats_before : p.carats_after).toFixed(3)}</td>
                  <td>{slip.direction === 'issue' ? p.pieces_before : p.pieces_after}</td>
                  {slip.direction === 'return' && <td>{p.loss_pct != null ? `${Number(p.loss_pct).toFixed(2)}%` : '–'}</td>}
                  {slip.direction === 'return' && <td>{p.alert ? `${p.alert_reason}${p.override_reason ? ` (override: ${p.override_reason})` : ''}` : ''}</td>}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th colSpan="3">Total ({slip.packet_count} packets)</th>
                <th>{Number(slip.total_carats).toFixed(3)}</th>
                <th>{slip.total_pieces}</th>
                {slip.direction === 'return' && <th colSpan="2" />}
              </tr>
            </tfoot>
          </table>
          <div className="signatures">
            <div>Given by: ____________________</div>
            <div>Received by: ____________________</div>
          </div>
        </section>
      )}
    </>
  );
}
