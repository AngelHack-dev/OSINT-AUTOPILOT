/* ============================================================
   Graph Editor — interactive investigation whiteboard.
   Shares the node/edge model produced by the engine, and adds
   user nodes, labelled edges and free sticky notes.
   Persisted into result.editor = { manualNodes, manualEdges, notes, positions }.
   ============================================================ */

const EDITOR_NODE_TYPES = [
  { kind: "account",  label: "Аккаунт" },
  { kind: "email",    label: "Email" },
  { kind: "phone",    label: "Телефон" },
  { kind: "note",     label: "Заметка" },
  { kind: "suspect",  label: "Подозрение" },
  { kind: "relation", label: "Связь" },
];
const EDITOR_STYLE = {
  note:     { color: "var(--warn)", r: 20, icon: "flag" },
  suspect:  { color: "var(--err)", r: 22, icon: "alert" },
  relation: { color: "var(--info)", r: 18, icon: "link" },
};
function edStyle(kind){ return NODE_STYLE[kind] || EDITOR_STYLE[kind] || NODE_STYLE.account; }

class GraphEditor {
  constructor(canvas, host) {
    this.canvas = canvas; this.ctx = canvas.getContext("2d");
    this.host = host;
    this.nodes = []; this.edges = []; this.notes = []; this.byId = {};
    this.scale = 1; this.ox = 0; this.oy = 0;
    this.mode = "select";
    this.dragging = null; this.draggingNote = null; this.panning = false;
    this.connectFrom = null; this.mouse = { x:0, y:0 };
    this.selected = null; this._uid = 0; this._running = false;
    this._loop = this._loop.bind(this);
    this._bind();
  }
  start(){ if(!this._running){ this._running=true; this.resize(); requestAnimationFrame(this._loop); } }
  stop(){ this._running=false; }
  _newId(){ return "u"+(Date.now().toString(36))+(++this._uid); }

  load(nodes, edges, editorData) {
    this.nodes=[]; this.edges=[]; this.notes=[]; this.byId={};
    const g = this.host.graph;
    (nodes||[]).forEach(n=>{
      const live = g && g.byId[n.id];
      const node = Object.assign({}, n, { x: live?live.x:(Math.random()*400-200), y: live?live.y:(Math.random()*400-200), manual:false });
      this.nodes.push(node); this.byId[node.id]=node;
    });
    (edges||[]).forEach(e=> this.edges.push(Object.assign({}, e, { manual:false })));
    editorData = editorData || {};
    (editorData.positions||[]).forEach(pos=>{ const n=this.byId[pos.id]; if(n){ n.x=pos.x; n.y=pos.y; } });
    (editorData.manualNodes||[]).forEach(mn=>{ const node=Object.assign({}, mn, { manual:true }); this.nodes.push(node); this.byId[node.id]=node; });
    (editorData.manualEdges||[]).forEach(me=> this.edges.push(Object.assign({}, me, { manual:true })));
    (editorData.notes||[]).forEach(nt=> this.notes.push(Object.assign({}, nt)));
  }

  serialize() {
    return {
      manualNodes: this.nodes.filter(n=>n.manual).map(n=>({ id:n.id, kind:n.kind, label:n.label, sub:n.sub, note:n.note, x:n.x, y:n.y, manual:true })),
      manualEdges: this.edges.filter(e=>e.manual).map(e=>({ from:e.from, to:e.to, label:e.label, manual:true })),
      notes: this.notes.map(nt=>({ id:nt.id, text:nt.text, x:nt.x, y:nt.y })),
      positions: this.nodes.filter(n=>!n.manual).map(n=>({ id:n.id, x:n.x, y:n.y }))
    };
  }
  _save(){ if (this.host.onEditorChange) this.host.onEditorChange(this.serialize()); }

  setMode(m){ this.mode = (this.mode===m)?"select":m; this.connectFrom=null; this._modeChanged(); }
  _modeChanged(){ if (this.host.onEditorMode) this.host.onEditorMode(this.mode); this.canvas.style.cursor = this.mode==="select"?"grab":"crosshair"; }

