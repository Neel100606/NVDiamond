import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';

const money = (n) => `Rs ${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
const ct = (n) => `${Number(n).toFixed(3)} ct`;

// Owner dashboard: stock, work in progress, overdue packets, turnaround, yield,
// and approval of finished (polished) packets.
export default function DashboardPage() {
  const [d, setD] = useState(null);
  const [polishCode, setPolishCode] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const polishRef = useRef(null);

  const load = () => api.dashboard().then(setD).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  async function approve(e) {
    e.preventDefault();
    const code = polishCode.trim().toUpperCase();
    setPolishCode(''); setError(''); setMessage('');
    if (!code) return;
    try {
      const p = await api.polish(code);
      setMessage(`${p.code} approved as polished stock (${ct(p.carats)}).`);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      polishRef.current?.focus();
    }
  }

  if (!d) return <p>{error || 'Loading…'}</p>;

  return (
    <div className="grid-2">
      <section className="card wide">
        <div className="kpis">
          <div className="kpi"><span>Rough bought</span><strong>{ct(d.rough.carats)}</strong><small>{d.rough.lots} lot(s) · {money(d.rough.cost)}</small></div>
          <div className="kpi"><span>With karigars</span><strong>{d.packets.with_karigar}</strong><small>packets</small></div>
          <div className="kpi"><span>In office</span><strong>{d.packets.in_office}</strong><small>packets</small></div>
          <div className="kpi"><span>Polished</span><strong>{d.packets.polished}</strong><small>{ct(d.yield.polished_carats)}</small></div>
          <div className="kpi"><span>Yield so far</span><strong>{d.yield.yield_pct != null ? `${d.yield.yield_pct}%` : '–'}</strong><small>polished ÷ rough</small></div>
        </div>
        {error && <p className="error">{error}</p>}
      </section>

      <section className="card">
        <h2>Overdue packets</h2>
        {d.overdue.length === 0 ? <p className="ok">Nothing overdue.</p> : (
          <table>
            <thead><tr><th>Packet</th><th>Karigar</th><th>Stage</th><th>Days out</th><th>Limit</th></tr></thead>
            <tbody>
              {d.overdue.map((o) => (
                <tr key={o.code} className="alert-row">
                  <td>{o.code}</td><td>{o.karigar}</td><td>{o.stage}</td><td>{o.days_out}</td><td>{o.expected_days} days</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card">
        <h2>Work in progress by karigar</h2>
        <table>
          <thead><tr><th>Karigar</th><th>Packets</th><th>Carats</th><th>Value</th><th>Overdue</th></tr></thead>
          <tbody>
            {d.wip_by_karigar.map((w) => (
              <tr key={w.worker_id}>
                <td>{w.name}</td><td>{w.packets}</td><td>{ct(w.carats)}</td><td>{money(w.wip_value)}</td><td>{w.overdue}</td>
              </tr>
            ))}
            {d.wip_by_karigar.length === 0 && <tr><td colSpan="5">No karigars yet.</td></tr>}
          </tbody>
        </table>
        <p className="hint">Value = carats × the lot's purchase rate.</p>
      </section>

      <section className="card">
        <h2>Packets at each stage</h2>
        <table>
          <thead><tr><th>#</th><th>Stage</th><th>Packets</th><th>Carats</th></tr></thead>
          <tbody>
            {d.stages.map((s) => (
              <tr key={s.position}>
                <td>{s.position}</td><td>{s.name}</td><td>{s.packets}</td><td>{ct(s.carats)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2>Average turnaround (days out)</h2>
        <table>
          <thead><tr><th>Karigar</th><th>Average days</th><th>Returns</th></tr></thead>
          <tbody>
            {d.turnaround.map((t) => (
              <tr key={t.name}><td>{t.name}</td><td>{t.avg_days}</td><td>{t.returns}</td></tr>
            ))}
            {d.turnaround.length === 0 && <tr><td colSpan="3">No returns yet.</td></tr>}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2>Approve polished stock</h2>
        <p className="hint">Scan a packet that has finished {d.final_stage ? `"${d.final_stage}"` : 'every stage'} and is in the office.</p>
        <form onSubmit={approve}>
          <input ref={polishRef} className="scan-input" value={polishCode} onChange={(e) => setPolishCode(e.target.value)} placeholder="Scan packet" autoComplete="off" />
        </form>
        {message && <p className="ok">{message}</p>}
      </section>
    </div>
  );
}
