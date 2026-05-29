/* ============================================================
   OSINT Autopilot — main controller
   ============================================================ */
const $ = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => Array.from(r.querySelectorAll(s));
const el = (tag, cls, html) => { const e=document.createElement(tag); if(cls) e.className=cls; if(html!=null) e.innerHTML=html; return e; };

const App = {
  settings: { theme:"dark", lang:"ru", density:"comfortable", animations:true, ethicsAccepted:false },
  graph: null, engine: null, current: null, activeTab:"graph", running:false,

  async init() {
    this.settings = Object.assign(this.settings, await Store.getSettings());
    this.applyTheme(this.settings.theme);
    this.applyDensity(this.settings.density);
    this.applyAnimations(this.settings.animations);
    setLang(this.settings.lang);
    this.mountIcons();
    this.translateStatic();
    this.bindEvents();
    this.renderExamples();
    await this.renderHistory();
    this.graph = new Graph($("#graph-canvas"), (n)=>this.showNode(n));
    this.editor = new GraphEditor($("#editor-canvas"), this);
    window.addEventListener("resize", ()=>{ if(this.graph) this.graph.resize(); if(this.editor && this.activeTab==="editor") this.editor.resize(); });
    this.bindEditor();
    this.renderLegend();
    if (!this.settings.ethicsAccepted) this.showEthics();
    this.entryRows = [""];
    this.renderEntryRows();
    setTimeout(()=>{ const f=$("#entry-rows input"); if(f) f.focus(); }, 100);
  },

  mountIcons() {
    $("#brand-logo").innerHTML = icon("logo");
    $("#ic-new").innerHTML = icon("plus");
    $("#ic-search").innerHTML = icon("search");
    $("#ic-settings").innerHTML = icon("settings");
    $("#ic-info").innerHTML = icon("info");
    $("#ic-cmd").innerHTML = icon("command");
    $("#ic-go").innerHTML = icon("arrow");
    $("#ic-rerun").innerHTML = icon("refresh");
    $("#ic-export").innerHTML = icon("export");
    $("#ic-zin").innerHTML = icon("zoomIn");
    $("#ic-zout").innerHTML = icon("zoomOut");
    $("#ic-fit").innerHTML = icon("fit");
    $("#ic-shot").innerHTML = icon("camera");
    $("#ic-close").innerHTML = icon("close");
    const icAdd=$("#ic-add"); if(icAdd) icAdd.innerHTML = icon("plus");
  },

  translateStatic() {
    $$("[data-i18n]").forEach(e=> e.textContent = t(e.getAttribute("data-i18n")));
    $$("[data-i18n-ph]").forEach(e=> e.placeholder = t(e.getAttribute("data-i18n-ph")));
    $("#graph-hint").textContent = t("rt_drag");
    document.documentElement.lang = this.settings.lang;
  },

  bindEvents() {
    $("#btn-new").onclick = ()=>this.goEmpty();
    $("#entry-go").onclick = ()=>this.startFromInput();
    const addBtn=$("#entry-add"); if(addBtn) addBtn.onclick = ()=>this.addEntryRow();
    $("#hist-search").addEventListener("input", ()=>this.renderHistory());
    $("#btn-settings").onclick = ()=>this.showSettings();
    $("#btn-about").onclick = ()=>this.showAbout();
    $("#btn-cmdk").onclick = ()=>this.openCmdK();
    $("#right-close").onclick = ()=>this.closeRight();
    $("#btn-rerun").onclick = ()=>{ if(!this.current) return; if(this.current.type==="multi"&&this.current.multi){ this.startMultiInvestigation(this.current.multi.map(x=>detectType(x.value))); } else { this.startInvestigation(this.current.detected, true); } };
    $("#btn-export").onclick = ()=>this.openExportMenu();
    $$(".tab").forEach(tb=> tb.onclick = ()=>this.switchTab(tb.dataset.tab));
    $("#g-zin").onclick = ()=>this.graph.zoom(1.2);
    $("#g-zout").onclick = ()=>this.graph.zoom(0.83);
    $("#g-fit").onclick = ()=>this.graph.fit();
    $("#g-shot").onclick = ()=>this.screenshotGraph();
    document.addEventListener("keydown", (e)=>this.hotkeys(e));
  },

  hotkeys(e) {
    const mod = e.ctrlKey||e.metaKey;
    if (mod && e.key.toLowerCase()==="k") { e.preventDefault(); this.openCmdK(); return; }
    if (mod && e.key.toLowerCase()==="n") { e.preventDefault(); this.goEmpty(); return; }
    if (mod && e.key===",") { e.preventDefault(); this.showSettings(); return; }
    if (e.key==="Escape") { this.closeOverlays(); this.closeRight(); return; }
    if (this.current && !this.isOverlayOpen()) {
      if (e.key==="1") this.switchTab("graph");
      if (e.key==="2") this.switchTab("details");
      if (e.key==="3") this.switchTab("report");
      if (e.key==="4") this.switchTab("editor");
      if (mod && e.key.toLowerCase()==="e") { e.preventDefault(); this.openExportMenu(); }
    }
  },

  // ---------------- THEME / DENSITY ----------------
  CUSTOM_DEFAULTS: { bg:"#14161b", panel:"#191c22", accent:"#5b8cff", text:"#e7eaf0", elev:"#222831", border:"#2b313b" },
  CUSTOM_FIELDS: [
    ["bg","Фон основной","--bg"],
    ["panel","Фон сайдбара/карточек","--panel"],
    ["accent","Акцентный цвет","--accent"],
    ["text","Цвет текста","--text"],
    ["elev","Цвет карточек (приподнятых)","--elev"],
    ["border","Цвет границ","--border"]
  ],
  applyTheme(th){
    document.documentElement.setAttribute("data-theme", th);
    this.settings.theme=th;
    if (th==="custom") this.applyCustomVars();
    else this.clearCustomVars();
    if(this.graph) this.graph.resize();
  },
  applyCustomVars(){
    const c = Object.assign({}, this.CUSTOM_DEFAULTS, this.settings.customTheme||{});
    const root = document.documentElement.style;
    root.setProperty("--bg", c.bg);
    root.setProperty("--bg-2", this._shade(c.bg, 6));
    root.setProperty("--bg-3", this._shade(c.bg, 12));
    root.setProperty("--panel", c.panel);
    root.setProperty("--elev", c.elev);
    root.setProperty("--border", c.border);
    root.setProperty("--border-soft", this._shade(c.border, -8));
    root.setProperty("--text", c.text);
    root.setProperty("--text-2", this._mix(c.text, c.bg, 0.35));
    root.setProperty("--text-3", this._mix(c.text, c.bg, 0.6));
    root.setProperty("--accent", c.accent);
    root.setProperty("--accent-2", this._shade(c.accent, 12));
    root.setProperty("--accent-ghost", this._hexA(c.accent, 0.16));
    root.setProperty("--grid", this._hexA(c.text, 0.03));
  },
  clearCustomVars(){
    ["--bg","--bg-2","--bg-3","--panel","--elev","--border","--border-soft","--text","--text-2","--text-3","--accent","--accent-2","--accent-ghost","--grid"]
      .forEach(v=>document.documentElement.style.removeProperty(v));
  },
  _hex2rgb(h){ h=h.replace("#",""); if(h.length===3) h=h.split("").map(x=>x+x).join(""); return [parseInt(h.slice(0,2),16),parseInt(h.slice(2,4),16),parseInt(h.slice(4,6),16)]; },
  _rgb2hex(r,g,b){ const c=x=>Math.max(0,Math.min(255,Math.round(x))).toString(16).padStart(2,"0"); return "#"+c(r)+c(g)+c(b); },
  _shade(hex, pct){ const [r,g,b]=this._hex2rgb(hex); const f=pct/100; const t=pct<0?0:255; const p=Math.abs(f); return this._rgb2hex(r+(t-r)*p,g+(t-g)*p,b+(t-b)*p); },
  _mix(a,b,t){ const A=this._hex2rgb(a),B=this._hex2rgb(b); return this._rgb2hex(A[0]+(B[0]-A[0])*t,A[1]+(B[1]-A[1])*t,A[2]+(B[2]-A[2])*t); },
  _hexA(hex,a){ const [r,g,b]=this._hex2rgb(hex); return `rgba(${r},${g},${b},${a})`; },
  applyDensity(d){ document.documentElement.setAttribute("data-density", d); this.settings.density=d; },
  applyAnimations(on){ document.documentElement.style.setProperty("--dur", on?".18s":"0s"); this.settings.animations=on; },
  async persist(){ await Store.setSettings(this.settings); },

  // ---------------- INPUT DETECTION (multi-target) ----------------
  TARGET_COLORS: ["#5b8cff","#46c98b","#e6b350","#b07ad6","#ef6f6f"],
  MAX_TARGETS: 5,
  entryRows: [],

  renderEntryRows() {
    const wrap = $("#entry-rows"); if (!wrap) return;
    if (!this.entryRows.length) this.entryRows = [""];
    wrap.innerHTML = "";
    this.entryRows.forEach((val, i)=>{
      const d = detectType(val);
      const meta = typeMeta(d.type);
      const color = this.TARGET_COLORS[i % this.TARGET_COLORS.length];
      const row = el("div","entry"+(this.entryRows.length>1?" multi":""));
      row.innerHTML = `
        ${this.entryRows.length>1?`<span class="entry-dot" style="background:${color}"></span>`:""}
        <span class="type-icon">${val.trim()?icon(meta.icon):icon("search")}</span>
        <input type="text" autocomplete="off" spellcheck="false" placeholder="${t("entry_placeholder")}" value="${(val||"").replace(/"/g,"&quot;")}">
        ${this.entryRows.length>1?`<button class="entry-del" title="${t("remove_target")}">${icon("x")}</button>`:""}`;
      const input = $("input", row);
      const tic = $(".type-icon", row);
      if (val.trim()) tic.style.color = meta.color;
      input.oninput = ()=>{ this.entryRows[i]=input.value; const dd=detectType(input.value); const mm=typeMeta(dd.type); tic.innerHTML = input.value.trim()?icon(mm.icon):icon("search"); tic.style.color = input.value.trim()?mm.color:"var(--text-3)"; this.updateTypeHint(); };
      input.onkeydown = (e)=>{ if(e.key==="Enter") this.startFromInput(); };
      const del = $(".entry-del", row);
      if (del) del.onclick = ()=>{ this.entryRows.splice(i,1); this.renderEntryRows(); this.updateTypeHint(); };
      wrap.appendChild(row);
    });
    // toggle add button availability
    const addBtn = $("#entry-add");
    if (addBtn) addBtn.style.display = this.entryRows.length >= this.MAX_TARGETS ? "none" : "";
    this.updateTypeHint();
  },
  addEntryRow() {
    if (this.entryRows.length >= this.MAX_TARGETS) return;
    this.entryRows.push("");
    this.renderEntryRows();
    const inputs = $$("#entry-rows input");
    if (inputs.length) inputs[inputs.length-1].focus();
  },
  detectInput() { this.renderEntryRows(); },
  updateTypeHint() {
    const th = $("#type-hint");
    const filled = this.entryRows.filter(v=>v.trim());
    if (!filled.length) { th.innerHTML=""; return; }
    if (filled.length === 1) {
      const d = detectType(filled[0]);
      let hint = t(typeHintKey(d.type));
      if (d.alternatives && d.alternatives.length && d.confidence < 0.85) hint += ` · <b>${d.type}</b>?`;
      else hint = `<b>${this.typeLabel(d.type)}</b> · ` + hint;
      th.innerHTML = hint;
    } else {
      th.innerHTML = `<b>${t("multi_mode")}</b> · ${filled.length} ${t("targets_count")} · ${t("multi_hint")}`;
    }
  },
  typeLabel(t){ return ({username:"Никнейм",email:"Email",phone:"Телефон",domain:"Домен",ip:"IP",name:"Имя"})[t]||t; },

  renderExamples() {
    const ex = [
      ["Никнейм","johndoe"], ["Email","alex@example.com"], ["Телефон","+79991234567"],
      ["Домен","example.com"], ["Имя","Maria Petrova"]
    ];
    const box = $("#examples"); box.innerHTML="";
    ex.forEach(([lab,val])=>{
      const c = el("button","example-chip",`<b>${lab}</b>${val}`);
      c.onclick = ()=>{ this.entryRows[0]=val; this.renderEntryRows(); const f=$("#entry-rows input"); if(f) f.focus(); };
      box.appendChild(c);
    });
  },

  startFromInput() {
    const targets = this.entryRows.map(v=>v.trim()).filter(Boolean);
    if (!targets.length) { this.toast("Введите цель исследования", "err"); const f=$("#entry-rows input"); if(f) f.focus(); return; }
    const detected = targets.map(detectType).filter(d=>d.type);
    if (!detected.length) { this.toast("Не удалось определить тип данных", "err"); return; }
    if (detected.length === 1) this.startInvestigation(detected[0]);
    else this.startMultiInvestigation(detected);
  },

  // ---------------- INVESTIGATION ----------------
  async startInvestigation(detected, rerun) {
    if (this.engine) this.engine.cancel();
    const id = rerun && this.current ? this.current.id : ("inv_"+Date.now());
    this.current = { id, detected, target: detected.value, type: detected.type,
      result: null, startedAt: new Date().toISOString(), graphImg:null };
    this.modules = {}; this.running = true;
    this.showWork();
    this.switchTab("graph");
    this.graph.reset(); this.graph.resize();
    $("#wh-target").textContent = detected.value;
    $("#wh-type").textContent = this.typeLabel(detected.type);
    $("#wh-dot").style.background = typeMeta(detected.type).color;
    $("#details-wrap").innerHTML = "";
    $("#report-wrap").innerHTML = "";
    this.renderProgress();

    const handlers = {
      onModule: (m)=>this.onModule(m),
      onNode: (n)=>{ this.graph.addNode(n); if(this.current.result) {} this._collectNode(n); },
      onEdge: (e)=>this.graph.addEdge(e),
      onLog: (mod,line)=>this.onLog(mod,line),
      onDone: (res)=>this.onDone(res),
    };
    this._nodes = []; this._edges = [];
    handlers.onNodeOrig = handlers.onNode;
    this.engine = new Engine({
      onModule: handlers.onModule,
      onNode: (n)=>{ this.graph.addNode(n); this._nodes.push(n); },
      onEdge: (e)=>{ this.graph.addEdge(e); this._edges.push(e); },
      onLog: handlers.onLog,
      onDone: handlers.onDone,
    });
    setTimeout(()=>this.graph.fit(), 600);
    this._fitTimer = setInterval(()=>{ if(this.running) this.graph.fit(); }, 1400);
    await this.engine.run(detected);
  },

  _collectNode(){},

  // ---------------- MULTI-TARGET INVESTIGATION (item 3) ----------------
  async startMultiInvestigation(detectedList) {
    if (this.engine) this.engine.cancel();
    detectedList = detectedList.slice(0, this.MAX_TARGETS);
    const id = "inv_"+Date.now();
    this.current = { id, detected: detectedList[0], multi: detectedList, target: detectedList.map(d=>d.value).join(" + "),
      type: "multi", result: null, startedAt: new Date().toISOString(), graphImg: null };
    this.modules = {}; this.running = true; this._multi = true;
    this.showWork(); this.switchTab("graph");
    this.graph.reset(); this.graph.resize();
    $("#wh-target").textContent = `${detectedList.length} ${t("targets_count")}`;
    $("#wh-type").textContent = t("multi_mode");
    $("#wh-dot").style.background = "linear-gradient(90deg," + detectedList.map((_,i)=>this.TARGET_COLORS[i%5]).join(",") + ")";
    $("#details-wrap").innerHTML = ""; $("#report-wrap").innerHTML = "";
    this.renderProgress();

    this._nodes = []; this._edges = []; this._results = [];
    const keyMap = {}; let gid = 0;
    const nodeKey = (n)=> n.kind + "::" + (""+(n.label||"")).toLowerCase() + "::" + (""+(n.sub||"")).toLowerCase();

    this._fitTimer = setInterval(()=>{ if(this.running) this.graph.fit(); }, 1400);

    for (let ti=0; ti<detectedList.length; ti++) {
      if (this.cancelledMulti) break;
      const det = detectedList[ti];
      const color = this.TARGET_COLORS[ti % this.TARGET_COLORS.length];
      const idMap = {};
      const targetLabel = det.value;

      const emitNode = (n)=>{
        const key = nodeKey(n);
        if (keyMap[key]) {
          const exId = keyMap[key];
          idMap[n.id] = exId;
          const gn = this.graph.byId[exId];
          if (gn) { gn.origins = gn.origins||[]; if(!gn.origins.includes(ti)) gn.origins.push(ti); gn.shared = gn.origins.length>1; }
          const stored = this._nodes.find(x=>x.id===exId);
          if (stored) { stored.origins = gn?gn.origins:stored.origins; stored.shared = gn?gn.shared:true; }
          return;
        }
        const newId = "g"+(++gid);
        idMap[n.id] = newId;
        const gn = Object.assign({}, n, { id: newId, origins:[ti], originColor: color });
        keyMap[key] = newId;
        this.graph.addNode(gn);
        this._nodes.push(gn);
      };
      const emitEdge = (e)=>{
        const from = idMap[e.from], to = idMap[e.to];
        if (from && to) { const ge = { from, to, kind: e.kind, origin: ti }; this.graph.addEdge(ge); this._edges.push(ge); }
      };

      this.engine = new Engine({
        onModule: (m)=>{ this.onMultiModule(m, ti, targetLabel, color); },
        onNode: emitNode,
        onEdge: emitEdge,
        onLog: (mod,line)=>this.onLog(`t${ti}_${mod}`, line),
        onDone: (res)=>{ this._results.push({ detected: det, result: res, color, ti }); },
      });
      await this.engine.run(det);
    }

    this.onMultiDone();
  },

  onMultiModule(m, ti, targetLabel, color) {
    const nid = `t${ti}_${m.id}`;
    this.modules[nid] = Object.assign(this.modules[nid]||{logs:[]}, m, { id: nid, _baseId: m.id, _targetLabel: targetLabel, _targetColor: color });
    this.renderProgress();
  },

  onMultiDone() {
    this.running = false;
    clearInterval(this._fitTimer);
    // count intersections
    const shared = this._nodes.filter(n=>n.shared);
    const res = {
      target: this.current.target, type: "multi",
      targets: this._results.map(r=>({ value: r.detected.value, type: r.detected.type, color: r.color })),
      results: this._results.map(r=>({ value: r.detected.value, type: r.detected.type, modules: r.result.modules })),
      intersections: shared.map(n=>({ label: n.label, kind: n.kind, sub: n.sub, origins: n.origins })),
      nodes: this._nodes.map(n=>({id:n.id,kind:n.kind,label:n.label,sub:n.sub,data:n.data,root:!!n.root,origins:n.origins,shared:!!n.shared,originColor:n.originColor})),
      edges: this._edges.map(e=>({from:e.from,to:e.to,kind:e.kind,origin:e.origin})),
      startedAt: this.current.startedAt, finishedAt: new Date().toISOString(),
    };
    this.current.result = res;
    this.renderProgress();
    this.renderMultiDetails(res);
    this.renderReport(res);
    $("#tab-details-count").textContent = res.nodes.length;
    this.graph.fit();
    setTimeout(()=>{ this.current.graphImg = this.graphDataURL(); this.saveCurrent(); }, 400);
    this.toast(`${t("progress_done")} · ${shared.length} ${t("intersections")}`, "ok");
  },

  renderMultiDetails(res) {
    const w = $("#details-wrap"); w.innerHTML = "";
    // intersections banner first
    const sec = el("div","det-section");
    const colorFor = (i)=>this.TARGET_COLORS[i%5];
    let interHtml = "";
    if (res.intersections.length) {
      interHtml = `<table class="data"><thead><tr><th>Узел</th><th>Тип</th><th>Общий для</th></tr></thead><tbody>` +
        res.intersections.map(x=>`<tr><td><b>${x.label}</b>${x.sub?` <span class="muted">(${x.sub})</span>`:""}</td><td>${this.typeLabel(x.kind)||x.kind}</td><td>${x.origins.map(o=>`<span class="pill" style="background:${colorFor(o)}22;color:${colorFor(o)}">${res.targets[o]?res.targets[o].value:o}</span>`).join(" ")}</td></tr>`).join("") +
        `</tbody></table>`;
    } else {
      interHtml = `<p class="muted">Общих узлов между целями не обнаружено.</p>`;
    }
    sec.innerHTML = `<h3>${icon("link")} ${t("intersections")} <span class="badge">${res.intersections.length}</span></h3>`;
    sec.appendChild(el("div","",interHtml));
    w.appendChild(sec);
    // per-target details
    res.results.forEach((r, i)=>{
      const head = el("div","det-section");
      head.innerHTML = `<h3><span class="hi-type" style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${colorFor(i)}"></span> ${t("target")}: <span class="mono">${r.value}</span> <span class="badge">${this.typeLabel(r.type)}</span></h3>`;
      w.appendChild(head);
      this.renderDetailsInto(w, { target: r.value, type: r.type, modules: r.modules });
    });
  },

  onModule(m) {
    this.modules[m.id] = Object.assign(this.modules[m.id]||{logs:[]}, m);
    this.renderProgress();
  },
  onLog(mod, line) {
    const M = this.modules[mod] = this.modules[mod]||{logs:[]};
    M.logs = M.logs||[]; M.logs.push(line); if(M.logs.length>60) M.logs.shift();
    const logEl = $(`#mlog-${mod}`);
    if (logEl) { logEl.innerHTML = M.logs.slice(-30).map(l=>`<div>${l}</div>`).join(""); logEl.scrollTop=logEl.scrollHeight; }
  },

  renderProgress() {
    const ids = Object.keys(this.modules);
    const done = ids.filter(i=>["done","error","skipped"].includes(this.modules[i].status)).length;
    const total = ids.length || 1;
    const pct = Math.round(done/total*100);
    const wrap = $("#progress-wrap");
    const ringR=24, circ=2*Math.PI*ringR;
    let html = `<div class="progress-top">
      <div class="progress-ring">
        <svg width="56" height="56"><circle cx="28" cy="28" r="${ringR}" stroke="var(--bg-3)" stroke-width="5" fill="none"/>
        <circle cx="28" cy="28" r="${ringR}" stroke="var(--accent)" stroke-width="5" fill="none" stroke-linecap="round"
          stroke-dasharray="${circ}" stroke-dashoffset="${circ*(1-pct/100)}" style="transition:stroke-dashoffset .4s"/></svg>
        <div class="pct">${pct}%</div>
      </div>
      <div class="progress-info"><h3>${this.running?t("progress_running"):t("progress_done")}</h3>
      <p>${done}/${total} ${t("modules").toLowerCase()} · ${this.current?this.current.target:""}</p></div></div>`;
    html += `<div class="module-grid">`;
    for (const id of ids) {
      const m = this.modules[id];
      const stCls = {pending:"st-pending",running:"st-running",done:"st-done",error:"st-error",skipped:"st-skipped"}[m.status]||"st-pending";
      const stLbl = {pending:t("status_pending"),running:t("status_running"),done:t("status_done"),error:t("status_error"),skipped:t("status_skipped")}[m.status];
      const spin = m.status==="running"?'<span class="spin"></span>':'';
      const prog = m.progress!=null? Math.round(m.progress*100) : (m.status==="done"?100:0);
      const baseId = m._baseId || id;
      const modName = MOD_NAMES[baseId] || m.name || baseId;
      const modIcon = MOD_ICONS[baseId] || "info";
      const tgtBadge = m._targetColor ? `<span class="mc-target" style="background:${m._targetColor}22;color:${m._targetColor}" title="${m._targetLabel||""}">${(m._targetLabel||"").slice(0,14)}</span>` : "";
      html += `<div class="mod-card ${m.logs&&m.logs.length?'expanded':''}" data-mod="${id}">
        <div class="mc-head">
          <div class="mc-ico">${icon(modIcon)}</div>
          <div class="mc-name">${modName}${tgtBadge}</div>
          <div class="mc-status ${stCls}">${spin}${stLbl}</div>
        </div>
        <div class="mc-sub">${m.sub||"&nbsp;"}</div>
        <div class="mc-bar"><i style="width:${prog}%"></i></div>
        <div class="mc-log" id="mlog-${id}">${(m.logs||[]).slice(-30).map(l=>`<div>${l}</div>`).join("")}</div>
      </div>`;
    }
    html += `</div>`;
    wrap.innerHTML = html;
  },

  onDone(res) {
    this.running = false;
    clearInterval(this._fitTimer);
    res.nodes = this._nodes.map(n=>({id:n.id,kind:n.kind,label:n.label,sub:n.sub,data:n.data,root:!!n.root}));
    res.edges = this._edges.map(e=>({from:e.from,to:e.to,kind:e.kind}));
    this.current.result = res;
    this.renderProgress();
    this.renderDetails(res);
    this.renderReport(res);
    $("#tab-details-count").textContent = res.nodes.length;
    this.graph.fit();
    setTimeout(()=>{ this.current.graphImg = this.graphDataURL(); this.saveCurrent(); }, 400);
    this.toast(t("progress_done"), "ok");
  },

  async saveCurrent() {
    if (!this.current || !this.current.result) return;
    const s = buildSummary(this.current.result);
    const existing = await Store.getInvestigation(this.current.id);
    const rec = {
      id: this.current.id, target: this.current.target, type: this.current.type,
      customName: (existing && existing.customName) || this.current.customName || "",
      startedAt: this.current.result.startedAt, finishedAt: this.current.result.finishedAt,
      summary: s, result: this.current.result, graphImg: this.current.graphImg
    };
    await Store.saveInvestigation(rec);
    await this.renderHistory();
  },

  // ---------------- DETAILS ----------------
  renderDetails(res) {
    const w = $("#details-wrap"); w.innerHTML="";
    this.renderDetailsInto(w, res);
  },
  renderDetailsInto(w, res) {
    const m = res.modules;
    const mk = (title, badge, inner) => {
      const sec = el("div","det-section");
      sec.innerHTML = `<h3>${icon("dots")} ${title} ${badge!=null?`<span class="badge">${badge}</span>`:""}</h3>`;
      sec.appendChild(inner); w.appendChild(sec);
    };
    const tableEl = (head, rows) => {
      const t = el("table","data");
      t.innerHTML = `<thead><tr>${head.map(h=>`<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join("")}</tr>`).join("")}</tbody>`;
      return t;
    };
    const statusPill = (s)=>{const map={found:["pill-ok","найден"],notfound:["pill-no","нет"],private:["pill-priv","приватный"],error:["pill-err","ошибка"]};const[c,l]=map[s]||["pill-no",s];return `<span class="pill ${c}">${l}</span>`;};
    const investigate = (type,val)=>`<span class="investigate-link" onclick="App.investigateFrom('${type}','${(""+val).replace(/'/g,"\\'")}')">→ ${t("investigate").split(" ")[0]}</span>`;

    if (m.username_scan) {
      const rows = m.username_scan.rows.filter(r=>r.status!=="notfound").map(r=>[
        `<div style="display:flex;align-items:center;gap:8px">${r.avatar?`<img class="avatar-sm" src="${r.avatar}" alt="">`:""}<b>${r.platform}</b></div>`,
        r.cat, statusPill(r.status),
        r.followers!=null?r.followers.toLocaleString():"—",
        r.lastSeen||"—", r.created??"—",
        `<a href="${r.url}" target="_blank">ссылка</a> ${r.status==="found"?investigate("username",res.target):""}`
      ]);
      mk(MOD_NAMES.username_scan, `${m.username_scan.found}/${m.username_scan.total}`, tableEl(["Платформа","Категория","Статус","Подписчики","Активность","Рег.","Действия"], rows));
    }
    if (m.github_intel && m.github_intel.profile) {
      const g = m.github_intel.profile;
      mk(MOD_NAMES.github_intel, null, tableEl(["Поле","Значение"], [["Логин",g.login],["Имя",g.name||"—"],["Репозитории",g.public_repos],["Подписчики",g.followers],["Локация",g.location||"—"],["Создан",g.created_at||"—"]]));
    }
    if (m.breach_check) {
      const sevPill=(sv)=>{const map={"критическая":"pill-err","высокая":"pill-warn","средняя":"pill-priv","низкая":"pill-no"};return `<span class="pill ${map[sv]||"pill-no"}">${sv||"—"}</span>`;};
      const rows = m.breach_check.breaches.map(b=>[`<b>${b.name}</b>`,b.year,sevPill(b.severity),(b.types||[]).map(t=>`<span class="pill pill-no" style="margin:1px">${t}</span>`).join(" ")||b.data,b.count]);
      mk(MOD_NAMES.breach_check, m.breach_check.breaches.length, m.breach_check.breaches.length? tableEl(["Утечка","Год","Опасность","Данные","Записей"],rows) : el("p","muted","Утечек не обнаружено."));
    }
    if (m.email_validate){const e=m.email_validate; mk(MOD_NAMES.email_validate,null,tableEl(["Поле","Значение"],[["Домен",`${e.domain} ${investigate("domain",e.domain)}`],["MX",e.mx?'<span class="pill pill-ok">да</span>':'<span class="pill pill-err">нет</span>'],["Одноразовый",e.disposable?"да":"нет"],["Репутация",e.reputation]]));}
    if (m.email_services&&m.email_services.services.length) mk(MOD_NAMES.email_services,m.email_services.services.length,el("p","",m.email_services.services.map(s=>`<span class="pill pill-ok" style="margin:2px">${s}</span>`).join(" ")));
    if (m.gravatar) mk(MOD_NAMES.gravatar,null,el("p","muted",`${m.gravatar.exists?"Профиль найден":"Не найден"} · <code>${m.gravatar.hash}</code>`));
    if (m.phone_meta){const p=m.phone_meta; mk(MOD_NAMES.phone_meta,null,tableEl(["Поле","Значение"],[["Страна",p.country],["Оператор",p.carrier],["Тип линии",p.line],["Валидный",p.valid?"да":"нет"]]));}
    if (m.messenger_check){const c=m.messenger_check; mk(MOD_NAMES.messenger_check,null,el("p","",`Telegram: ${c.telegram?'<span class="pill pill-ok">найден</span>':'<span class="pill pill-no">нет</span>'} &nbsp; WhatsApp: ${c.whatsapp?'<span class="pill pill-ok">найден</span>':'<span class="pill pill-no">нет</span>'}`));}
    if (m.phone_mentions&&m.phone_mentions.rows.length) mk(MOD_NAMES.phone_mentions,m.phone_mentions.rows.length,tableEl(["Источник","Контекст"],m.phone_mentions.rows.map(r=>[r.source,r.context])));
    if (m.name_mentions) mk(MOD_NAMES.name_mentions,m.name_mentions.rows.length,tableEl(["Источник","Заголовок","Релевантность"],m.name_mentions.rows.map(r=>[r.source,r.title,`<b>${r.score}%</b>`])));
    if (m.username_gen) mk(MOD_NAMES.username_gen,m.username_gen.rows.length,tableEl(["Никнейм","Вероятность","Платформ","Действие"],m.username_gen.rows.map(r=>[`<code>${r.username}</code>`,`<b>${r.probability}%</b>`,r.platforms,investigate("username",r.username)])));
    if (m.social_match) mk(MOD_NAMES.social_match,m.social_match.rows.length,tableEl(["Сеть","Совпадение","Локация"],m.social_match.rows.map(r=>[r.network,`<b>${r.match}%</b>`,r.location])));
    if (m.whois){const wm=m.whois; mk(MOD_NAMES.whois,null,tableEl(["Поле","Значение"],[["Регистратор",wm.registrar],["Создан",wm.created],["Истекает",wm.expires],["Регистрант",wm.registrant||"—"],["Страна",wm.country||"—"],["NS",(wm.nameservers||[]).join("<br>")]]));}
    if (m.dns_records){
      const d=m.dns_records;
      const keys=Object.keys(d).filter(k=>d[k]&&d[k].length);
      const DNS_META={A:"#5b8cff",AAAA:"#7aa2ff",MX:"#46c98b",NS:"#e6b350",TXT:"#b07ad6",CNAME:"#59b0d6",SOA:"#ef6f6f"};
      const wrap=el("div","dns-grid");
      keys.forEach(k=>{
        const card=el("div","dns-card");
        const color=DNS_META[k]||"var(--accent)";
        const values=d[k].map(v=>`<div class="dns-val mono">${(""+v).replace(/[&<>]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;"}[c]))}</div>`).join("");
        card.innerHTML=`<div class="dns-head"><span class="dns-type" style="background:${color}1f;color:${color};border-color:${color}66">${k}</span><span class="dns-count">${d[k].length}</span></div><div class="dns-vals">${values}</div>`;
        wrap.appendChild(card);
      });
      const cnt=keys.reduce((a,k)=>a+d[k].length,0);
      mk(MOD_NAMES.dns_records,cnt,wrap);
    }
    if (m.subdomains) mk(MOD_NAMES.subdomains,m.subdomains.subs.length,tableEl(["Хост","IP","Статус","Действие"],m.subdomains.subs.map(s=>[`<code>${s.host}</code>`,s.ip,s.live?'<span class="pill pill-ok">активен</span>':'<span class="pill pill-no">неактивен</span>',investigate("domain",s.host)])));
    if (m.ssl_certs) mk(MOD_NAMES.ssl_certs,m.ssl_certs.certs.length,tableEl(["Издатель","С","По","SAN"],m.ssl_certs.certs.map(c=>[c.issuer,c.valid_from,c.valid_to,`<code>${c.san}</code>`])));
    if (m.ports_shodan) mk(MOD_NAMES.ports_shodan,m.ports_shodan.ports.length,m.ports_shodan.ports.length?tableEl(["Порт","Сервис"],m.ports_shodan.ports.map(p=>[`<b>${p.p}</b>`,p.s])):el("p","muted","Открытых портов не обнаружено."));
    if (m.geo_asn){const g=m.geo_asn; mk(MOD_NAMES.geo_asn,null,tableEl(["Поле","Значение"],[["Организация",g.org],["Страна",g.country],["Город",g.city],["ASN",g.asn],["Диапазон",g.range||"—"]]));}
    if (m.tech_stack) mk(MOD_NAMES.tech_stack,m.tech_stack.tech.length,el("p","",m.tech_stack.tech.map(x=>`<span class="pill pill-no" style="margin:2px">${x}</span>`).join(" ")));
    if (m.dorks) mk(MOD_NAMES.dorks,m.dorks.dorks.length,tableEl(["Запрос","Ссылка"],m.dorks.dorks.map(d=>[`<code>${d.query}</code>`,`<a href="${d.url}" target="_blank">поиск</a>`])));
    if (m.paste_search && m.paste_search.rows.length) mk(MOD_NAMES.paste_search,m.paste_search.rows.length,tableEl(["Сайт","ID","Дата","Контекст","Ссылка"],m.paste_search.rows.map(r=>[`<b>${r.site}</b>`,`<code>${r.id}</code>`,r.date,r.context,`<a href="${r.url}" target="_blank">открыть</a>`])));
    if (m.tg_channels && m.tg_channels.rows.length) mk(MOD_NAMES.tg_channels,m.tg_channels.rows.length,tableEl(["Канал","Подписчики","Контекст","Дата"],m.tg_channels.rows.map(r=>[`<code>${r.channel}</code>`,r.subs,r.context,r.date])));
    if (m.phone_listings && m.phone_listings.rows.length) mk(MOD_NAMES.phone_listings,m.phone_listings.rows.length,tableEl(["Сайт","Имя","Контекст","Дата","Ссылка"],m.phone_listings.rows.map(r=>[`<b>${r.site}</b>`,`${r.name} ${investigate("name",r.name)}`,r.context,r.date,`<a href="${r.url}" target="_blank">открыть</a>`])));
    if (m.reverse_image) {
      const ri=m.reverse_image; const box=el("div","");
      box.innerHTML=`<div style="display:flex;gap:14px;align-items:flex-start"><img src="${ri.avatar}" alt="" style="width:72px;height:72px;border-radius:12px;border:1px solid var(--border)"><div style="flex:1">${ri.matches.length?`<table class="data"><thead><tr><th>Источник</th><th>Схожесть</th><th>Ссылка</th></tr></thead><tbody>${ri.matches.map(x=>`<tr><td>${x.source}</td><td><b>${x.similarity}%</b></td><td><a href="${x.url}" target="_blank">открыть</a></td></tr>`).join("")}</tbody></table>`:'<p class="muted">Похожих изображений не найдено.</p>'}</div></div>`;
      mk(MOD_NAMES.reverse_image, ri.matches.length, box);
    }
    if (m.mentions&&m.mentions.rows.length) mk(MOD_NAMES.mentions,m.mentions.rows.length,tableEl(["Источник","Заголовок","Дата"],m.mentions.rows.map(r=>[r.source,r.title,r.date])));
  },

  investigateFrom(type, val) {
    const d = detectType(val);
    this.toast(`Новое исследование: ${val}`, "info");
    this.startInvestigation(d.type?d:{type,value:val});
  },

  // ---------------- REPORT TAB ----------------
  renderReport(res) {
    const w = $("#report-wrap");
    const s = buildSummary(res);
    w.innerHTML = `
      <div class="det-section">
        <h3>${icon("flag")} ${t("summary")}</h3>
        <table class="data"><tbody>
          <tr><td><b>${t("target")}</b></td><td class="mono">${res.target}</td></tr>
          <tr><td><b>Тип</b></td><td>${this.typeLabel(res.type)}</td></tr>
          <tr><td><b>Дата сбора</b></td><td>${fmtDate(res.startedAt)}</td></tr>
          <tr><td><b>${t("accounts")}</b></td><td>${s.accounts}</td></tr>
          <tr><td><b>${t("breaches")}</b></td><td>${s.breaches}</td></tr>
          <tr><td><b>Узлов в графе</b></td><td>${s.nodes}</td></tr>
        </tbody></table>
      </div>
      <div class="det-section">
        <h3>${icon("export")} ${t("export")}</h3>
        <div class="src-list" style="grid-template-columns:repeat(auto-fill,minmax(160px,1fr))">
          <button class="set-row" style="cursor:pointer;justify-content:center" onclick="App.doExport('pdf')">${icon("pdf")} ${t("export_pdf")}</button>
          <button class="set-row" style="cursor:pointer;justify-content:center" onclick="App.doExport('html')">${icon("html")} ${t("export_html")}</button>
          <button class="set-row" style="cursor:pointer;justify-content:center" onclick="App.doExport('json')">${icon("json")} ${t("export_json")}</button>
          <button class="set-row" style="cursor:pointer;justify-content:center" onclick="App.doExport('csv')">${icon("json")} ${t("export_csv")}</button>
        </div>
        <p class="muted" style="margin-top:10px;font-size:var(--fs-sm)">${icon("info")} ${t("collected_note")} · ${fmtDate(res.startedAt)}</p>
      </div>`;
  },

  // ---------------- EXPORT ----------------
  graphDataURL(){ try { return $("#graph-canvas").toDataURL("image/png"); } catch(_) { return null; } },
  screenshotGraph(){
    const url=this.graphDataURL(); if(!url) return;
    this.download(`graph-${this.current.target}.png`, url, true);
    this.toast("Скриншот графа сохранён","ok");
  },
  openExportMenu(){ this.switchTab("report"); },
  async doExport(kind) {
    if (!this.current || !this.current.result) { this.toast("Нет данных для экспорта","err"); return; }
    const res = this.current.result;
    const safe = res.target.replace(/[^a-z0-9._-]+/gi,"_");
    const img = this.current.graphImg || this.graphDataURL();
    if (kind==="json") return this.saveText(`osint-${safe}.json`, exportJSON(res), "application/json");
    if (kind==="csv") return this.saveText(`osint-${safe}.csv`, exportCSV(res), "text/csv");
    if (kind==="html") return this.saveText(`osint-${safe}.html`, buildReportHTML(res, img, {interactive:true}), "text/html");
    if (kind==="pdf") {
      const html = buildReportHTML(res, img, {interactive:false});
      if (window.api && window.api.exportPDF) {
        const r = await window.api.exportPDF(html, `osint-${safe}.pdf`);
        if (r && r.ok) this.toast(t("exported")(r.path||"PDF"),"ok"); else this.toast("Экспорт PDF отменён","err");
      } else {
        // browser fallback: open print dialog
        const win = window.open("", "_blank");
        if (win){ win.document.write(html); win.document.close(); setTimeout(()=>win.print(), 400); this.toast("Откройте диалог печати → Сохранить как PDF","info"); }
        else this.toast("Разрешите всплывающие окна для PDF","err");
      }
      return;
    }
  },
  saveText(name, text, mime) {
    if (window.api && window.api.saveFile) {
      window.api.saveFile(name, text).then(r=>{ if(r&&r.ok) this.toast(t("exported")(r.path||name),"ok"); else this.toast("Сохранение отменено","err"); });
    } else {
      const blob = new Blob([text],{type:mime}); const url=URL.createObjectURL(blob);
      this.download(name, url); setTimeout(()=>URL.revokeObjectURL(url), 4000);
      this.toast(t("exported")(name),"ok");
    }
  },
  download(name, url, isData) { const a=el("a"); a.href=url; a.download=name; document.body.appendChild(a); a.click(); a.remove(); },

  // ---------------- VIEWS ----------------
  goEmpty(){ this.hideAll(); $("#view-empty").classList.remove("hidden"); this.current=null; this.activeHist=null; this.renderHistory(); this.entryRows=[""]; this.renderEntryRows(); setTimeout(()=>{ const f=$("#entry-rows input"); if(f) f.focus(); },50); },
  showWork(){ this.hideAll(); $("#view-work").classList.remove("hidden"); setTimeout(()=>this.graph.resize(),30); },
  showSettingsView(){ this.hideAll(); $("#view-settings").classList.remove("hidden"); },
  hideAll(){ $("#view-empty").classList.add("hidden"); $("#view-work").classList.add("hidden"); $("#view-settings").classList.add("hidden"); this.closeRight(); },

  switchTab(tab) {
    this.activeTab = tab;
    $$(".tab").forEach(t=>t.classList.toggle("active", t.dataset.tab===tab));
    $("#pane-graph").classList.toggle("hidden", tab!=="graph");
    $("#pane-editor").classList.toggle("hidden", tab!=="editor");
    $("#pane-details").classList.toggle("hidden", tab!=="details");
    $("#pane-report").classList.toggle("hidden", tab!=="report");
    if (tab==="graph") setTimeout(()=>this.graph.resize(),20);
    if (tab==="editor") this.enterEditor();
    else if (this.editor) this.editor.stop();
  },

  // ---------------- GRAPH EDITOR (item 5) ----------------
  bindEditor() {
    const set=(id,name)=>{ const e=$(id); if(e) e.innerHTML=icon(name); };
    set("#ed-ic-node","plus"); set("#ed-ic-note","flag"); set("#ed-ic-connect","link"); set("#ed-ic-del","trash");
    const an=$("#ed-add-node"); if(an) an.onclick=()=>this.editEditorNode(null);
    const ann=$("#ed-add-note"); if(ann) ann.onclick=()=>{ const n=this.editor.addNote("Новая заметка"); this.editEditorNote(n); };
    const con=$("#ed-connect"); if(con) con.onclick=()=>this.editor.setMode("connect");
    const del=$("#ed-delete"); if(del) del.onclick=()=>this.editor.setMode("delete");
  },
  enterEditor() {
    if (!this.current || !this.current.result) return;
    const r = this.current.result;
    this.editor.load(r.nodes||[], r.edges||[], r.editor);
    this.editor.mode = "select"; this.onEditorMode("select");
    setTimeout(()=>{ this.editor.resize(); this.editor.start(); }, 20);
    this.updateEditorHint();
  },
  onEditorMode(mode) {
    const con=$("#ed-connect"), del=$("#ed-delete");
    if(con) con.classList.toggle("on", mode==="connect");
    if(del) del.classList.toggle("on", mode==="delete");
    this.updateEditorHint();
  },
  updateEditorHint() {
    const h=$("#ed-hint"); if(!h) return;
    const m=this.editor?this.editor.mode:"select";
    h.textContent = m==="connect" ? t("ed_hint_connect") : m==="delete" ? t("ed_hint_delete") : t("ed_hint_select");
  },
  onEditorChange(data) {
    if (!this.current || !this.current.result) return;
    this.current.result.editor = data;
    clearTimeout(this._edSaveT);
    this._edSaveT = setTimeout(()=>this.saveCurrent(), 600);
  },
  onEditorSelect(n) { /* reserved: could open right panel */ },
  promptConnect(from, to) {
    const o = el("div","overlay"); o.onclick=(e)=>this.closeOverlaysIf(e);
    o.innerHTML = `<div class="modal-card" style="max-width:420px">
      <div class="m-ico">${icon("link")}</div>
      <h2>${t("ed_connect_title")}</h2>
      <p class="muted" style="font-size:var(--fs-sm)">${from.label} → ${to.label}</p>
      <input id="ed-edge-label" class="modal-input" placeholder="${t("ed_edge_label")}" maxlength="40">
      <div class="modal-actions"><button class="ghost" id="ed-c-cancel">${t("cancel")}</button><button class="primary" id="ed-c-ok">${t("ed_connect")}</button></div>
    </div>`;
    $("#overlay-root").appendChild(o);
    const inp=$("#ed-edge-label"); inp.focus();
    const ok=()=>{ this.editor.connect(from.id, to.id, inp.value.trim()); this.closeOverlays(); };
    $("#ed-c-ok").onclick=ok;
    $("#ed-c-cancel").onclick=()=>this.closeOverlays();
    inp.onkeydown=(e)=>{ if(e.key==="Enter") ok(); };
  },
  editEditorNode(node) {
    const isNew = !node;
    const o = el("div","overlay"); o.onclick=(e)=>this.closeOverlaysIf(e);
    const cur = node || { kind:"account", label:"", sub:"", note:"" };
    o.innerHTML = `<div class="modal-card" style="max-width:440px">
      <div class="m-ico">${icon("network")}</div>
      <h2>${isNew? t("ed_add_node") : t("ed_edit_node")}</h2>
      <label class="ed-flabel">${t("ed_node_type")}</label>
      <select id="ed-n-kind" class="modal-input">${EDITOR_NODE_TYPES.map(tp=>`<option value="${tp.kind}" ${cur.kind===tp.kind?"selected":""}>${tp.label}</option>`).join("")}</select>
      <label class="ed-flabel">${t("ed_node_label")}</label>
      <input id="ed-n-label" class="modal-input" value="${(cur.label||"").replace(/"/g,"&quot;")}" placeholder="Название…">
      <label class="ed-flabel">${t("ed_node_sub")}</label>
      <input id="ed-n-sub" class="modal-input" value="${(cur.sub||"").replace(/"/g,"&quot;")}" placeholder="Подзаголовок…">
      <label class="ed-flabel">${t("ed_node_note")}</label>
      <textarea id="ed-n-note" class="modal-input" rows="2" placeholder="Заметка…">${(cur.note||"").replace(/</g,"&lt;")}</textarea>
      <div class="modal-actions">
        ${isNew?"":`<button class="ghost" id="ed-n-del" style="color:var(--err);margin-right:auto">${t("delete")}</button>`}
        <button class="ghost" id="ed-n-cancel">${t("cancel")}</button>
        <button class="primary" id="ed-n-ok">${isNew? t("ed_add_node") : t("ed_save_node")}</button>
      </div>
    </div>`;
    $("#overlay-root").appendChild(o);
    $("#ed-n-label").focus();
    $("#ed-n-ok").onclick=()=>{
      const kind=$("#ed-n-kind").value, label=$("#ed-n-label").value.trim()||"Без названия", sub=$("#ed-n-sub").value.trim(), note=$("#ed-n-note").value.trim();
      if (isNew) this.editor.addNode(kind, label, sub, note);
      else this.editor.updateNode(node.id, { kind, label, sub, note });
      this.closeOverlays();
    };
    $("#ed-n-cancel").onclick=()=>this.closeOverlays();
    const dl=$("#ed-n-del"); if(dl) dl.onclick=()=>{ this.editor.deleteNode(node.id); this.closeOverlays(); };
  },
  editEditorNote(note) {
    const o = el("div","overlay"); o.onclick=(e)=>this.closeOverlaysIf(e);
    o.innerHTML = `<div class="modal-card" style="max-width:420px">
      <div class="m-ico" style="background:color-mix(in srgb,var(--warn) 16%,transparent);color:var(--warn)">${icon("flag")}</div>
      <h2>${t("ed_note_title")}</h2>
      <textarea id="ed-note-text" class="modal-input" rows="3" placeholder="Текст заметки…">${(note.text||"").replace(/</g,"&lt;")}</textarea>
      <div class="modal-actions">
        <button class="ghost" id="ed-note-del" style="color:var(--err);margin-right:auto">${t("delete")}</button>
        <button class="ghost" id="ed-note-cancel">${t("cancel")}</button>
        <button class="primary" id="ed-note-ok">${t("ed_save_node")}</button>
      </div>
    </div>`;
    $("#overlay-root").appendChild(o);
    const ta=$("#ed-note-text"); ta.focus();
    $("#ed-note-ok").onclick=()=>{ this.editor.updateNote ? this.editor.updateNote(note.id,ta.value) : (note.text=ta.value, this.editor._save()); this.closeOverlays(); };
    $("#ed-note-cancel").onclick=()=>this.closeOverlays();
    $("#ed-note-del").onclick=()=>{ this.editor.deleteNote(note.id); this.closeOverlays(); };
  },

  // ---------------- RIGHT PANEL ----------------
  showNode(n) {
    const meta = (typeMeta(n.kind) || {color:"var(--accent)",icon:"link"});
    const st = NODE_STYLE[n.kind]||NODE_STYLE.account;
    $("#right-ico").style.background = resolveColor(st.color);
    $("#right-ico").innerHTML = icon(st.icon);
    $("#right-title").textContent = n.label;
    $("#right-sub").textContent = n.kind;
    const body = $("#right-body"); body.innerHTML="";
    const d = n.data||{};
    const kv = (k,v,mono)=>{ const e=el("div","kv"); e.innerHTML=`<div class="k">${k}</div><div class="v ${mono?'mono':''}">${v}</div>`; body.appendChild(e); };
    if (d.avatar) { const a=el("div"); a.style.cssText="margin-bottom:14px;display:flex;justify-content:center"; a.innerHTML=`<img src="${d.avatar}" alt="" style="width:80px;height:80px;border-radius:16px;border:1px solid var(--border)">`; body.appendChild(a); }
    if (n.sub) kv("Идентификатор", n.sub, true);
    Object.keys(d).forEach(key=>{
      if (["type","value","avatar"].includes(key)) return;
      let v = d[key];
      if (v==null||v==="") return;
      if (key==="links" && Array.isArray(v)) { if(!v.length) return; v = v.map(x=>`<a href="${/^https?:/.test(x)?x:"https://"+x}" target="_blank">${x}</a>`).join("<br>"); }
      else if (typeof v==="object") v = Array.isArray(v)? v.join(", ") : JSON.stringify(v);
      if (key==="url") v = `<a href="${d.url}" target="_blank">${d.url}</a>`;
      kv(this.fieldLabel(key), v, ["url","hash","ip"].includes(key));
    });
    if (!body.children.length) kv("Тип узла", n.kind);
    // actions
    const act = $("#right-actions"); act.innerHTML="";
    const investType = d.type || (n.kind==="account"?null:n.kind);
    const investVal = d.value || (n.kind==="account"? null : n.label);
    if (investType && investVal) {
      const b=el("button","primary",`${icon("search")} ${t("investigate")}`);
      b.onclick=()=>{ this.closeRight(); this.investigateFrom(investType, investVal); };
      act.appendChild(b);
    }
    if (d.url) { const b=el("button","",`${icon("link")} ${t("open_link")}`); b.onclick=()=>window.open(d.url,"_blank"); act.appendChild(b); }
    const cb=el("button","",`${icon("copy")} ${t("copy_value")}`); cb.onclick=()=>this.copy(n.label); act.appendChild(cb);
    $("#right").classList.add("open");
  },
  fieldLabel(k){ return ({platform:"Платформа",cat:"Категория",status:"Статус",followers:"Подписчики",posts:"Публикации",lastSeen:"Последняя активность",created:"Регистрация",bio:"Описание",links:"Ссылки в профиле",login:"Логин",name:"Имя",public_repos:"Репозитории",location:"Локация",company:"Компания",year:"Год",data:"Данные",count:"Записей",severity:"Опасность",types:"Типы данных",issuer:"Издатель",org:"Организация",asn:"ASN",country:"Страна",city:"Город",site:"Сайт",context:"Контекст",date:"Дата",channel:"Канал",subs:"Подписчики"})[k]||k; },
  closeRight(){ $("#right").classList.remove("open"); },

  copy(text){ navigator.clipboard.writeText(text).then(()=>this.toast(t("copied"),"ok")).catch(()=>{}); },

  // ---------------- HISTORY ----------------
  async renderHistory() {
    const list = $("#history-list");
    const q = $("#hist-search").value.toLowerCase().trim();
    let h = await Store.listHistory();
    if (q) h = h.filter(x=> ((x.customName||x.target)||"").toLowerCase().includes(q) || (x.type||"").includes(q));
    if (!h.length) { list.innerHTML=`<div class="hist-empty">${t("no_history").replace(/\n/g,"<br>")}</div>`; return; }
    list.innerHTML="";
    h.forEach(rec=>{
      const item = el("div","hist-item"+(this.activeHist===rec.id?" active":""));
      item.dataset.id = rec.id;
      const col = typeMeta(rec.type).color;
      const s = rec.summary||{accounts:0,breaches:0};
      const title = rec.customName || rec.target;
      item.innerHTML = `<div class="hi-top"><span class="hi-type" style="background:${col}"></span><span class="hi-target" title="${title}">${title}</span></div>
        <div class="hi-meta"><span><b>${s.accounts||0}</b> акк.</span>${s.breaches?`<span style="color:var(--err)"><b>${s.breaches}</b> утеч.</span>`:`<span>${t("no_breaches")}</span>`}<span>${new Date(rec.startedAt).toLocaleDateString()}</span></div>`;
      item.onclick = ()=>this.openHistory(rec.id);
      item.oncontextmenu = (e)=>{ e.preventDefault(); this.openHistoryMenu(e, rec); };
      list.appendChild(item);
    });
  },

  openHistoryMenu(e, rec) {
    this.closeHistoryMenu();
    const menu = el("div","ctx-menu");
    menu.innerHTML = `
      <button class="ctx-item" data-act="rename">${icon("name")}<span>${t("rename")}</span></button>
      <button class="ctx-item danger" data-act="delete">${icon("trash")}<span>${t("delete")}</span></button>`;
    document.body.appendChild(menu);
    const mw = 190, mh = 84;
    let x = e.clientX, y = e.clientY;
    if (x + mw > window.innerWidth) x = window.innerWidth - mw - 8;
    if (y + mh > window.innerHeight) y = window.innerHeight - mh - 8;
    menu.style.left = x + "px"; menu.style.top = y + "px";
    this._ctxMenu = menu;
    $("[data-act=rename]", menu).onclick = ()=>{ this.closeHistoryMenu(); this.startRename(rec); };
    $("[data-act=delete]", menu).onclick = ()=>{ this.closeHistoryMenu(); this.confirmDeleteHistory(rec); };
    setTimeout(()=>{
      this._ctxCloser = (ev)=>{ if(!menu.contains(ev.target)) this.closeHistoryMenu(); };
      document.addEventListener("mousedown", this._ctxCloser);
      document.addEventListener("scroll", ()=>this.closeHistoryMenu(), { once:true, capture:true });
    }, 0);
  },
  closeHistoryMenu() {
    if (this._ctxMenu) { this._ctxMenu.remove(); this._ctxMenu=null; }
    if (this._ctxCloser) { document.removeEventListener("mousedown", this._ctxCloser); this._ctxCloser=null; }
  },
  startRename(rec) {
    const item = $(`.hist-item[data-id="${rec.id}"]`);
    if (!item) return;
    const cur = rec.customName || rec.target;
    item.onclick = null; item.oncontextmenu = null;
    item.innerHTML = `<input class="hist-rename" value="${cur.replace(/"/g,"&quot;")}" maxlength="60">`;
    const input = $(".hist-rename", item);
    input.focus(); input.select();
    const commit = async ()=>{
      const name = input.value.trim();
      input.onblur = null;
      if (name && name !== rec.target) { await Store.renameInvestigation(rec.id, name); }
      else if (!name || name === rec.target) { await Store.renameInvestigation(rec.id, ""); }
      await this.renderHistory();
    };
    const cancel = ()=>{ input.onblur = null; this.renderHistory(); };
    input.onkeydown = (ev)=>{ if(ev.key==="Enter"){ev.preventDefault();commit();} else if(ev.key==="Escape"){ev.preventDefault();cancel();} };
    input.onblur = commit;
  },
  confirmDeleteHistory(rec) {
    const o = el("div","overlay"); o.onclick=(e)=>this.closeOverlaysIf(e);
    o.innerHTML = `<div class="modal-card" style="max-width:420px">
      <div class="m-ico" style="background:color-mix(in srgb,var(--err) 16%,transparent);color:var(--err)">${icon("trash")}</div>
      <h2>${t("delete_confirm_title")}</h2>
      <p>${t("delete_confirm_body")}</p>
      <div class="modal-actions"><button class="ghost" id="del-cancel">${t("cancel")}</button><button class="primary" id="del-ok" style="background:var(--err)">${t("delete")}</button></div>
    </div>`;
    $("#overlay-root").appendChild(o);
    $("#del-cancel").onclick = ()=>this.closeOverlays();
    $("#del-ok").onclick = async ()=>{
      this.closeOverlays();
      const item = $(`.hist-item[data-id="${rec.id}"]`);
      if (item) { item.classList.add("removing"); await new Promise(r=>setTimeout(r,220)); }
      await Store.deleteInvestigation(rec.id);
      if (this.activeHist === rec.id) { this.activeHist=null; }
      if (this.current && this.current.id === rec.id) { this.goEmpty(); }
      await this.renderHistory();
      this.toast(t("deleted"), "ok");
    };
  },
  async openHistory(id) {
    const rec = await Store.getInvestigation(id);
    if (!rec || !rec.result) return;
    this.activeHist = id; this.running=false;
    const isMulti = rec.type === "multi";
    this.current = { id, detected: isMulti? (rec.result.targets&&rec.result.targets[0]) : {type:rec.type,value:rec.target},
      multi: isMulti? rec.result.targets : null, target:rec.target, type:rec.type, result:rec.result, graphImg:rec.graphImg, customName: rec.customName||"" };
    this.modules = {};
    if (isMulti) {
      (rec.result.results||[]).forEach((r,ti)=>{ for(const k of Object.keys(r.modules)) this.modules[`t${ti}_${k}`]={status:"done", _baseId:k, _targetLabel:r.value, _targetColor:this.TARGET_COLORS[ti%5], sub:"", logs:[]}; });
    } else {
      for (const k of Object.keys(rec.result.modules||{})) this.modules[k]={status:"done", name:MOD_NAMES[k], sub:"", logs:[]};
    }
    this.showWork();
    $("#wh-target").textContent = isMulti ? `${(rec.result.targets||[]).length} ${t("targets_count")}` : rec.target;
    $("#wh-type").textContent = isMulti ? t("multi_mode") : this.typeLabel(rec.type);
    $("#wh-dot").style.background = isMulti ? ("linear-gradient(90deg,"+(rec.result.targets||[]).map((_,i)=>this.TARGET_COLORS[i%5]).join(",")+")") : typeMeta(rec.type).color;
    // rebuild graph
    this.graph.reset(); this.graph.resize();
    (rec.result.nodes||[]).forEach(n=>this.graph.addNode(Object.assign({},n)));
    (rec.result.edges||[]).forEach(e=>this.graph.addEdge(Object.assign({},e)));
    this._nodes = rec.result.nodes||[]; this._edges = rec.result.edges||[];
    setTimeout(()=>this.graph.fit(), 200);
    this.renderProgress();
    if (isMulti) this.renderMultiDetails(rec.result); else this.renderDetails(rec.result);
    this.renderReport(rec.result);
    $("#tab-details-count").textContent = (rec.result.nodes||[]).length;
    this.switchTab("graph");
    this.renderHistory();
  },

  renderLegend() {
    const items = [["username","Точка входа"],["account","Аккаунт"],["email","Email"],["phone","Телефон"],["domain","Домен"],["ip","IP"],["breach","Утечка"],["name","Имя"]];
    $("#graph-legend").innerHTML = items.map(([k,l])=>`<div class="lg"><i style="background:${NODE_STYLE[k].color}"></i>${l}</div>`).join("");
  },

  // ---------------- SETTINGS ----------------
  showSettings() { this.renderSettings(); this.showSettingsView(); },
  renderSettings() {
    const themes = [
      ["dark","Тёмная нейтральная","По умолчанию"],["light","Светлая нейтральная","Для дневной работы"],
      ["ocean","Глубокий океан","Тёмно-синяя"],["forest","Терминальная","Тёмно-зелёная"],
      ["violet","Аметист","Тёмно-фиолетовая"],["sepia","Сепия","Тёплая тёмная"],
      ["contrast","Высокий контраст","Accessibility"],["aurora","Aurora","Авторская"]
    ];
    const swatch = (th)=>{
      let bg,panel,acc;
      if (th==="custom") { const c=Object.assign({},this.CUSTOM_DEFAULTS,this.settings.customTheme||{}); bg=c.bg;panel=c.panel;acc=c.accent; }
      else { const tmp = el("div"); tmp.setAttribute("data-theme",th); document.body.appendChild(tmp);
        const g=(v)=>getComputedStyle(tmp).getPropertyValue(v).trim(); bg=g("--bg");panel=g("--panel");acc=g("--accent"); tmp.remove(); }
      return `<div class="theme-swatch" style="background:${bg}"><div class="s1" style="background:${panel}"></div><div class="s3" style="background:${acc}"></div></div>`;
    };
    const hasCustom = !!this.settings.customTheme;
    const v = $("#view-settings");
    v.innerHTML = `<div class="settings-inner">
      <h2>${t("settings_title")}</h2><p class="sub">${t("settings_sub")}</p>

      <div class="set-group"><h3>${t("appearance")}</h3>
        <div class="theme-grid">${themes.map(([id,nm,ds])=>`
          <div class="theme-card ${this.settings.theme===id?'active':''}" data-theme-id="${id}">
            ${swatch(id)}<div class="tc-name">${nm}</div><div class="tc-desc">${ds}</div></div>`).join("")}
          ${hasCustom?`<div class="theme-card ${this.settings.theme==="custom"?'active':''}" data-theme-id="custom">${swatch("custom")}<div class="tc-name">${t("my_theme")}</div><div class="tc-desc">${t("custom_theme")}</div></div>`:""}
        </div>
      </div>

      <div class="set-group"><h3>${t("custom_theme")}</h3>
        <p class="muted" style="margin-bottom:12px;font-size:var(--fs-sm)">${t("custom_theme_desc")}</p>
        <div class="custom-theme-grid" id="custom-pickers">
          ${this.CUSTOM_FIELDS.map(([key,label])=>{
            const val=(this.settings.customTheme&&this.settings.customTheme[key])||this.CUSTOM_DEFAULTS[key];
            return `<label class="ct-field"><span class="ct-swatch" style="background:${val}"><input type="color" data-ck="${key}" value="${val}"></span><span class="ct-label">${label}<small class="mono">${val}</small></span></label>`;
          }).join("")}
        </div>
        <div style="display:flex;gap:8px;margin-top:12px">
          <button class="hbtn primary" id="ct-save" style="padding:8px 16px;border-radius:var(--radius-sm)">${icon("check")} ${t("save_theme")}</button>
          <button class="hbtn" id="ct-reset" style="padding:8px 16px;border:1px solid var(--border);border-radius:var(--radius-sm)">${icon("refresh")} ${t("reset_theme")}</button>
        </div>
      </div>

      <div class="set-group"><h3>${t("language")} · ${t("density")}</h3>
        <div class="set-row"><div class="sr-info"><b>${t("language")}</b><p>Язык интерфейса</p></div>
          <select class="input" id="set-lang"><option value="ru" ${this.settings.lang==="ru"?"selected":""}>Русский</option><option value="en" ${this.settings.lang==="en"?"selected":""}>English</option></select></div>
        <div class="set-row"><div class="sr-info"><b>${t("density")}</b><p>Компактность интерфейса</p></div>
          <div class="seg" id="set-density"><button data-d="comfortable" class="${this.settings.density==="comfortable"?"active":""}">${t("density_comfortable")}</button><button data-d="compact" class="${this.settings.density==="compact"?"active":""}">${t("density_compact")}</button></div></div>
        <div class="set-row"><div class="sr-info"><b>${t("animations")}</b><p>${t("animations_desc")}</p></div>
          <div class="toggle ${this.settings.animations?"on":""}" id="set-anim"></div></div>
      </div>

      <div class="set-group"><h3>${t("data_mgmt")}</h3>
        <div class="set-row"><div class="sr-info"><b>${t("export_all")}</b><p>${t("export_all_desc")}</p></div>
          <button class="hbtn" id="set-export-all" style="padding:8px 14px;border:1px solid var(--border);border-radius:var(--radius-sm)">${icon("export")} JSON</button></div>
        <div class="set-row"><div class="sr-info"><b>${t("clear_history")}</b><p>${t("clear_history_desc")}</p></div>
          <button class="danger-btn" id="set-clear">${t("clear_history")}</button></div>
      </div>

      <div class="set-group"><h3>${t("sources")}</h3><p class="muted" style="margin-bottom:12px;font-size:var(--fs-sm)">${t("sources_desc")}</p>
        <div class="src-list">${DATA_SOURCES.map(s=>`<div class="src-item"><i></i>${s}</div>`).join("")}</div>
      </div>

      <div class="set-group"><h3>${t("about")}</h3>
        <div class="set-row"><div class="sr-info"><b>OSINT Autopilot</b><p>${t("version")} 1.0.0 · ${this.runtimeLabel()}</p></div>
          <button class="hbtn" id="set-about" style="padding:8px 14px;border:1px solid var(--border);border-radius:var(--radius-sm)">${icon("info")} ${t("about")}</button></div>
      </div>
    </div>`;

    $$("#view-settings .theme-card").forEach(c=> c.onclick=()=>{ this.applyTheme(c.dataset.themeId); this.persist(); this.renderSettings(); this.renderLegend(); });
    $("#set-lang").onchange = (e)=>{ this.settings.lang=e.target.value; setLang(e.target.value); this.persist(); this.translateStatic(); this.renderSettings(); this.renderExamples(); if(this.current&&this.current.result){this.renderReport(this.current.result);} };
    $$("#set-density button").forEach(b=> b.onclick=()=>{ this.applyDensity(b.dataset.d); this.persist(); this.renderSettings(); });
    $("#set-anim").onclick = ()=>{ this.applyAnimations(!this.settings.animations); this.persist(); this.renderSettings(); };
    $("#set-clear").onclick = ()=>{ if(confirm(t("confirm_clear"))){ Store.clearHistory().then(()=>{ this.renderHistory(); this.toast(t("cleared"),"ok"); }); } };
    $("#set-export-all").onclick = async ()=>{ const h=await Store.listHistory(); this.saveText("osint-history.json", JSON.stringify(h,null,2), "application/json"); };
    $("#set-about").onclick = ()=>this.showAbout();
    // custom theme live pickers
    $$("#custom-pickers input[type=color]").forEach(inp=>{
      const key = inp.dataset.ck;
      const onChange = ()=>{
        this.settings.customTheme = Object.assign({}, this.CUSTOM_DEFAULTS, this.settings.customTheme||{}, { [key]: inp.value });
        const sw = inp.closest(".ct-swatch"); if (sw) sw.style.background = inp.value;
        const lbl = inp.closest(".ct-field").querySelector(".ct-label small"); if (lbl) lbl.textContent = inp.value;
        // live preview: switch to custom while editing
        if (this.settings.theme !== "custom") { this.settings.theme = "custom"; document.documentElement.setAttribute("data-theme","custom"); }
        this.applyCustomVars();
        if (this.graph) this.graph.resize();
        this.renderLegend();
      };
      inp.oninput = onChange;
    });
    const ctSave = $("#ct-save");
    if (ctSave) ctSave.onclick = async ()=>{
      this.settings.customTheme = Object.assign({}, this.CUSTOM_DEFAULTS, this.settings.customTheme||{});
      this.applyTheme("custom"); await this.persist(); this.renderSettings(); this.renderLegend();
      this.toast(t("theme_saved"), "ok");
    };
    const ctReset = $("#ct-reset");
    if (ctReset) ctReset.onclick = async ()=>{
      this.settings.customTheme = Object.assign({}, this.CUSTOM_DEFAULTS);
      if (this.settings.theme === "custom") this.applyCustomVars();
      await this.persist(); this.renderSettings(); this.renderLegend();
      this.toast(t("theme_reset"), "ok");
    };
  },
  runtimeLabel(){ return (window.api?"Electron Desktop":"Web Preview"); },

  // ---------------- OVERLAYS ----------------
  isOverlayOpen(){ return !!$("#overlay-root").children.length; },
  closeOverlays(){ $("#overlay-root").innerHTML=""; },
  closeOverlaysIf(e){ if(e.target.classList.contains("overlay")) this.closeOverlays(); },

  showEthics() {
    const o = el("div","overlay");
    o.innerHTML = `<div class="modal-card">
      <div class="m-ico">${icon("shield")}</div>
      <h2>${t("eth_title")}</h2>
      <p>${t("eth_body")}</p>
      <ul><li>${t("eth_p1")}</li><li>${t("eth_p2")}</li><li>${t("eth_p3")}</li></ul>
      <div class="modal-actions"><button class="primary" id="eth-ok">${t("eth_accept")}</button></div>
    </div>`;
    $("#overlay-root").appendChild(o);
    $("#eth-ok").onclick = ()=>{ this.settings.ethicsAccepted=true; this.persist(); this.closeOverlays(); };
  },

  showAbout() {
    const o = el("div","overlay"); o.onclick=(e)=>this.closeOverlaysIf(e);
    o.innerHTML = `<div class="modal-card">
      <div class="m-ico">${icon("logo")}</div>
      <h2>OSINT Autopilot <span class="muted" style="font-weight:500;font-size:14px">v1.0.0</span></h2>
      <p>Профессиональный инструмент разведки по открытым источникам. Введите никнейм, email, телефон, имя или домен — приложение само построит цепочку проверок, граф связей и отчёт.</p>
      <p class="muted" style="font-size:var(--fs-sm)">Среда выполнения: <b>${this.runtimeLabel()}</b>. Все данные собираются исключительно из открытых источников. Используйте ответственно и в рамках закона.</p>
      <ul><li>${PLATFORMS.length}+ платформ · ${DATA_SOURCES.length}+ источников данных</li><li>8 тем оформления · RU / EN</li><li>Экспорт в PDF · HTML · JSON · CSV</li></ul>
      <div class="authors-card">
        <div class="authors-label">${icon("star")} Авторы</div>
        <div class="authors-names"><span class="author">AngelHack</span><span class="author-amp">&amp;</span><span class="author">AngelCode</span></div>
        <div class="authors-tag">Создано в 2026 · собрано из открытых источников, во имя безопасности</div>
      </div>
      <div class="modal-actions"><button class="primary" id="about-ok">OK</button></div>
    </div>`;
    $("#overlay-root").appendChild(o);
    $("#about-ok").onclick=()=>this.closeOverlays();
    $("#about-ok").textContent="OK";
  },

  openCmdK() {
    const cmds = [
      { g:"Действия", label:t("new_investigation"), key:"Ctrl N", icon:"plus", run:()=>this.goEmpty() },
      { g:"Действия", label:t("settings"), key:"Ctrl ,", icon:"settings", run:()=>this.showSettings() },
      { g:"Действия", label:t("about"), icon:"info", run:()=>this.showAbout() },
    ];
    if (this.current && this.current.result) {
      cmds.push({g:"Текущее", label:t("tab_graph"), key:"1", icon:"network", run:()=>this.switchTab("graph")});
      cmds.push({g:"Текущее", label:t("tab_details"), key:"2", icon:"database", run:()=>this.switchTab("details")});
      cmds.push({g:"Текущее", label:t("tab_report"), key:"3", icon:"pdf", run:()=>this.switchTab("report")});
      cmds.push({g:"Текущее", label:t("tab_editor"), key:"4", icon:"link", run:()=>this.switchTab("editor")});
      cmds.push({g:"Экспорт", label:t("export_pdf"), icon:"pdf", run:()=>this.doExport("pdf")});
      cmds.push({g:"Экспорт", label:t("export_html"), icon:"html", run:()=>this.doExport("html")});
      cmds.push({g:"Экспорт", label:t("export_json"), icon:"json", run:()=>this.doExport("json")});
      cmds.push({g:"Экспорт", label:t("export_csv"), icon:"json", run:()=>this.doExport("csv")});
      cmds.push({g:"Текущее", label:t("rerun"), icon:"refresh", run:()=>this.startInvestigation(this.current.detected,true)});
    }
    const themes = {dark:"Тёмная",light:"Светлая",ocean:"Океан",forest:"Терминал",violet:"Аметист",sepia:"Сепия",contrast:"Контраст",aurora:"Aurora"};
    Object.keys(themes).forEach(th=> cmds.push({g:"Темы", label:"Тема: "+themes[th], icon:"eye", run:()=>{this.applyTheme(th);this.persist();this.renderLegend();}}));

    const o = el("div","overlay"); o.onclick=(e)=>this.closeOverlaysIf(e);
    o.innerHTML = `<div class="cmdk"><div class="cmdk-input">${icon("search")}<input id="cmdk-in" placeholder="${t("cmd_placeholder")}"></div><div class="cmdk-list" id="cmdk-list"></div></div>`;
    $("#overlay-root").appendChild(o);
    const input = $("#cmdk-in"), list = $("#cmdk-list");
    let sel = 0, filtered = cmds;
    const render = ()=>{
      const q = input.value.toLowerCase();
      filtered = cmds.filter(c=>c.label.toLowerCase().includes(q));
      if(sel>=filtered.length) sel=0;
      let html="", lastG=null;
      filtered.forEach((c,i)=>{ if(c.g!==lastG){html+=`<div class="cmdk-group">${c.g}</div>`;lastG=c.g;}
        html+=`<div class="cmdk-item ${i===sel?'sel':''}" data-i="${i}"><div class="ci-ico">${icon(c.icon)}</div><div class="ci-label">${c.label}</div>${c.key?`<div class="ci-key">${c.key}</div>`:""}</div>`; });
      list.innerHTML = html || `<div class="cmdk-group">${t("no_results")}</div>`;
      $$(".cmdk-item",list).forEach(it=>{ it.onclick=()=>{ filtered[+it.dataset.i].run(); this.closeOverlays(); }; });
    };
    render(); input.focus();
    input.oninput = ()=>{ sel=0; render(); };
    input.onkeydown = (e)=>{
      if(e.key==="ArrowDown"){e.preventDefault();sel=Math.min(sel+1,filtered.length-1);render();}
      if(e.key==="ArrowUp"){e.preventDefault();sel=Math.max(sel-1,0);render();}
      if(e.key==="Enter"){e.preventDefault(); if(filtered[sel]){filtered[sel].run();this.closeOverlays();}}
      if(e.key==="Escape") this.closeOverlays();
    };
  },

  // ---------------- TOAST ----------------
  toast(msg, kind="info") {
    const ic = kind==="ok"?"check":kind==="err"?"alert":"info";
    const tt = el("div","toast "+kind, `${icon(ic)}<span>${msg}</span>`);
    $("#toasts").appendChild(tt);
    setTimeout(()=>{ tt.style.opacity="0"; tt.style.transform="translateX(20px)"; setTimeout(()=>tt.remove(),250); }, 2600);
  },
};

window.App = App; // expose for inline handlers & command palette
window.addEventListener("DOMContentLoaded", ()=>App.init());
