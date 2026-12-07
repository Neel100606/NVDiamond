import { useEffect, useState } from 'react';
import { api } from '../api.js';

// Audit trail: every lot, packet, karigar, rate, advance, deduction, jangad, and approval.
export default function AuditPage() {
  const [rows, setRows] = useState([]);
  const [action, setAction] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api.audit({ action }).then(setRows).catch((e) => setError(e.message));
  }, [action]);

  return (
    <div className="card wide-page">
      <div className="toolbar">
        <h2 style={{ margin: 0 }}>Audit trail</h2>
        <select value={action} onChange={(e) => setAction(e.target.value)}>
          <option value="">All actions</option>
          <option value="lot.create">Lot created</option>
          <option value="packet.create">Packets created</option>
          <option value="worker.create">Karigar added</option>
          <option value="stage.update">Stage limit changed</option>
          <option value="rate.create">Rate added</option>
          <option value="advance.create">Advance</option>
          <option value="deduction.create">Deduction</option>
          <option value="jangad.issue">Jangad: issue</option>
          <option value="jangad.return">Jangad: return</option>
          <option value="packet.polish">Polished approval</option>
        </select>
      </div>
      {error && <p className="error">{error}</p>}
      <table>
        <thead><tr><th>When</th><th>Action</th><th>Item</th><th>Details</th><th>By</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{new Date(r.created_at).toLocaleString()}</td>
              <td>{r.action}</td>
              <td>{r.entity_id ? `${r.entity} ${r.entity_id}` : r.entity}</td>
              <td className="details-cell">{summarize(r.details)}</td>
              <td>{r.actor}</td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan="5">No entries.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

// Short human-readable text from the details JSON.
function summarize(details) {
  if (!details || Object.keys(details).length === 0) return '';
  return Object.entries(details)
    .filter(([, v]) => v !== null && v !== undefined && !(Array.isArray(v) && v.length === 0))
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : v}`)
    .join(' · ');
}
