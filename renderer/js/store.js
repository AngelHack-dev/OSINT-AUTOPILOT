/* Local persistence. Uses Electron IPC if available, else localStorage,
   else an in-memory fallback (e.g. sandboxed preview where storage is blocked). */
const _mem = { "osint.settings": "{}", "osint.history": "[]" };
function _lsGet(k) {
  try { const v = localStorage.getItem(k); return v == null ? _mem[k] : v; }
  catch (_) { return _mem[k]; }
}
function _lsSet(k, v) {
  _mem[k] = v;
  try { localStorage.setItem(k, v); } catch (_) {}
}

const Store = {
  async getSettings() {
    if (window.api && window.api.getSettings) return await window.api.getSettings();
    try { return JSON.parse(_lsGet("osint.settings") || "{}"); } catch (_) { return {}; }
  },
  async setSettings(s) {
    if (window.api && window.api.setSettings) return await window.api.setSettings(s);
    _lsSet("osint.settings", JSON.stringify(s));
  },
  async listHistory() {
    if (window.api && window.api.listHistory) return await window.api.listHistory();
    try { return JSON.parse(_lsGet("osint.history") || "[]"); } catch (_) { return []; }
  },
  async saveInvestigation(rec) {
    if (window.api && window.api.saveInvestigation) return await window.api.saveInvestigation(rec);
    const h = await this.listHistory();
    const idx = h.findIndex(x => x.id === rec.id);
    if (idx >= 0) h[idx] = rec; else h.unshift(rec);
    _lsSet("osint.history", JSON.stringify(h.slice(0, 200)));
    return rec;
  },
  async getInvestigation(id) {
    if (window.api && window.api.getInvestigation) return await window.api.getInvestigation(id);
    const h = await this.listHistory(); return h.find(x => x.id === id);
  },
  async deleteInvestigation(id) {
    if (window.api && window.api.deleteInvestigation) return await window.api.deleteInvestigation(id);
    const h = (await this.listHistory()).filter(x => x.id !== id);
    _lsSet("osint.history", JSON.stringify(h));
    return true;
  },
  async renameInvestigation(id, name) {
    if (window.api && window.api.renameInvestigation) return await window.api.renameInvestigation(id, name);
    const h = await this.listHistory();
    const rec = h.find(x => x.id === id); if (rec) rec.customName = name;
    _lsSet("osint.history", JSON.stringify(h));
    return true;
  },
  async clearHistory() {
    if (window.api && window.api.clearHistory) return await window.api.clearHistory();
    _lsSet("osint.history", "[]");
  },
  async firstRunDone() {
    const s = await this.getSettings(); return !!s.ethicsAccepted;
  }
};
