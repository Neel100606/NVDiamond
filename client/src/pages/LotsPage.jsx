import { useEffect, useState } from 'react';
import { api } from '../api.js';

const emptyLot = { supplier: '', purchase_date: '', total_carats: '', piece_count: '', purchase_rate: '', notes: '' };

export default function LotsPage() {
  const [lots, setLots] = useState([]);
  const [lotForm, setLotForm] = useState(emptyLot);
  const [selectedLotId, setSelectedLotId] = useState(null);
  const [packetForm, setPacketForm] = useState({ kind: 'single', pieces: 1, carats: '', quantity: 1 });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = () => api.listLots().then(setLots).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  async function saveLot(e) {
    e.preventDefault();
    setError(''); setMessage('');
    try {
      const lot = await api.createLot(lotForm);
      setMessage(`Lot #${lot.id} from ${lot.supplier} saved.`);
      setLotForm(emptyLot);
      setSelectedLotId(lot.id);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function makePackets(e) {
    e.preventDefault();
    setError(''); setMessage('');
    try {
      const created = await api.createPackets(selectedLotId, [{
        kind: packetForm.kind,
        pieces: Number(packetForm.pieces),
        carats: Number(packetForm.carats),
        quantity: Number(packetForm.quantity),
      }]);
      setMessage(`Created ${created.length} packet(s): ${created.map((p) => p.code).join(', ')}`);
      load();
    } catch (err) {
      setError(err.message + (err.body?.remaining_carats != null ? ` (left: ${err.body.remaining_carats} ct)` : ''));
    }
  }

  return (
    <div className="grid-2">
      <section className="card">
        <h2>1. Register a rough lot (kapan)</h2>
        <form onSubmit={saveLot} className="form">
          <label>Supplier<input required value={lotForm.supplier} onChange={(e) => setLotForm({ ...lotForm, supplier: e.target.value })} /></label>
          <label>Purchase date<input type="date" value={lotForm.purchase_date} onChange={(e) => setLotForm({ ...lotForm, purchase_date: e.target.value })} /></label>
          <label>Total carats<input required type="number" step="0.001" min="0.001" value={lotForm.total_carats} onChange={(e) => setLotForm({ ...lotForm, total_carats: e.target.value })} /></label>
          <label>Piece count<input required type="number" min="1" value={lotForm.piece_count} onChange={(e) => setLotForm({ ...lotForm, piece_count: e.target.value })} /></label>
          <label>Purchase rate (per carat)<input type="number" step="0.01" value={lotForm.purchase_rate} onChange={(e) => setLotForm({ ...lotForm, purchase_rate: e.target.value })} /></label>
          <label>Notes<input value={lotForm.notes} onChange={(e) => setLotForm({ ...lotForm, notes: e.target.value })} /></label>
          <button type="submit">Save lot</button>
        </form>
      </section>

      <section className="card">
        <h2>2. Create packets in a lot</h2>
        <form onSubmit={makePackets} className="form">
          <label>Lot
            <select required value={selectedLotId ?? ''} onChange={(e) => setSelectedLotId(Number(e.target.value))}>
              <option value="" disabled>Choose a lot</option>
              {lots.map((l) => (
                <option key={l.id} value={l.id}>
                  #{l.id} {l.supplier} – {Number(l.total_carats).toFixed(3)} ct ({Number(l.allocated_carats).toFixed(3)} used)
                </option>
              ))}
            </select>
          </label>
          <label>Type
            <select value={packetForm.kind} onChange={(e) => setPacketForm({ ...packetForm, kind: e.target.value })}>
              <option value="single">Single stone</option>
              <option value="mix">Mix packet</option>
            </select>
          </label>
          <label>Pieces per packet<input type="number" min="1" value={packetForm.pieces} onChange={(e) => setPacketForm({ ...packetForm, pieces: e.target.value })} /></label>
          <label>Carats per packet<input required type="number" step="0.001" min="0" value={packetForm.carats} onChange={(e) => setPacketForm({ ...packetForm, carats: e.target.value })} /></label>
          <label>How many packets<input type="number" min="1" value={packetForm.quantity} onChange={(e) => setPacketForm({ ...packetForm, quantity: e.target.value })} /></label>
          <button type="submit" disabled={!selectedLotId}>Create packets</button>
        </form>
      </section>

      <section className="card wide">
        {message && <p className="ok">{message}</p>}
        {error && <p className="error">{error}</p>}
        <h2>Lots</h2>
        <table>
          <thead><tr><th>#</th><th>Supplier</th><th>Date</th><th>Total ct</th><th>Used ct</th><th>Packets</th></tr></thead>
          <tbody>
            {lots.map((l) => (
              <tr key={l.id}>
                <td>{l.id}</td><td>{l.supplier}</td><td>{l.purchase_date}</td>
                <td>{Number(l.total_carats).toFixed(3)}</td>
                <td>{Number(l.allocated_carats).toFixed(3)}</td>
                <td>{l.packet_count}</td>
              </tr>
            ))}
            {lots.length === 0 && <tr><td colSpan="6">No lots yet.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}
