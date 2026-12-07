import { useEffect, useState } from 'react';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { api } from './api.js';
import LoginPage from './pages/LoginPage.jsx';
import LotsPage from './pages/LotsPage.jsx';
import ScanPage from './pages/ScanPage.jsx';
import LabelsPage from './pages/LabelsPage.jsx';
import MovementsPage from './pages/MovementsPage.jsx';
import TeamPage from './pages/TeamPage.jsx';
import JangadPage from './pages/JangadPage.jsx';
import PayrollPage from './pages/PayrollPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import AuditPage from './pages/AuditPage.jsx';
import PasswordPage from './pages/PasswordPage.jsx';

export default function App() {
  // undefined = still checking, null = not logged in, object = logged in
  const [user, setUser] = useState(undefined);

  useEffect(() => {
    api.me().then(setUser).catch(() => setUser(null));
    // Any 401 from the API means the session ended: go back to the login screen.
    const lost = () => setUser(null);
    window.addEventListener('nvd-auth-lost', lost);
    return () => window.removeEventListener('nvd-auth-lost', lost);
  }, []);

  async function logout() {
    await api.logout().catch(() => {});
    setUser(null);
  }

  if (user === undefined) return <p className="center">Loading…</p>;
  if (user === null) return <LoginPage onLogin={setUser} />;

  const owner = user.role === 'owner';
  // Owner-only pages: managers who type the address are sent to their own page.
  const ownerOnly = (el) => (owner ? el : <Navigate to="/movements" replace />);

  return (
    <>
      <header className="topbar">
        <strong>NVDiamond</strong>
        <nav>
          {owner && <NavLink to="/" end>Dashboard</NavLink>}
          {owner && <NavLink to="/lots">Lots &amp; packets</NavLink>}
          <NavLink to="/movements">Issue / return</NavLink>
          <NavLink to="/jangads">Jangad slips</NavLink>
          {owner && <NavLink to="/payroll">Payroll</NavLink>}
          {owner && <NavLink to="/team">Team &amp; limits</NavLink>}
          {owner && <NavLink to="/audit">Audit</NavLink>}
          {owner && <NavLink to="/labels">Print labels</NavLink>}
          <NavLink to="/scan">Scan</NavLink>
        </nav>
        <span className="who">
          <NavLink to="/password">{user.username} ({user.role})</NavLink>
          <button type="button" className="secondary" onClick={logout}>Log out</button>
        </span>
      </header>
      <main>
        <Routes>
          <Route path="/" element={ownerOnly(<DashboardPage />)} />
          <Route path="/lots" element={ownerOnly(<LotsPage />)} />
          <Route path="/movements" element={<MovementsPage user={user} />} />
          <Route path="/jangads" element={<JangadPage />} />
          <Route path="/payroll" element={ownerOnly(<PayrollPage />)} />
          <Route path="/team" element={ownerOnly(<TeamPage />)} />
          <Route path="/audit" element={ownerOnly(<AuditPage />)} />
          <Route path="/labels" element={ownerOnly(<LabelsPage />)} />
          <Route path="/scan" element={<ScanPage />} />
          <Route path="/password" element={<PasswordPage />} />
          <Route path="*" element={<Navigate to="/movements" replace />} />
        </Routes>
      </main>
    </>
  );
}
