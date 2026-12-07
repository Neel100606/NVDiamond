// Small wrapper around fetch for the Express API.
async function request(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Session expired or never started: tell the app to show the login page.
    if (res.status === 401 && !path.startsWith('/auth/')) {
      window.dispatchEvent(new Event('nvd-auth-lost'));
    }
    const err = new Error(body.error || `request failed (${res.status})`);
    err.body = body;
    err.status = res.status;
    throw err;
  }
  return body;
}

export const api = {
  listLots: () => request('/lots'),
  createLot: (lot) => request('/lots', { method: 'POST', body: JSON.stringify(lot) }),
  createPackets: (lotId, packets) =>
    request(`/lots/${lotId}/packets`, { method: 'POST', body: JSON.stringify({ packets }) }),
  listPackets: (unlabeledOnly = false) =>
    request(`/packets${unlabeledOnly ? '?unlabeled=1' : ''}`),
  findPacket: (code) => request(`/packets/by-code/${encodeURIComponent(code)}`),
  markLabelPrinted: (code) =>
    request(`/packets/by-code/${encodeURIComponent(code)}/label-printed`, { method: 'POST' }),
  packetHistory: (code) => request(`/packets/by-code/${encodeURIComponent(code)}/history`),
  handOver: (body) => request('/handovers', { method: 'POST', body: JSON.stringify(body) }),
  handoverReceivers: () => request('/handovers/receivers'),
  handoverSlip: (no) => request(`/handovers/batch/${encodeURIComponent(no)}`),
  listStages: () => request('/stages'),
  updateStage: (id, body) => request(`/stages/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  listSuppliers: () => request('/suppliers'),
  addSupplier: (body) => request('/suppliers', { method: 'POST', body: JSON.stringify(body) }),
  savePacketDetails: (code, body) =>
    request(`/packets/by-code/${encodeURIComponent(code)}/details`, { method: 'PATCH', body: JSON.stringify(body) }),
  removePacket: (code, reason) =>
    request(`/packets/by-code/${encodeURIComponent(code)}/remove`, { method: 'POST', body: JSON.stringify({ reason }) }),
  sentOutPacket: (code) =>
    request(`/packets/by-code/${encodeURIComponent(code)}/sent-out`, { method: 'POST' }),
  me: () => request('/auth/me'),
  login: (username, password) =>
    request('/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }),
  logout: () => request('/auth/logout', { method: 'POST' }),
  changePassword: (body) => request('/auth/password', { method: 'POST', body: JSON.stringify(body) }),
  listUsers: () => request('/users'),
  createUser: (body) => request('/users', { method: 'POST', body: JSON.stringify(body) }),
  assignPackets: (body) => request('/assignments', { method: 'POST', body: JSON.stringify(body) }),
  acceptPacket: (code) => request(`/packets/by-code/${encodeURIComponent(code)}/accept`, { method: 'POST' }),
  assignWorker: (id, manager_id) => request(`/workers/${id}`, { method: 'PATCH', body: JSON.stringify({ manager_id }) }),
  dashboard: () => request('/dashboard'),
  packetsAll: () => request('/packets?include=all'),
  polish: (code) => request(`/dashboard/polish/${encodeURIComponent(code)}`, { method: 'POST' }),
  audit: ({ action } = {}) => request(`/audit?limit=300${action ? `&action=${encodeURIComponent(action)}` : ''}`),
  listWorkers: () => request('/workers'),
  createWorker: (body) => request('/workers', { method: 'POST', body: JSON.stringify(body) }),
};
