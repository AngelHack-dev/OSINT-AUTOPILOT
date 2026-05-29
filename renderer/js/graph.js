/* Canvas force-directed graph with live node insertion, zoom, pan, click. */
const NODE_STYLE = {
  username: { color: "var(--accent)", r: 26, icon: "user" },
  account:  { color: "var(--ok)", r: 18, icon: "link" },
  email:    { color: "var(--info)", r: 22, icon: "mail" },
  phone:    { color: "var(--ok)", r: 22, icon: "phone" },
  domain:   { color: "var(--priv)", r: 22, icon: "globe" },
  ip:       { color: "var(--warn)", r: 20, icon: "server" },
  breach:   { color: "var(--err)", r: 18, icon: "alert" },
  name:     { color: "var(--accent-2)", r: 26, icon: "name" },
};
function cssVar(name) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || "#888";
}
function resolveColor(c) { return c.startsWith("var(") ? cssVar(c.slice(4,-1)) : c; }

class Graph {
  constructor(canvas, onNodeClick) {
    this.canvas = canvas; this.ctx = canvas.getContext("2d");
    this.nodes = []; this.edges = []; this.byId = {};
    this.scale = 1; this.ox = 0; this.oy = 0;
    this.onNodeClick = onNodeClick;
    this.dragging = null; this.panning = false; this.selected = null; this.hover = null;
    this._bind(); this._loop = this._loop.bind(this); this._running = true;
    requestAnimationFrame(this._loop);
  }
  destroy(){ this._running = false; }
  reset() { this.nodes=[]; this.edges=[]; this.byId={}; this.selected=null; this.scale=1; this.ox=0; this.oy=0; }
  resize() {
    const dpr = window.devicePixelRatio || 1;
    const rect = this.canvas.getBoundingClientRect();
    this.canvas.width = rect.width*dpr; this.canvas.height = rect.height*dpr;
    this.ctx.setTransform(dpr,0,0,dpr,0,0); this.W = rect.width; this.H = rect.height;
    if (this.ox===0 && this.oy===0){ this.ox = this.W/2; this.oy = this.H/2; }
  }
  addNode(n) {
    if (this.byId[n.id]) return;
    const root = this.nodes.length===0;
    const ang = Math.random()*Math.PI*2, dist = root?0:120+Math.random()*80;
    n.x = (root?0:Math.cos(ang)*dist); n.y = (root?0:Math.sin(ang)*dist);
    n.vx = 0; n.vy = 0; n.born = performance.now(); n.scaleIn = 0;
    this.nodes.push(n); this.byId[n.id] = n;
  }
  addEdge(e) {
    if (this.byId[e.from] && this.byId[e.to]) { e.born = performance.now(); this.edges.push(e); }
  }
  _bind() {
    const c = this.canvas;
    c.addEventListener("mousedown", (ev)=>{
      const p = this._toWorld(ev);
      const n = this._hit(p);
      if (n) { this.dragging = n; n.fixed=true; }
      else { this.panning = true; this._last = {x:ev.clientX,y:ev.clientY}; }
    });
    window.addEventListener("mousemove", (ev)=>{
      if (this.dragging) { const p=this._toWorld(ev); this.dragging.x=p.x; this.dragging.y=p.y; this.dragging.vx=0; this.dragging.vy=0; }
      else if (this.panning) { this.ox += ev.clientX-this._last.x; this.oy += ev.clientY-this._last.y; this._last={x:ev.clientX,y:ev.clientY}; }
      else { const p=this._toWorld(ev); this.hover=this._hit(p); c.style.cursor=this.hover?"pointer":"grab"; }
    });
    window.addEventListener("mouseup", (ev)=>{
      if (this.dragging){ this.dragging.fixed=false; this.dragging=null; }
      this.panning=false;
    });
    c.addEventListener("click", (ev)=>{
      const p=this._toWorld(ev); const n=this._hit(p);
      if (n){ this.selected=n; this.onNodeClick && this.onNodeClick(n); }
    });
    c.addEventListener("wheel", (ev)=>{
      ev.preventDefault();
      const factor = ev.deltaY<0?1.12:0.89;
      const mx=ev.offsetX, my=ev.offsetY;
      const wx=(mx-this.ox)/this.scale, wy=(my-this.oy)/this.scale;
      this.scale=Math.max(0.2,Math.min(4,this.scale*factor));
      this.ox=mx-wx*this.scale; this.oy=my-wy*this.scale;
    }, {passive:false});
  }
  _toWorld(ev){ const r=this.canvas.getBoundingClientRect(); return {x:(ev.clientX-r.left-this.ox)/this.scale, y:(ev.clientY-r.top-this.oy)/this.scale}; }
  _hit(p){ for(let i=this.nodes.length-1;i>=0;i--){ const n=this.nodes[i]; const st=NODE_STYLE[n.kind]||NODE_STYLE.account; const r=st.r*(n.root?1.2:1); if((p.x-n.x)**2+(p.y-n.y)**2 <= (r+4)**2) return n; } return null; }
  zoom(f){ const cx=this.W/2, cy=this.H/2; const wx=(cx-this.ox)/this.scale, wy=(cy-this.oy)/this.scale; this.scale=Math.max(0.2,Math.min(4,this.scale*f)); this.ox=cx-wx*this.scale; this.oy=cy-wy*this.scale; }
  fit(){
    if(!this.nodes.length) return;
    let minx=1e9,miny=1e9,maxx=-1e9,maxy=-1e9;
    for(const n of this.nodes){ minx=Math.min(minx,n.x); miny=Math.min(miny,n.y); maxx=Math.max(maxx,n.x); maxy=Math.max(maxy,n.y); }
    const w=maxx-minx||1, h=maxy-miny||1, pad=80;
    this.scale=Math.max(0.3,Math.min(2.2,Math.min((this.W-pad*2)/w,(this.H-pad*2)/h)));
    this.ox=this.W/2-((minx+maxx)/2)*this.scale; this.oy=this.H/2-((miny+maxy)/2)*this.scale;
  }
  _physics(){
    const nodes=this.nodes;
    for(let i=0;i<nodes.length;i++){
      const a=nodes[i]; if(a===this.dragging) continue;
      for(let j=i+1;j<nodes.length;j++){
        const b=nodes[j]; let dx=a.x-b.x, dy=a.y-b.y; let d2=dx*dx+dy*dy||0.01; let d=Math.sqrt(d2);
        const rep=2600/d2; const fx=dx/d*rep, fy=dy/d*rep;
        if(!a.fixed){a.vx+=fx;a.vy+=fy;} if(!b.fixed){b.vx-=fx;b.vy-=fy;}
      }
    }
    for(const e of this.edges){
      const a=this.byId[e.from], b=this.byId[e.to]; if(!a||!b) continue;
      let dx=b.x-a.x, dy=b.y-a.y; let d=Math.sqrt(dx*dx+dy*dy)||0.01;
      const target=a.root||b.root?130:95; const k=(d-target)*0.015;
      const fx=dx/d*k, fy=dy/d*k;
      if(!a.fixed){a.vx+=fx;a.vy+=fy;} if(!b.fixed){b.vx-=fx;b.vy-=fy;}
    }
    for(const n of nodes){
      if(n.fixed||n===this.dragging) continue;
      if(n.root){ n.vx+=(0-n.x)*0.02; n.vy+=(0-n.y)*0.02; }
      n.vx*=0.86; n.vy*=0.86; n.x+=n.vx; n.y+=n.vy;
    }
  }
  _loop(){
    if(!this._running) return;
    if(!this.W) this.resize();
    this._physics();
    const ctx=this.ctx; ctx.clearRect(0,0,this.W,this.H);
    ctx.save(); ctx.translate(this.ox,this.oy); ctx.scale(this.scale,this.scale);
    const now=performance.now();
    // edges
    const edgeC=resolveColor("var(--border)");
    for(const e of this.edges){
      const a=this.byId[e.from], b=this.byId[e.to]; if(!a||!b) continue;
      const age=Math.min(1,(now-e.born)/350);
      ctx.globalAlpha=0.5*age; ctx.strokeStyle=edgeC; ctx.lineWidth=1.4/this.scale*1.4;
      ctx.beginPath(); ctx.moveTo(a.x,a.y);
      const mx=(a.x+b.x)/2 + (a.y-b.y)*0.06, my=(a.y+b.y)/2 + (b.x-a.x)*0.06;
      ctx.quadraticCurveTo(mx,my,b.x,b.y); ctx.stroke();
    }
    ctx.globalAlpha=1;
    // nodes
    const textC=resolveColor("var(--text)"), textC2=resolveColor("var(--text-2)");
    for(const n of this.nodes){
      const st=NODE_STYLE[n.kind]||NODE_STYLE.account;
      // per-target color in multi mode; shared nodes get a distinct accent
      let col;
      if(n.shared){ col=resolveColor("var(--accent)"); }
      else if(n.originColor){ col=n.originColor; }
      else { col=resolveColor(st.color); }
      n.scaleIn += (1-n.scaleIn)*0.18;
      const grow = Math.min(1,(now-n.born)/300);
      const r=st.r*(n.root?1.25:1)*(n.shared?1.18:1)*(0.3+0.7*n.scaleIn);
      // glow for selected/hover/shared
      if(this.selected===n){ ctx.shadowColor=col; ctx.shadowBlur=22; }
      else if(n.shared){ ctx.shadowColor=col; ctx.shadowBlur=16; }
      else if(this.hover===n){ ctx.shadowColor=col; ctx.shadowBlur=12; }
      ctx.beginPath(); ctx.arc(n.x,n.y,r,0,Math.PI*2);
      ctx.fillStyle=col; ctx.globalAlpha=n.shared?0.24:0.16; ctx.fill();
      ctx.globalAlpha=1; ctx.shadowBlur=0;
      ctx.lineWidth=n.shared?3.5:(n.root?3:2); ctx.strokeStyle=col; ctx.stroke();
      // shared nodes: double ring to signal intersection
      if(n.shared){ ctx.beginPath(); ctx.arc(n.x,n.y,r+4,0,Math.PI*2); ctx.lineWidth=1.5; ctx.setLineDash([3,3]); ctx.strokeStyle=col; ctx.stroke(); ctx.setLineDash([]); }
      // inner dot
      ctx.beginPath(); ctx.arc(n.x,n.y,r*0.38,0,Math.PI*2); ctx.fillStyle=col; ctx.fill();
      // label
      ctx.globalAlpha=grow;
      ctx.fillStyle=textC; ctx.font=`600 ${n.root?13:11}px ${cssVar("--font")||"sans-serif"}`;
      ctx.textAlign="center"; ctx.textBaseline="top";
      const lbl=n.label.length>22?n.label.slice(0,20)+"…":n.label;
      ctx.fillText(lbl, n.x, n.y+r+4);
      if(n.sub){ ctx.fillStyle=textC2; ctx.font=`400 9.5px ${cssVar("--font")||"sans-serif"}`; ctx.fillText((""+n.sub).slice(0,24), n.x, n.y+r+18); }
      ctx.globalAlpha=1;
    }
    ctx.restore();
    requestAnimationFrame(this._loop);
  }
}
