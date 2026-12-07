import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';

// Scanner test/lookup screen. A USB barcode scanner types the code and presses Enter,
// so the input keeps focus and submits on Enter.
export default function ScanPage() {
  const [code, setCode] = useState('');
  const [packet, setPacket] = useState(null);
  const [error, setError] = useState('');
  const inputRef = useRef(null);

  useEffect(() => { inputRef.current?.focus(); }, []);

  async function lookup(e) {
    e.preventDefault();
    const value = code.trim().toUpperCase();
    if (!value) return;
    setError(''); setPacket(null);
    try {
      setPacket(await api.findPacket(value));
    } catch (err) {
      setError(err.message);
    } finally {
      setCode('');
      inputRef.current?.focus();
    }
  }

  return (
    <div className="card narrow">
      <h2>Scan a packet</h2>
      <p className="hint">Point the scanner at the barcode, or type the code and press Enter.</p>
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
      {packet && (
        <dl className="details">
          <dt>Code</dt><dd>{packet.code}</dd>
          <dt>Supplier</dt><dd>{packet.supplier}</dd>
          <dt>Type</dt><dd>{packet.kind}</dd>
          <dt>Pieces</dt><dd>{packet.pieces}</dd>
          <dt>Carats</dt><dd>{Number(packet.carats).toFixed(3)}</dd>
          <dt>Status</dt><dd>{packet.status}</dd>
          <dt>Label printed</dt><dd>{packet.label_printed_at ? new Date(packet.label_printed_at).toLocaleString() : 'No'}</dd>
        </dl>
      )}
    </div>
  );
}
