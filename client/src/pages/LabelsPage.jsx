import { useEffect, useState } from 'react';
import { api } from '../api.js';

// Print page: shows labels for packets, then prints them on an A4 sheet.
export default function LabelsPage() {
  const [packets, setPacketsList] = useState([]);
  const [onlyUnlabeled, setOnlyUnlabeled] = useState(true);
  const [selected, setSelected] = useState(new Set());
  const [error, setError] = useState('');

  const load = () =>
    api.listPackets(onlyUnlabeled).then(setPacketsList).catch((e) => setError(e.message));
  useEffect(() => { load(); }, [onlyUnlabeled]);

  function toggle(code) {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(code) ? next.delete(code) : next.add(code);
      return next;
    });
  }

  const chosen = packets.filter((p) => selected.has(p.code));

  async function printSelected() {
    setError('');
    window.print();
    // Record that the labels were printed. Errors here do not stop printing.
    for (const p of chosen) {
      await api.markLabelPrinted(p.code).catch(() => {});
    }
    load();
  }

  return (
    <>
      <div className="toolbar no-print">
        <label><input type="checkbox" checked={onlyUnlabeled} onChange={(e) => setOnlyUnlabeled(e.target.checked)} /> Only packets without a printed label</label>
        <button onClick={() => setSelected(new Set(packets.map((p) => p.code)))}>Select all</button>
        <button onClick={() => setSelected(new Set())}>Clear</button>
        <button disabled={chosen.length === 0} onClick={printSelected}>Print {chosen.length} label(s)</button>
      </div>
      {error && <p className="error no-print">{error}</p>}

      <div className="no-print list">
        {packets.map((p) => (
          <label key={p.code} className="row">
            <input type="checkbox" checked={selected.has(p.code)} onChange={() => toggle(p.code)} />
            <span>{p.code}</span>
            <span>{p.supplier}</span>
            <span>{p.kind}, {p.pieces} pc, {Number(p.carats).toFixed(3)} ct</span>
          </label>
        ))}
        {packets.length === 0 && <p>No packets to show.</p>}
      </div>

      <div className="label-sheet">
        {chosen.map((p) => (
          <div className="label" key={p.code}>
            <img src={`/api/packets/by-code/${p.code}/label.svg`} alt={`Barcode ${p.code}`} />
          </div>
        ))}
      </div>
    </>
  );
}
