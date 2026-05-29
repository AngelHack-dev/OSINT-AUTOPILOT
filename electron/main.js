const { app, BrowserWindow, ipcMain, dialog, shell } = require("electron");
const path = require("path");
const fs = require("fs");
const collectors = require("./collectors/net");

const isDev = process.argv.includes("--dev");
let win;

// ---------- local JSON DB ----------
const dataDir = app.getPath("userData");
const settingsPath = path.join(dataDir, "settings.json");
const historyPath = path.join(dataDir, "history.json");
function readJSON(p, def) { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch (_) { return def; } }
function writeJSON(p, obj) { try { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(obj)); return true; } catch (_) { return false; } }

function createWindow() {
  win = new BrowserWindow({
    width: 1320, height: 860, minWidth: 1000, minHeight: 640,
    backgroundColor: "#15171c",
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, "..", "renderer", "index.html"));
  if (isDev) win.webContents.openDevTools({ mode: "detach" });
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: "deny" }; });
}

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });

// ---------- IPC: settings + history ----------
ipcMain.handle("settings:get", () => readJSON(settingsPath, {}));
ipcMain.handle("settings:set", (_e, s) => writeJSON(settingsPath, s));
ipcMain.handle("history:list", () => readJSON(historyPath, []));
ipcMain.handle("history:save", (_e, rec) => {
  const h = readJSON(historyPath, []);
  const i = h.findIndex(x => x.id === rec.id);
  if (i >= 0) h[i] = rec; else h.unshift(rec);
  writeJSON(historyPath, h.slice(0, 300));
  return rec;
});
ipcMain.handle("history:get", (_e, id) => readJSON(historyPath, []).find(x => x.id === id));
ipcMain.handle("history:delete", (_e, id) => {
  const h = readJSON(historyPath, []).filter(x => x.id !== id);
  return writeJSON(historyPath, h);
});
ipcMain.handle("history:rename", (_e, { id, name }) => {
  const h = readJSON(historyPath, []);
  const rec = h.find(x => x.id === id);
  if (rec) rec.customName = name;
  return writeJSON(historyPath, h);
});
ipcMain.handle("history:clear", () => writeJSON(historyPath, []));

// ---------- IPC: export ----------
ipcMain.handle("export:file", async (_e, { name, text }) => {
  const { canceled, filePath } = await dialog.showSaveDialog(win, { defaultPath: name });
  if (canceled || !filePath) return { ok: false };
  try { fs.writeFileSync(filePath, text, "utf8"); return { ok: true, path: filePath }; }
  catch (err) { return { ok: false, error: String(err) }; }
});
ipcMain.handle("export:pdf", async (_e, { html, name }) => {
  const { canceled, filePath } = await dialog.showSaveDialog(win, { defaultPath: name, filters: [{ name: "PDF", extensions: ["pdf"] }] });
  if (canceled || !filePath) return { ok: false };
  const pdfWin = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  try {
    await pdfWin.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
    await new Promise(r => setTimeout(r, 500));
    const data = await pdfWin.webContents.printToPDF({ printBackground: true, pageSize: "A4", margins: { marginType: "custom", top: 0, bottom: 0, left: 0, right: 0 } });
    fs.writeFileSync(filePath, data);
    return { ok: true, path: filePath };
  } catch (err) { return { ok: false, error: String(err) }; }
  finally { pdfWin.destroy(); }
});

// ---------- IPC: collectors ----------
const wrap = (fn) => async (_e, arg) => { try { return await fn(arg); } catch (err) { return null; } };
ipcMain.handle("collect:github", wrap(collectors.github));
ipcMain.handle("collect:email", wrap(collectors.emailValidate));
ipcMain.handle("collect:dns", wrap(collectors.dnsRecords));
ipcMain.handle("collect:whois", wrap(collectors.whois));
ipcMain.handle("collect:ssl", wrap(collectors.sslCerts));
ipcMain.handle("collect:shodan", wrap(collectors.shodan));
ipcMain.handle("collect:geo", wrap(collectors.geo));
