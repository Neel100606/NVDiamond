import { NavLink, Route, Routes } from 'react-router-dom';
import LotsPage from './pages/LotsPage.jsx';
import ScanPage from './pages/ScanPage.jsx';
import LabelsPage from './pages/LabelsPage.jsx';
import MovementsPage from './pages/MovementsPage.jsx';
import TeamPage from './pages/TeamPage.jsx';
import JangadPage from './pages/JangadPage.jsx';
import PayrollPage from './pages/PayrollPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import AuditPage from './pages/AuditPage.jsx';

export default function App() {
  return (
    <>
      <header className="topbar">
        <strong>NVDiamond</strong>
        <nav>
          <NavLink to="/" end>Dashboard</NavLink>
          <NavLink to="/lots">Lots &amp; packets</NavLink>
          <NavLink to="/movements">Issue / return</NavLink>
          <NavLink to="/jangads">Jangad slips</NavLink>
          <NavLink to="/payroll">Payroll</NavLink>
          <NavLink to="/audit">Audit</NavLink>
          <NavLink to="/team">Team &amp; limits</NavLink>
          <NavLink to="/scan">Scan</NavLink>
          <NavLink to="/labels">Print labels</NavLink>
        </nav>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/lots" element={<LotsPage />} />
          <Route path="/audit" element={<AuditPage />} />
          <Route path="/movements" element={<MovementsPage />} />
          <Route path="/team" element={<TeamPage />} />
          <Route path="/jangads" element={<JangadPage />} />
          <Route path="/payroll" element={<PayrollPage />} />
          <Route path="/scan" element={<ScanPage />} />
          <Route path="/labels" element={<LabelsPage />} />
        </Routes>
      </main>
    </>
  );
}
