const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("api", {
  // settings + history
  getSettings: () => ipcRenderer.invoke("settings:get"),
  setSettings: (s) => ipcRenderer.invoke("settings:set", s),
  listHistory: () => ipcRenderer.invoke("history:list"),
  saveInvestigation: (r) => ipcRenderer.invoke("history:save", r),
  getInvestigation: (id) => ipcRenderer.invoke("history:get", id),
  deleteInvestigation: (id) => ipcRenderer.invoke("history:delete", id),
  renameInvestigation: (id, name) => ipcRenderer.invoke("history:rename", { id, name }),
  clearHistory: () => ipcRenderer.invoke("history:clear"),
  // export
  saveFile: (name, text) => ipcRenderer.invoke("export:file", { name, text }),
  exportPDF: (html, name) => ipcRenderer.invoke("export:pdf", { html, name }),
  // collectors (real network)
  github: (u) => ipcRenderer.invoke("collect:github", u),
  emailValidate: (e) => ipcRenderer.invoke("collect:email", e),
  whois: (d) => ipcRenderer.invoke("collect:whois", d),
  dns: (d) => ipcRenderer.invoke("collect:dns", d),
  ssl: (d) => ipcRenderer.invoke("collect:ssl", d),
  shodan: (d) => ipcRenderer.invoke("collect:shodan", d),
  geo: (d) => ipcRenderer.invoke("collect:geo", d),
});
