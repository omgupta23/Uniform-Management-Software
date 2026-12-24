const API = {
  async req(path, options = {}) {
    const res = await fetch(path, {
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options,
    });
    if (!res.ok) {
      let message = `Request failed (${res.status})`;
      try {
        const body = await res.json();
        if (body && body.error) message = body.error;
      } catch (_) {
        // ignore JSON parse error
      }
      throw new Error(message);
    }
    if (res.status === 204) return null;
    return res.json();
  },

  dashboard() { return this.req('/api/dashboard'); },

  getSettings() { return this.req('/api/settings'); },
  saveSettings(data) { return this.req('/api/settings', { method: 'PUT', body: JSON.stringify(data) }); },
  clearAllData() { return this.req('/api/data/clear', { method: 'POST' }); },
  seedSampleData() { return this.req('/api/data/seed', { method: 'POST' }); },
  restoreBackup(data) { return this.req('/api/backup/restore', { method: 'POST', body: JSON.stringify(data) }); },

  getSchools() { return this.req('/api/schools'); },
  createSchool(data) { return this.req('/api/schools', { method: 'POST', body: JSON.stringify(data) }); },
  updateSchool(id, data) { return this.req(`/api/schools/${id}`, { method: 'PUT', body: JSON.stringify(data) }); },
  deleteSchool(id) { return this.req(`/api/schools/${id}`, { method: 'DELETE' }); },

  getItems(params = {}) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });
    return this.req(`/api/items?${qs.toString()}`);
  },
  createItem(data) { return this.req('/api/items', { method: 'POST', body: JSON.stringify(data) }); },
  bulkCreateItems(data) { return this.req('/api/items/bulk', { method: 'POST', body: JSON.stringify(data) }); },
  updateItem(id, data) { return this.req(`/api/items/${id}`, { method: 'PUT', body: JSON.stringify(data) }); },
  adjustItem(id, data) { return this.req(`/api/items/${id}/adjust`, { method: 'POST', body: JSON.stringify(data) }); },
  getMovements(id) { return this.req(`/api/items/${id}/movements`); },
  deleteItem(id) { return this.req(`/api/items/${id}`, { method: 'DELETE' }); },

  getBills(params = {}) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });
    return this.req(`/api/bills?${qs.toString()}`);
  },
  getBill(id) { return this.req(`/api/bills/${id}`); },
  createBill(data) { return this.req('/api/bills', { method: 'POST', body: JSON.stringify(data) }); },
  payBill(id, data) { return this.req(`/api/bills/${id}/pay`, { method: 'POST', body: JSON.stringify(data) }); },
  deleteBill(id, restock = true) { return this.req(`/api/bills/${id}?restock=${restock}`, { method: 'DELETE' }); },
};