  addNode(kind, label, sub, note) {
    const id = this._newId();
    const c = this._center();
    const node = { id, kind, label: label||"Новый узел", sub: sub||"", note: note||"", x: c.x+(Math.random()*40-20), y: c.y+(Math.random()*40-20), manual:true, born: performance.now(), scaleIn:0 };
    this.nodes.push(node); this.byId[id]=node; this._save(); return node;
  }
  addNote(text) {
    const id = this._newId(); const c = this._center();
    const note = { id, text: text||"Заметка…", x: c.x, y: c.y };
    this.notes.push(note); this._save(); return note;
  }
  updateNode(id, patch) { const n=this.byId[id]; if(n){ Object.assign(n, patch); this._save(); } }
  deleteNode(id) {
    this.nodes = this.nodes.filter(n=>n.id!==id);
    this.edges = this.edges.filter(e=>e.from!==id && e.to!==id);
    delete this.byId[id];
    if (this.selected && this.selected.id===id) this.selected=null;
    this._save();
  }
  deleteEdge(e) { this.edges = this.edges.filter(x=>x!==e); this._save(); }
  deleteNote(id) { this.notes = this.notes.filter(n=>n.id!==id); if(this.host.onEditorSelect)this.host.onEditorSelect(null); this._save(); }
  updateNote(id, text) { const nt=this.notes.find(n=>n.id===id); if(nt){ nt.text=text; this._save(); } }
  connect(fromId, toId, label) {
    if (fromId===toId) return;
    if (this.edges.find(e=>e.from===fromId && e.to===toId)) return;
    this.edges.push({ from:fromId, to:toId, label:label||"", manual:true, born:performance.now() });
    this._save();
  }
  _center(){ return { x: (this.canvas.getBoundingClientRect().width/2 - this.ox)/this.scale, y: (this.canvas.getBoundingClientRect().height/2 - this.oy)/this.scale }; }

  resize(){
    const dpr=window.devicePixelRatio||1;
    const rect=this.canvas.getBoundingClientRect();
    this.canvas.width=rect.width*dpr; this.canvas.height=rect.height*dpr;
    this.ctx.setTransform(dpr,0,0,dpr,0,0); this.W=rect.width; this.H=rect.height;
    if(this.ox===0&&this.oy===0){ this.ox=this.W/2; this.oy=this.H/2; }
  }
  _toWorld(ev){ const r=this.canvas.getBoundingClientRect(); return { x:(ev.clientX-r.left-this.ox)/this.scale, y:(ev.clientY-r.top-this.oy)/this.scale }; }
  _hit(p){ for(let i=this.nodes.length-1;i>=0;i--){ const n=this.nodes[i]; const st=edStyle(n.kind); const r=st.r*(n.root?1.25:1); if((p.x-n.x)**2+(p.y-n.y)**2<=(r+5)**2) return n; } return null; }
  _hitNote(p){ for(let i=this.notes.length-1;i>=0;i--){ const nt=this.notes[i]; if(p.x>=nt.x && p.x<=nt.x+150 && p.y>=nt.y && p.y<=nt.y+70) return nt; } return null; }
  _hitEdge(p){
    for(const e of this.edges){ const a=this.byId[e.from], b=this.byId[e.to]; if(!a||!b) continue;
      const d=this._distToSeg(p, a, b); if(d<8/this.scale) return e; }
    return null;
  }
  _distToSeg(p,a,b){ const dx=b.x-a.x, dy=b.y-a.y; const l2=dx*dx+dy*dy||1; let t=((p.x-a.x)*dx+(p.y-a.y)*dy)/l2; t=Math.max(0,Math.min(1,t)); const px=a.x+t*dx, py=a.y+t*dy; return Math.hypot(p.x-px,p.y-py); }

