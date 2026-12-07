import { useEffect, useState } from 'react';
import { api } from '../api.js';

// Suppliers: the companies that sell rough to you. Add them here before registering a lot.
export default function SuppliersPage() {
  const [suppliers, setSuppliers] = useState([]);
  const [form, setForm] = useState({ name: '', phone: '', city: '' });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = () => api.listSuppliers().then(setSuppliers).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  async function save(e) {
    e.preventDefault();
    setError(''); setMessage('');
    try {
      const s = await api.addSupplier(form);
      setMessage(`Supplier "${s.name}" added.`);
      setForm({ name: '', phone: '', city: '' });
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="grid-2">
      <section className="card">
        <h2>Add a supplier</h2>
        <p className="hint">The company that sells you rough. You pick it when you register a lot.</p>
        <form onSubmit={save} className="form">
          <label>Supplier name<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label>Phone (optional)<input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
          <label>City (optional)<input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></label>
          <button type="submit">Save supplier</button>
        </form>
        {message && <p className="ok">{message}</p>}
        {error && <p className="error">{error}</p>}
      </section>

      <section className="card">
        <h2>Your suppliers</h2>
        <table>
          <thead><tr><th>Name</th><th>City</th><th>Lots</th></tr></thead>
          <tbody>
            {suppliers.map((s) => (
              <tr key={s.id}><td>{s.name}</td><td>{s.city || '–'}</td><td>{s.lot_count}</td></tr>
            ))}
            {suppliers.length === 0 && <tr><td colSpan="3">No suppliers yet.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}
