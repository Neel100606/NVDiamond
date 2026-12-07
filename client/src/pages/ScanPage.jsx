import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';

const EMPTY_DETAILS = { shape: '', colour: '', clarity: '', packet_note: '' };
// Choices for the packet details, so nobody types them differently each time.
const SHAPES = ['Round', 'Princess', 'Oval', 'Pear', 'Marquise', 'Emerald', 'Cushion', 'Heart', 'Other'];
const COLOURS = ['D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'Fancy'];
const REMOVE_REASONS = ['Stone chipped', 'Missing piece', 'Wrong weight recorded', 'Damaged label', 'Returned to supplier', 'Other'];
const CLARITIES =['FL', 'IF', 'VVS1', 'VVS2', 'VS1', 'VS2', 'SI1', 'SI2', 'SI3', 'I1', 'I2', 'I3'];

// Find a packet by scanning or typing its code. The admin can also type its details,
// send it out, or remove it. A USB barcode scanner types the code and presses Enter.
export default function ScanPage({ user }) {
  const [code, setCode] = useState('');
  const [packet, setPacket] = useState(null);
  const [history, setHistory] = useState([]);
  const [details, setDetails] = useState(EMPTY_DETAILS);
  const [reasonChoice, setReasonChoice] = useState('');
  const [reasonOther, setReasonOther] = useState('');
  const reason = reasonChoice === 'Other' ? reasonOther.trim() : reasonChoice;
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const inputRef = useRef(null);
  const isAdmin = user?.role === 'owner';

  useEffect(() => { inputRef.current?.focus(); }, []);

  async function open(value) {
    setError(''); setMessage(''); setPacket(null); setHistory([]);
    try {
      const p = await api.findPacket(value);
      setPacket(p);
      setDetails({ shape: p.shape ?? '', colour: p.colour ?? '', clarity: p.clarity ?? '', packet_note: p.packet_note ?? '' });
      setReasonChoice(''); setReasonOther('');
      setHistory(await api.packetHistory(p.code).catch(() => []));
    } catch (err) {
      setError(err.message);
    }
  }

  async function lookup(e) {
    e.preventDefault();
    const value = code.trim().toUpperCase();
    if (!value) return;
    setCode('');
    await open(value);
    inputRef.current?.focus();
  }

  async function saveDetails(e) {
    e.preventDefault();
    setError(''); setMessage('');
    try {
      const p = await api.savePacketDetails(packet.code, details);
      setPacket({ ...packet, ...p });
      setMessage('Details saved.');
    } catch (err) {
      setError(err.message);
    }
  }

  async function sendOut() {
    setError(''); setMessage('');
    try {
      await api.sentOutPacket(packet.code);
      setMessage(`${packet.code} sent out. It now lives in history only.`);
      await open(packet.code);
    } catch (err) {
      setError(err.message);
    }
  }

  async function remove(e) {
    e.preventDefault();
    setError(''); setMessage('');
    try {
      await api.removePacket(packet.code, reason);
      setMessage(`${packet.code} removed. It now lives in history only.`);
      await open(packet.code);
    } catch (err) {
      setError(err.message);
    }
  }

  const active = packet && !['sent_out', 'removed'].includes(packet.status);

  return (
    <div className="card narrow">
      <h2>Find a packet</h2>
      <p className="hint">Scan the barcode, or type the code and press Enter.</p>
      <form onSubmit={lookup}>
        <input
          ref={inputRef}
          className="scan-input"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Scan barcode"
          autoComplete="off"
        />
      </form>
      {error && <p className="error">{error}</p>}
      {message && <p className="ok">{message}</p>}

      {packet && (
        <>
          <dl className="details">
            <dt>Code</dt><dd>{packet.code}</dd>
            <dt>Supplier</dt><dd>{packet.supplier}</dd>
            <dt>Shape</dt><dd>{packet.shape || '–'}</dd>
            <dt>Colour</dt><dd>{packet.colour || '–'}</dd>
            <dt>Clarity</dt><dd>{packet.clarity || '–'}</dd>
            <dt>Pieces</dt><dd>{packet.pieces}</dd>
            <dt>Carats</dt><dd>{Number(packet.carats).toFixed(3)}</dd>
            <dt>Where now</dt>
            <dd>{packet.status === 'with_karigar' ? `With karigar ${packet.holder_name}` : packet.status === 'sent_out' ? 'Sent out' : packet.status === 'removed' ? 'Removed' : 'In office'}</dd>
            {packet.status === 'removed' && <><dt>Removed because</dt><dd>{packet.removed_reason}</dd></>}
          </dl>

          {isAdmin && active && (
            <>
              <h3>Packet details</h3>
              <p className="hint">The barcode does not hold these. Type them in once.</p>
              <form onSubmit={saveDetails} className="form">
                <label>Shape
                  <select value={details.shape} onChange={(e) => setDetails({ ...details, shape: e.target.value })}>
                    <option value="">Not set</option>
                    {SHAPES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </label>
                <label>Colour
                  <select value={details.colour} onChange={(e) => setDetails({ ...details, colour: e.target.value })}>
                    <option value="">Not set</option>
                    {COLOURS.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
                <label>Clarity
                  <select value={details.clarity} onChange={(e) => setDetails({ ...details, clarity: e.target.value })}>
                    <option value="">Not set</option>
                    {CLARITIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
                <label>Note<input value={details.packet_note} onChange={(e) => setDetails({ ...details, packet_note: e.target.value })} /></label>
                <button type="submit">Save details</button>
              </form>

              <h3>Finished?</h3>
              <p className="hint">Send it out when the work is done, or remove it if something went wrong.</p>
              <button type="button" onClick={sendOut}>Send out</button>
              <form onSubmit={remove} className="form">
                <label>Reason for removing
                  <select required value={reasonChoice} onChange={(e) => setReasonChoice(e.target.value)}>
                    <option value="" disabled>Choose a reason</option>
                    {REMOVE_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                </label>
                {reasonChoice === 'Other' && (
                  <label>Describe the reason
                    <input required value={reasonOther} onChange={(e) => setReasonOther(e.target.value)} />
                  </label>
                )}
                <button type="submit" className="secondary">Remove packet</button>
              </form>
            </>
          )}

          {history.length > 0 && (
            <>
              <h3>Lifeline</h3>
              <table>
                <thead><tr><th>When</th><th>From</th><th>To</th><th>Work</th><th>Weight (ct)</th><th>Pieces</th></tr></thead>
                <tbody>
                  {history.map((h) => (
                    <tr key={h.id} className={h.alert ? 'alert-row' : ''}>
                      <td>{new Date(h.created_at).toLocaleString()}</td>
                      <td>{h.from_name}</td>
                      <td>{h.to_name}</td>
                      <td>{h.stage_name || '–'}</td>
                      <td>{Number(h.carats).toFixed(3)}</td>
                      <td>{h.pieces}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </>
      )}
    </div>
  );
}
