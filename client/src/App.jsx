import { NavLink, Route, Routes } from 'react-router-dom';
import LotsPage from './pages/LotsPage.jsx';
import ScanPage from './pages/ScanPage.jsx';
import LabelsPage from './pages/LabelsPage.jsx';

export default function App() {
  return (
    <>
      <header className="topbar">
        <strong>NVDiamond</strong>
        <nav>
          <NavLink to="/" end>Lots &amp; packets</NavLink>
          <NavLink to="/scan">Scan</NavLink>
          <NavLink to="/labels">Print labels</NavLink>
        </nav>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<LotsPage />} />
          <Route path="/scan" element={<ScanPage />} />
          <Route path="/labels" element={<LabelsPage />} />
        </Routes>
      </main>
    </>
  );
}
