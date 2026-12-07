import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';

// One screen for every move of a packet. Scan packets, choose who gets them,
// type the weight and pieces once, and press Hand over.
export default function HandoverPage({ user }) {
  const owner = user.role === 'owner';
  const [items, setItems] = useState([]);        // { code, carats, pieces, now, supplier }
  const [available, setAvailable] = useState([]); // packets that can be picked from the dropdown
  const [code, setCode] = useState('');
  const [receivers, setReceivers] = useState({ managers: [], karigars: [] });
  const [stages, setStages] = useState([]);
  const [toKind, setToKind] = useState('karigar');
  const [toId, setToId] = useState('');
  const [stageId, setStageId] = useState('');
  const [note, setNote] = useState('');
  const [alerts, setAlerts] = useState([]);
  const [override, setOverride] = useState('');
  const [slip, setSlip] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    api.handoverReceivers().then(setReceivers).catch((e) => setError(e.message));
    api.listStages().then(setStages).catch(() => {});
    api.listPackets().then(setAvailable).catch(() => {});
    inputRef.current?.focus();
  }, []);

  // The kinds of receiver this user may choose.
  const kinds = owner
    ? [['karigar', 'Karigar'], ['manager', 'Manager'], ['office', 'Back to office']]
    : [['karigar', 'Karigar'], ['manager', 'Me (back to me)']];

  const people = toKind === 'karigar' ? receivers.karigars
    : toKind === 'manager' ? (owner ? receivers.managers : receivers.managers.filter((m) => m.id === user.id))
    : [];

  async function addCode(e) {
    e.preventDefault();
    const value = code.trim().toUpperCase();
    setCode('');
    await addByCode(value);
  }

  // Packets that can still be handed over, for the "pick from list" dropdown.
  const pickable = available.filter((p) => !items.some((i) => i.code === p.code));

  async function addByCode(value) {
    setError(''); setMessage('');
    if (!value) return;
    if (items.some((i) => i.code === value)) { setError(`${value} is already in the list`); return; }
    try {
      const p = await api.findPacket(value);
      if (p.status === 'sent_out' || p.status === 'removed') {
        setError(`${p.code} has left the workplace and cannot be handed over`);
        return;
      }
      setItems([...items, {
        code: p.code,
        nowCarats: Number(p.carats).toFixed(3),
        carats: Number(p.carats).toFixed(3),   // the new weight, pre-filled; change it if it differs
        pieces: p.pieces,
        now: p.status === 'with_karigar' ? `Karigar ${p.holder_name}` : p.status === 'with_manager' ? `Manager ${p.manager_name}` : 'Office',
      }]);
    } catch (err) {
      setError(err.message);
    } finally {
      inputRef.current?.focus();
    }
  }

  function update(index, field, value) {
    setItems(items.map((it, i) => (i === index ? { ...it, [field]: value } : it)));
    setAlerts([]);
  }

  async function handOver(e) {
    e.preventDefault();
    setError(''); setMessage(''); setSlip(null);
    try {
      const result = await api.handOver({
        items: items.map((it) => ({ code: it.code, carats: Number(it.carats), pieces: Number(it.pieces) })),
        to_kind: toKind,
        to_id: toKind === 'office' ? undefined : Number(toId),
        stage_id: toKind === 'karigar' ? Number(stageId) : undefined,
        override_reason: override.trim() || undefined,
        note: note.trim() || undefined,
      });
      setMessage(`Done. ${result.count} packet(s) given to ${result.to}. Slip ${result.batch_no}.`);
      setSlip(await api.handoverSlip(result.batch_no));
      setItems([]); setAlerts([]); setOverride(''); setNote('');
      api.listPackets().then(setAvailable).catch(() => {});
    } catch (err) {
      if (err.body?.alerts) setAlerts(err.body.alerts);
      setError(err.message);
    }
  }

  const needsStage = toKind === 'karigar';
  const canSend = items.length > 0 && (toKind === 'office' || Number(toId) > 0) && (!needsStage || stageId);

  return (
    <div className="grid-2">
      <section className="card wide">
        <h2>Hand over packets</h2>
        <p className="hint">Scan each packet, choose who gets them, type the weight and pieces, then press Hand over.</p>
        <form onSubmit={addCode}>
          <input
            ref={inputRef}
            className="scan-input"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Scan a packet"
            autoComplete="off"
          />
        </form>
        <label style={{ marginTop: 12 }}>Or pick a packet from the list
          <select value="" onChange={(e) => addByCode(e.target.value)}>
            <option value="">Choose a packet</option>
            {pickable.map((p) => (
              <option key={p.code} value={p.code}>
                {p.code} · {Number(p.carats).toFixed(3)} ct · {p.status === 'with_karigar' ? `with ${p.holder_name}` : p.status === 'with_manager' ? `with ${p.manager_name}` : 'office'}
              </option>
            ))}
          </select>
        </label>
        {error && <p className="error">{error}</p>}
        {message && <p className="ok">{message}</p>}
      </section>

      {items.length > 0 && (
        <section className="card wide">
          <h3>Packets to hand over ({items.length})</h3>
          <table>
            <thead><tr><th>Packet</th><th>Where now</th><th>Weight now (ct)</th><th>New weight (ct)</th><th>Pieces</th><th /></tr></thead>
            <tbody>
              {items.map((it, i) => (
                <tr key={it.code}>
                  <td>{it.code}</td>
                  <td>{it.now}</td>
                  <td>{it.nowCarats}</td>
                  <td>
                    <input type="number" step="0.001" min="0" style={{ width: 110 }} value={it.carats}
                      onChange={(e) => update(i, 'carats', e.target.value)} />
                  </td>
                  <td>
                    <input type="number" min="0" style={{ width: 80 }} value={it.pieces}
                      onChange={(e) => update(i, 'pieces', e.target.value)} />
                  </td>
                  <td><button type="button" className="secondary" onClick={() => setItems(items.filter((_, j) => j !== i))}>Remove</button></td>
                </tr>
              ))}
            </tbody>
          </table>

          <form onSubmit={handOver} className="form" style={{ marginTop: 16 }}>
            <label>Who receives them
              <select value={toKind} onChange={(e) => { setToKind(e.target.value); setToId(''); }}>
                {kinds.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
              </select>
            </label>
            {toKind !== 'office' && (
              <label>Person
                <select required value={toId} onChange={(e) => setToId(e.target.value)}>
                  <option value="" disabled>Choose</option>
                  {people.map((p) => <option key={p.id} value={p.id}>{p.name ?? p.username}</option>)}
                </select>
              </label>
            )}
            {needsStage && (
              <label>Work the karigar will do
                <select required value={stageId} onChange={(e) => setStageId(e.target.value)}>
                  <option value="" disabled>Choose</option>
                  {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
            )}
            <label>Note (optional)<input value={note} onChange={(e) => setNote(e.target.value)} /></label>

            {alerts.length > 0 && (
              <div className="accept-box">
                <p><strong>Check these before continuing:</strong></p>
                <ul>{alerts.map((a) => <li key={a} className="alert">{a}</li>)}</ul>
                <label>Why is it allowed anyway?
                  <input required value={override} onChange={(e) => setOverride(e.target.value)} placeholder="e.g. natural loss in bruting" />
                </label>
              </div>
            )}

            <button type="submit" disabled={!canSend}>Hand over {items.length} packet(s)</button>
          </form>
        </section>
      )}

      {slip && (
        <section className="card wide">
          <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
            <h2>Slip {slip.batch_no}</h2>
            <button type="button" className="secondary" onClick={() => window.print()}>Print slip</button>
          </div>
          <table>
            <thead><tr><th>Packet</th><th>From</th><th>To</th><th>Weight (ct)</th><th>Pieces</th><th>Note</th></tr></thead>
            <tbody>
              {slip.rows.map((r) => (
                <tr key={r.code} className={r.alert ? 'alert-row' : ''}>
                  <td>{r.code}</td><td>{r.from_name}</td><td>{r.to_name}</td>
                  <td>{Number(r.carats).toFixed(3)}</td><td>{r.pieces}</td><td>{r.override_reason || ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
