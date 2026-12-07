import { useEffect, useState } from 'react';
import { api } from '../api.js';

const money = (n) => `Rs ${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const thisMonth = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 7);

// Owner screen: karigar rate card, monthly payroll, and payslips with advances and deductions.
export default function PayrollPage() {
  const [month, setMonth] = useState(thisMonth());
  const [payroll, setPayroll] = useState([]);
  const [rates, setRates] = useState([]);
  const [stages, setStages] = useState([]);
  const [workers, setWorkers] = useState([]);
  const [selected, setSelected] = useState(null);     // payslip shown for one karigar
  const [rateForm, setRateForm] = useState({ stage_id: '', basis: 'carat', rate: '', min_carats: '0', max_carats: '' });
  const [moneyForm, setMoneyForm] = useState({ kind: 'advance', worker_id: '', amount: '', text: '' });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadPayroll = () => api.payroll(month).then((r) => setPayroll(r.lines)).catch((e) => setError(e.message));
  const loadPayslip = (id) => api.payslip(id, month).then(setSelected).catch((e) => setError(e.message));

  useEffect(() => {
    api.listRates().then(setRates).catch((e) => setError(e.message));
    api.listStages().then(setStages).catch((e) => setError(e.message));
    api.listWorkers().then(setWorkers).catch((e) => setError(e.message));
  }, []);

  useEffect(() => { loadPayroll(); setSelected(null); }, [month]);

  async function saveRate(e) {
    e.preventDefault();
    setError(''); setMessage('');
    try {
      await api.createRate({
        stage_id: Number(rateForm.stage_id),
        basis: rateForm.basis,
        rate: Number(rateForm.rate),
        min_carats: Number(rateForm.min_carats || 0),
        max_carats: rateForm.max_carats === '' ? null : Number(rateForm.max_carats),
      });
      setMessage('Rate saved. It applies to returns from now on; earlier pay is not changed.');
      setRateForm({ ...rateForm, rate: '', min_carats: '0', max_carats: '' });
      setRates(await api.listRates());
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveMoney(e) {
    e.preventDefault();
    setError(''); setMessage('');
    try {
      if (moneyForm.kind === 'advance') {
        await api.addAdvance({ worker_id: Number(moneyForm.worker_id), amount: Number(moneyForm.amount), note: moneyForm.text });
      } else {
        await api.addDeduction({ worker_id: Number(moneyForm.worker_id), amount: Number(moneyForm.amount), reason: moneyForm.text });
      }
      setMessage(`${moneyForm.kind === 'advance' ? 'Advance' : 'Deduction'} recorded.`);
      setMoneyForm({ ...moneyForm, amount: '', text: '' });
      loadPayroll();
      if (selected) loadPayslip(selected.worker.id);
    } catch (err) {
      setError(err.message);
    }
  }

  const totals = payroll.reduce((t, l) => ({
    earnings: t.earnings + l.earnings, advances: t.advances + l.advances,
    deductions: t.deductions + l.deductions, net: t.net + l.net_payable,
  }), { earnings: 0, advances: 0, deductions: 0, net: 0 });

  return (
    <div className="grid-2">
      <section className="card wide">
        <div className="toolbar">
          <label>Month <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></label>
          <span className="hint">Earnings are added when a packet is returned at a stage that has a rate.</span>
        </div>
        {message && <p className="ok">{message}</p>}
        {error && <p className="error">{error}</p>}
        <table>
          <thead><tr><th>Karigar</th><th>Grade</th><th>Earnings</th><th>Advances</th><th>Deductions</th><th>Net payable</th><th /></tr></thead>
          <tbody>
            {payroll.map((l) => (
              <tr key={l.worker_id}>
                <td>{l.name}</td><td>{l.grade || '–'}</td>
                <td>{money(l.earnings)}</td><td>{money(l.advances)}</td><td>{money(l.deductions)}</td>
                <td><strong>{money(l.net_payable)}</strong></td>
                <td><button type="button" className="secondary" onClick={() => loadPayslip(l.worker_id)}>Payslip</button></td>
              </tr>
            ))}
            {payroll.length === 0 && <tr><td colSpan="7">No karigars yet.</td></tr>}
          </tbody>
          {payroll.length > 0 && (
            <tfoot>
              <tr><th>Total</th><th /><th>{money(totals.earnings)}</th><th>{money(totals.advances)}</th><th>{money(totals.deductions)}</th><th>{money(totals.net)}</th><th /></tr>
            </tfoot>
          )}
        </table>
      </section>

      {selected && (
        <section className="card wide slip">
          <div className="slip-head">
            <div>
              <h2>Payslip: {selected.worker.name} ({selected.month})</h2>
              <div>Grade: {selected.worker.grade || '–'}</div>
            </div>
            <div className="no-print">
              <button type="button" onClick={() => window.print()}>Print</button>
              <button type="button" className="secondary" onClick={() => setSelected(null)}>Close</button>
            </div>
          </div>
          <h3>Earnings</h3>
          <table>
            <thead><tr><th>Date</th><th>Packet</th><th>Stage</th><th>Basis</th><th>Quantity</th><th>Rate</th><th>Amount</th></tr></thead>
            <tbody>
              {selected.earnings.map((e) => (
                <tr key={e.id}>
                  <td>{new Date(e.created_at).toLocaleDateString('en-IN')}</td>
                  <td>{e.packet_code}</td><td>{e.stage_name}</td><td>{e.basis}</td>
                  <td>{Number(e.quantity).toFixed(3)}</td><td>{money(e.rate)}</td><td>{money(e.amount)}</td>
                </tr>
              ))}
              {selected.earnings.length === 0 && <tr><td colSpan="7">No earnings this month.</td></tr>}
            </tbody>
          </table>
          <h3>Advances</h3>
          <table>
            <tbody>
              {selected.advances.map((a) => <tr key={a.id}><td>{a.given_on}</td><td>{a.note || ''}</td><td>{money(a.amount)}</td></tr>)}
              {selected.advances.length === 0 && <tr><td>None</td></tr>}
            </tbody>
          </table>
          <h3>Deductions</h3>
          <table>
            <tbody>
              {selected.deductions.map((d) => <tr key={d.id}><td>{d.on_date}</td><td>{d.reason}</td><td>{money(d.amount)}</td></tr>)}
              {selected.deductions.length === 0 && <tr><td>None</td></tr>}
            </tbody>
          </table>
          <p className="totals">
            Earnings {money(selected.totals.earnings)} − Advances {money(selected.totals.advances)} − Deductions {money(selected.totals.deductions)} = <strong>Net {money(selected.totals.net_payable)}</strong>
          </p>
        </section>
      )}

      <section className="card no-print">
        <h2>Rate card</h2>
        <table>
          <thead><tr><th>Stage</th><th>Basis</th><th>Carat band</th><th>Rate</th><th>From</th></tr></thead>
          <tbody>
            {rates.map((r) => (
              <tr key={r.id}>
                <td>{r.stage_name}</td><td>{r.basis === 'carat' ? 'per carat' : 'per piece'}</td>
                <td>{Number(r.min_carats).toFixed(3)} – {r.max_carats != null ? Number(r.max_carats).toFixed(3) : 'and above'}</td>
                <td>{money(r.rate)}</td><td>{r.effective_from}</td>
              </tr>
            ))}
            {rates.length === 0 && <tr><td colSpan="5">No rates yet. Add one below.</td></tr>}
          </tbody>
        </table>
        <form onSubmit={saveRate} className="form" style={{ marginTop: 16 }}>
          <label>Stage
            <select required value={rateForm.stage_id} onChange={(e) => setRateForm({ ...rateForm, stage_id: e.target.value })}>
              <option value="" disabled>Choose a stage</option>
              {stages.map((s) => <option key={s.id} value={s.id}>{s.position}. {s.name}</option>)}
            </select>
          </label>
          <label>Basis
            <select value={rateForm.basis} onChange={(e) => setRateForm({ ...rateForm, basis: e.target.value })}>
              <option value="carat">Per carat</option>
              <option value="piece">Per piece</option>
            </select>
          </label>
          <label>Rate (Rs)<input required type="number" step="0.01" min="0" value={rateForm.rate} onChange={(e) => setRateForm({ ...rateForm, rate: e.target.value })} /></label>
          <label>Carat band from<input type="number" step="0.001" min="0" value={rateForm.min_carats} onChange={(e) => setRateForm({ ...rateForm, min_carats: e.target.value })} /></label>
          <label>Carat band to (blank = no limit)<input type="number" step="0.001" min="0" value={rateForm.max_carats} onChange={(e) => setRateForm({ ...rateForm, max_carats: e.target.value })} /></label>
          <button type="submit">Save rate</button>
        </form>
      </section>

      <section className="card no-print">
        <h2>Advance or deduction</h2>
        <form onSubmit={saveMoney} className="form">
          <label>Type
            <select value={moneyForm.kind} onChange={(e) => setMoneyForm({ ...moneyForm, kind: e.target.value })}>
              <option value="advance">Advance (paid to karigar)</option>
              <option value="deduction">Deduction</option>
            </select>
          </label>
          <label>Karigar
            <select required value={moneyForm.worker_id} onChange={(e) => setMoneyForm({ ...moneyForm, worker_id: e.target.value })}>
              <option value="" disabled>Choose a karigar</option>
              {workers.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </label>
          <label>Amount (Rs)<input required type="number" step="0.01" min="0.01" value={moneyForm.amount} onChange={(e) => setMoneyForm({ ...moneyForm, amount: e.target.value })} /></label>
          <label>{moneyForm.kind === 'advance' ? 'Note' : 'Reason'}<input required={moneyForm.kind === 'deduction'} value={moneyForm.text} onChange={(e) => setMoneyForm({ ...moneyForm, text: e.target.value })} /></label>
          <button type="submit">Record</button>
        </form>
      </section>
    </div>
  );
}
