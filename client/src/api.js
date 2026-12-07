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
  issuePacket: (code, body) =>
    request(`/packets/by-code/${encodeURIComponent(code)}/issue`, { method: 'POST', body: JSON.stringify(body) }),
  returnPacket: (code, body) =>
    request(`/packets/by-code/${encodeURIComponent(code)}/return`, { method: 'POST', body: JSON.stringify(body) }),
  listStages: () => request('/stages'),
  updateStage: (id, body) => request(`/stages/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  listJangads: () => request('/jangads'),
  getJangad: (no) => request(`/jangads/${encodeURIComponent(no)}`),
  issueJangad: (body) => request('/jangads/issue', { method: 'POST', body: JSON.stringify(body) }),
  returnJangad: (body) => request('/jangads/return', { method: 'POST', body: JSON.stringify(body) }),
  listRates: () => request('/wages/rates'),
  createRate: (body) => request('/wages/rates', { method: 'POST', body: JSON.stringify(body) }),
  payroll: (month) => request(`/wages/payroll?month=${encodeURIComponent(month)}`),
  payslip: (workerId, month) => request(`/wages/payroll/${workerId}?month=${encodeURIComponent(month)}`),
  addAdvance: (body) => request('/wages/advances', { method: 'POST', body: JSON.stringify(body) }),
  addDeduction: (body) => request('/wages/deductions', { method: 'POST', body: JSON.stringify(body) }),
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
  polish: (code) => request(`/dashboard/polish/${encodeURIComponent(code)}`, { method: 'POST' }),
  audit: ({ action } = {}) => request(`/audit?limit=300${action ? `&action=${encodeURIComponent(action)}` : ''}`),
  listWorkers: () => request('/workers'),
  createWorker: (body) => request('/workers', { method: 'POST', body: JSON.stringify(body) }),
};