  _bind(){
    const c=this.canvas;
    c.addEventListener("mousedown",(ev)=>{
      const p=this._toWorld(ev);
      if(this.mode==="delete"){
        const n=this._hit(p); if(n){ this.deleteNode(n.id); return; }
        const nt=this._hitNote(p); if(nt){ this.deleteNote(nt.id); return; }
        const e=this._hitEdge(p); if(e){ this.deleteEdge(e); return; }
        return;
      }
      if(this.mode==="connect"){
        const n=this._hit(p);
        if(n){ if(!this.connectFrom){ this.connectFrom=n; } else { this.host.promptConnect(this.connectFrom, n); this.connectFrom=null; } }
        return;
      }
      const nt=this._hitNote(p);
      if(nt){ this.draggingNote=nt; this._noteOff={x:p.x-nt.x,y:p.y-nt.y}; this.selected=null; return; }
      const n=this._hit(p);
      if(n){ this.dragging=n; this.selected=n; if(this.host.onEditorSelect) this.host.onEditorSelect(n); }
      else { this.panning=true; this._last={x:ev.clientX,y:ev.clientY}; this.selected=null; if(this.host.onEditorSelect) this.host.onEditorSelect(null); }
    });
    window.addEventListener("mousemove",(ev)=>{
      if(!this._running) return;
      this.mouse=this._toWorld(ev);
      if(this.dragging){ this.dragging.x=this.mouse.x; this.dragging.y=this.mouse.y; }
      else if(this.draggingNote){ this.draggingNote.x=this.mouse.x-this._noteOff.x; this.draggingNote.y=this.mouse.y-this._noteOff.y; }
      else if(this.panning){ this.ox+=ev.clientX-this._last.x; this.oy+=ev.clientY-this._last.y; this._last={x:ev.clientX,y:ev.clientY}; }
    });
    window.addEventListener("mouseup",()=>{
      if(this.dragging||this.draggingNote) this._save();
      this.dragging=null; this.draggingNote=null; this.panning=false;
    });
    c.addEventListener("dblclick",(ev)=>{
      const p=this._toWorld(ev);
      const nt=this._hitNote(p); if(nt){ this.host.editEditorNote(nt); return; }
      const n=this._hit(p); if(n){ this.host.editEditorNode(n); }
    });
    c.addEventListener("wheel",(ev)=>{
      ev.preventDefault();
      const f=ev.deltaY<0?1.12:0.89; const mx=ev.offsetX,my=ev.offsetY;
      const wx=(mx-this.ox)/this.scale, wy=(my-this.oy)/this.scale;
      this.scale=Math.max(0.25,Math.min(3.5,this.scale*f));
      this.ox=mx-wx*this.scale; this.oy=my-wy*this.scale;
    },{passive:false});
  }

