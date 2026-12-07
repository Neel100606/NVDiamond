// Small wrapper around fetch for the Express API.
async function request(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(body.error || `request failed (${res.status})`);
    err.body = body;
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
};