  _loop(){
    if(!this._running) return;
    if(!this.W) this.resize();
    const ctx=this.ctx; ctx.clearRect(0,0,this.W,this.H);
    ctx.save(); ctx.translate(this.ox,this.oy); ctx.scale(this.scale,this.scale);
    const now=performance.now();
    const fontFam=cssVar("--font")||"sans-serif";
    // edges
    const edgeC=resolveColor("var(--border)"), textC=resolveColor("var(--text)"), textC2=resolveColor("var(--text-2)");
    for(const e of this.edges){
      const a=this.byId[e.from], b=this.byId[e.to]; if(!a||!b) continue;
      ctx.strokeStyle = e.manual?resolveColor("var(--accent)"):edgeC;
      ctx.globalAlpha = e.manual?0.85:0.5; ctx.lineWidth=(e.manual?1.8:1.4)/this.scale*1.4;
      if(e.manual) ctx.setLineDash([]); else ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.stroke();
      // arrow head
      const ang=Math.atan2(b.y-a.y,b.x-a.x); const st=edStyle(b.kind); const br=st.r;
      const hx=b.x-Math.cos(ang)*br, hy=b.y-Math.sin(ang)*br; const ah=8/this.scale*1.2;
      ctx.beginPath(); ctx.moveTo(hx,hy); ctx.lineTo(hx-Math.cos(ang-0.4)*ah, hy-Math.sin(ang-0.4)*ah); ctx.lineTo(hx-Math.cos(ang+0.4)*ah, hy-Math.sin(ang+0.4)*ah); ctx.closePath();
      ctx.fillStyle=ctx.strokeStyle; ctx.globalAlpha=e.manual?0.9:0.5; ctx.fill();
      ctx.globalAlpha=1;
      if(e.label){ const mx=(a.x+b.x)/2, my=(a.y+b.y)/2; ctx.font=`600 10px ${fontFam}`; ctx.textAlign="center"; ctx.textBaseline="middle";
        const w=ctx.measureText(e.label).width+10; ctx.fillStyle=resolveColor("var(--panel)"); ctx.fillRect(mx-w/2,my-9,w,16);
        ctx.strokeStyle=edgeC; ctx.lineWidth=1/this.scale; ctx.strokeRect(mx-w/2,my-9,w,16);
        ctx.fillStyle=textC; ctx.fillText(e.label,mx,my); }
    }
    ctx.setLineDash([]);
    // connect preview
    if(this.mode==="connect" && this.connectFrom){
      ctx.strokeStyle=resolveColor("var(--accent)"); ctx.globalAlpha=0.6; ctx.lineWidth=1.6/this.scale; ctx.setLineDash([5,4]);
      ctx.beginPath(); ctx.moveTo(this.connectFrom.x,this.connectFrom.y); ctx.lineTo(this.mouse.x,this.mouse.y); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha=1;
    }
    // notes
    for(const nt of this.notes){
      ctx.globalAlpha=1;
      ctx.fillStyle=resolveColor("var(--warn)"); ctx.globalAlpha=0.14; ctx.fillRect(nt.x,nt.y,150,70);
      ctx.globalAlpha=1; ctx.strokeStyle=resolveColor("var(--warn)"); ctx.lineWidth=1.2/this.scale; ctx.strokeRect(nt.x,nt.y,150,70);
      ctx.fillStyle=textC; ctx.font=`500 11px ${fontFam}`; ctx.textAlign="left"; ctx.textBaseline="top";
      this._wrapText(ctx, nt.text||"", nt.x+8, nt.y+8, 134, 14);
    }
    // nodes
    for(const n of this.nodes){
      const st=edStyle(n.kind); const col=resolveColor(st.color);
      if(n.scaleIn==null) n.scaleIn=1; n.scaleIn += (1-n.scaleIn)*0.2;
      const r=st.r*(n.root?1.2:1)*(0.4+0.6*n.scaleIn);
      if(this.selected===n){ ctx.shadowColor=col; ctx.shadowBlur=20; }
      ctx.beginPath(); ctx.arc(n.x,n.y,r,0,Math.PI*2); ctx.fillStyle=col; ctx.globalAlpha=0.16; ctx.fill();
      ctx.globalAlpha=1; ctx.shadowBlur=0;
      ctx.lineWidth=(n.manual?2.5:2); if(n.manual) ctx.setLineDash([4,3]); ctx.strokeStyle=col; ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(n.x,n.y,r*0.38,0,Math.PI*2); ctx.fillStyle=col; ctx.fill();
      ctx.fillStyle=textC; ctx.font=`600 ${n.root?12:11}px ${fontFam}`; ctx.textAlign="center"; ctx.textBaseline="top";
      const lbl=(""+n.label).length>20?(""+n.label).slice(0,18)+"…":n.label;
      ctx.fillText(lbl,n.x,n.y+r+4);
      if(n.sub){ ctx.fillStyle=textC2; ctx.font=`400 9px ${fontFam}`; ctx.fillText((""+n.sub).slice(0,22),n.x,n.y+r+17); }
    }
    ctx.restore();
    requestAnimationFrame(this._loop);
  }
  _wrapText(ctx,text,x,y,maxW,lh){
    const words=(""+text).split(/\s+/); let line=""; let yy=y; let lines=0;
    for(const w of words){ const test=line?line+" "+w:w; if(ctx.measureText(test).width>maxW && line){ ctx.fillText(line,x,yy); line=w; yy+=lh; if(++lines>=4){ ctx.fillText("…",x,yy); return; } } else line=test; }
    if(line) ctx.fillText(line,x,yy);
  }
}
