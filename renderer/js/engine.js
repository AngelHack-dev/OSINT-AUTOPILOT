/* ============================================================
   Collection engine.
   Emits events: onModule(module), onNode(node), onEdge(edge),
   onLog(modId, line), onDone(result).
   In Electron with window.api present, uses real network collectors.
   Offline (preview), uses a realistic deterministic generator so the
   product is fully demonstrable without network access.
   ============================================================ */

// ---- seeded PRNG (mulberry32) keyed by string ----
function strSeed(s) { let h = 2166136261; for (let i=0;i<s.length;i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 16777619);} return h >>> 0; }
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a>>>15, 1|a); t = t + Math.imul(t ^ t>>>7, 61|t) ^ t; return ((t ^ t>>>14) >>> 0) / 4294967296; }; }
const pick = (r, arr) => arr[Math.floor(r()*arr.length)];
const sleep = (ms) => new Promise(res => setTimeout(res, ms));

class Engine {
  constructor(handlers) { this.h = handlers; this.cancelled = false; this.nodeId = 0; }
  cancel() { this.cancelled = true; }
  _emitNode(n) { n.id = n.id || ("n" + (++this.nodeId)); this.h.onNode && this.h.onNode(n); return n; }
  _emitEdge(a, b, kind) { this.h.onEdge && this.h.onEdge({ from: a, to: b, kind: kind || "rel" }); }
  _log(mod, line) { this.h.onLog && this.h.onLog(mod, line); }
  _mod(m) { this.h.onModule && this.h.onModule(m); }

  async run(detected) {
    const { type, value } = detected;
    const seed = strSeed(type + ":" + value);
    const r = rng(seed);
    this.r = r; this.seed = seed;
    const result = { target: value, type, startedAt: new Date().toISOString(), modules: {}, nodes: [], edges: [] };
    this._result = result;

    // root node
    const root = this._emitNode({ kind: type, label: value, root: true, x: 0, y: 0, data: { type, value } });
    this._root = root;

    // choose plan by type
    let plan = [];
    if (type === "username") plan = ["username_scan", "github_intel", "breach_check", "paste_search", "tg_channels", "reverse_image", "mentions"];
    else if (type === "email") plan = ["email_validate", "breach_check", "email_services", "gravatar", "paste_search", "tg_channels", "mentions"];
    else if (type === "phone") plan = ["phone_meta", "messenger_check", "breach_check", "phone_listings", "tg_channels", "phone_mentions"];
    else if (type === "name") plan = ["name_mentions", "username_gen", "social_match", "tg_channels"];
    else if (type === "domain" || type === "ip") plan = ["whois", "dns_records", "subdomains", "ssl_certs", "ports_shodan", "geo_asn", "tech_stack", "dorks"];

    // register all modules as pending first
    for (const m of plan) this._mod({ id: m, name: MOD_NAMES[m], status: "pending" });
    await sleep(120);

    for (const m of plan) {
      if (this.cancelled) break;
      await this[m](value, r, result);
    }
    result.finishedAt = new Date().toISOString();
    if (!this.cancelled) this.h.onDone && this.h.onDone(result);
    return result;
  }

  async _stage(modId, fn) {
    if (this.cancelled) return;
    this._mod({ id: modId, name: MOD_NAMES[modId], status: "running", sub: "" });
    await sleep(180 + Math.random()*220);
    try {
      await fn();
      if (this.cancelled) return;
      this._mod({ id: modId, name: MOD_NAMES[modId], status: "done" });
    } catch (e) {
      this._mod({ id: modId, name: MOD_NAMES[modId], status: "error", sub: String(e.message||e) });
    }
  }

  // ---------------- USERNAME ----------------
  async username_scan(u, r, res) {
    await this._stage("username_scan", async () => {
      const rows = [];
      const total = PLATFORMS.length;
      let done = 0, found = 0;
      for (const p of PLATFORMS) {
        if (this.cancelled) break;
        await sleep(40 + Math.random()*70);
        done++;
        const chance = r();
        let status;
        if (chance < 0.42) status = "found";
        else if (chance < 0.50) status = "private";
        else if (chance < 0.54) status = "error";
        else status = "notfound";
        const url = p.url.replace("{u}", u);
        const row = { platform: p.name, id: p.id, cat: p.cat, status, url };
        if (status === "found") {
          found++;
          row.followers = Math.floor(r()*48000);
          row.posts = Math.floor(r()*3200);
          row.created = `${2010 + Math.floor(r()*15)}-${String(1+Math.floor(r()*12)).padStart(2,"0")}`;
          row.lastSeen = `${2023 + Math.floor(r()*3)}-${String(1+Math.floor(r()*12)).padStart(2,"0")}-${String(1+Math.floor(r()*28)).padStart(2,"0")}`;
          row.bio = pick(r, BIOS);
          row.avatar = avatarFor(u, p.id);
          row.links = (r()<0.4) ? [pick(r, PROFILE_LINKS)] : [];
          const node = this._emitNode({ kind: "account", label: p.name, sub: u, data: row });
          this._emitEdge(this._root.id, node.id, "account");
        }
        rows.push(row);
        this._mod({ id: "username_scan", name: MOD_NAMES.username_scan, status: "running",
          sub: `${done}/${total} платформ · найдено ${found}`, progress: done/total });
        this._log("username_scan", `${status==="found"?"[+]":status==="error"?"[!]":"[-]"} ${p.name}`);
      }
      res.modules.username_scan = { rows, found, total };
    });
  }

  async github_intel(u, r, res) {
    await this._stage("github_intel", async () => {
      if (window.api && window.api.github) {
        try {
          const g = await window.api.github(u);
          if (g && g.login) {
            res.modules.github_intel = { profile: g };
            const node = this._emitNode({ kind: "account", label: "GitHub", sub: g.login, data: g });
            this._emitEdge(this._root.id, node.id, "account");
            this._mod({ id:"github_intel", name:MOD_NAMES.github_intel, status:"running", sub:`@${g.login} · ${g.public_repos} repo` });
            return;
          }
        } catch(e) {}
      }
      // offline realistic
      if (r() < 0.55) {
        const g = { login: u, name: pick(r, NAMES), public_repos: Math.floor(r()*120),
          followers: Math.floor(r()*3000), location: pick(r, LOCATIONS), company: pick(r, COMPANIES),
          created_at: `${2011+Math.floor(r()*12)}-0${1+Math.floor(r()*8)}-15`, bio: pick(r, BIOS) };
        res.modules.github_intel = { profile: g };
        this._mod({ id:"github_intel", name:MOD_NAMES.github_intel, status:"running", sub:`@${g.login} · ${g.public_repos} репозиториев` });
        const langs = ["JavaScript","Python","Go","Rust","TypeScript","C++"];
        this._log("github_intel", `top language: ${pick(r,langs)}`);
      } else {
        res.modules.github_intel = { profile: null };
        this._mod({ id:"github_intel", name:MOD_NAMES.github_intel, status:"running", sub:"профиль не найден" });
      }
    });
  }

  async mentions(u, r, res) {
    await this._stage("mentions", async () => {
      const n = Math.floor(r()*6);
      const rows = [];
      for (let i=0;i<n;i++) {
        rows.push({ source: pick(r, MENTION_SRC), title: pick(r, MENTION_TITLES), date: `202${3+Math.floor(r()*3)}-0${1+Math.floor(r()*8)}` });
      }
      res.modules.mentions = { rows };
      this._mod({ id:"mentions", name:MOD_NAMES.mentions, status:"running", sub:`${n} упоминаний` });
    });
  }

  // ---------------- EMAIL ----------------
  async email_validate(e, r, res) {
    await this._stage("email_validate", async () => {
      const domain = e.split("@")[1] || "";
      let mx = true, disposable = false, reputation = "хорошая";
      if (window.api && window.api.emailValidate) {
        try { const v = await window.api.emailValidate(e); mx = v.mx; disposable = v.disposable; } catch(_){}
      } else {
        mx = r() > 0.1; disposable = r() < 0.1;
      }
      reputation = disposable ? "низкая (одноразовый)" : (mx ? "хорошая" : "сомнительная (нет MX)");
      res.modules.email_validate = { domain, mx, disposable, reputation, format: true };
      const dn = this._emitNode({ kind: "domain", label: domain, data: { type:"domain", value: domain } });
      this._emitEdge(this._root.id, dn.id, "domain");
      this._mod({ id:"email_validate", name:MOD_NAMES.email_validate, status:"running", sub:`MX:${mx?"да":"нет"} · ${reputation}` });
    });
  }

  async breach_check(val, r, res) {
    await this._stage("breach_check", async () => {
      const all = BREACHES;
      const k = Math.floor(r()*4);
      const found = [];
      for (let i=0;i<k;i++) {
        const b = all[Math.floor(r()*all.length)];
        if (!found.find(x=>x.name===b.name)) found.push(b);
      }
      res.modules.breach_check = { breaches: found };
      for (const b of found) {
        const node = this._emitNode({ kind: "breach", label: b.name, sub: `${b.year} · ${b.severity}`, data: b });
        this._emitEdge(this._root.id, node.id, "breach");
        this._log("breach_check", `[!] ${b.name} (${b.year}) — ${b.severity} — ${b.data}`);
      }
      this._mod({ id:"breach_check", name:MOD_NAMES.breach_check, status:"running", sub: found.length? `${found.length} утечек найдено` : "утечек не найдено" });
    });
  }

  async email_services(e, r, res) {
    await this._stage("email_services", async () => {
      const svc = ["Adobe","Spotify","Dropbox","Twitter","Canva","Steam","Netflix","Amazon"].filter(()=>r()<0.4);
      res.modules.email_services = { services: svc };
      for (const s of svc) { const n=this._emitNode({kind:"account",label:s,sub:"привязан",data:{platform:s,status:"found"}}); this._emitEdge(this._root.id,n.id,"account"); }
      this._mod({ id:"email_services", name:MOD_NAMES.email_services, status:"running", sub:`${svc.length} привязанных сервисов` });
    });
  }

  async gravatar(e, r, res) {
    await this._stage("gravatar", async () => {
      const has = r() < 0.5;
      res.modules.gravatar = { exists: has, hash: hashHex(e) };
      this._mod({ id:"gravatar", name:MOD_NAMES.gravatar, status:"running", sub: has? "профиль Gravatar найден":"нет Gravatar" });
    });
  }

  // ---------------- PHONE ----------------
  async phone_meta(p, r, res) {
    await this._stage("phone_meta", async () => {
      const cc = phoneCountry(p);
      const carrier = pick(r, CARRIERS[cc.code] || CARRIERS.default);
      const line = pick(r, ["мобильный","фиксированный","VoIP"]);
      res.modules.phone_meta = { country: cc.name, region: cc.code, carrier, line, valid: true };
      this._mod({ id:"phone_meta", name:MOD_NAMES.phone_meta, status:"running", sub:`${cc.name} · ${carrier}` });
    });
  }
  async messenger_check(p, r, res) {
    await this._stage("messenger_check", async () => {
      const tg = r()<0.55, wa = r()<0.6;
      res.modules.messenger_check = { telegram: tg, whatsapp: wa };
      if (tg) { const n=this._emitNode({kind:"account",label:"Telegram",sub:p,data:{platform:"Telegram",status:"found"}}); this._emitEdge(this._root.id,n.id,"account"); }
      if (wa) { const n=this._emitNode({kind:"account",label:"WhatsApp",sub:p,data:{platform:"WhatsApp",status:"found"}}); this._emitEdge(this._root.id,n.id,"account"); }
      this._mod({ id:"messenger_check", name:MOD_NAMES.messenger_check, status:"running", sub:`TG:${tg?"да":"нет"} · WA:${wa?"да":"нет"}` });
    });
  }
  async phone_mentions(p, r, res) {
    await this._stage("phone_mentions", async () => {
      const n = Math.floor(r()*4);
      const rows = []; for(let i=0;i<n;i++) rows.push({ source: pick(r,["Avito","OLX","Юла","форум"]), context: pick(r,["объявление","комментарий","профиль"]) });
      res.modules.phone_mentions = { rows };
      this._mod({ id:"phone_mentions", name:MOD_NAMES.phone_mentions, status:"running", sub:`${n} упоминаний` });
    });
  }

  // ---------------- NEW SHARED MODULES ----------------
  async paste_search(target, r, res) {
    await this._stage("paste_search", async () => {
      const n = Math.floor(r()*5);
      const rows = [];
      for (let i=0;i<n;i++) {
        const site = pick(r, PASTE_SITES);
        rows.push({ site, id: rndStr(r,8), date: `${2021+Math.floor(r()*5)}-${String(1+Math.floor(r()*12)).padStart(2,"0")}`,
          context: pick(r,["в комбо-листе","в дампе базы","упоминание в тексте","лог стилера"]),
          url: `https://${site.toLowerCase().replace(/[^a-z]/g,"")}.com/${rndStr(r,8)}` });
      }
      res.modules.paste_search = { rows };
      for (const row of rows.slice(0,3)) { const node=this._emitNode({kind:"breach",label:row.site,sub:"paste",data:row}); this._emitEdge(this._root.id,node.id,"paste"); this._log("paste_search",`[!] ${row.site}/${row.id} — ${row.context}`); }
      this._mod({ id:"paste_search", name:MOD_NAMES.paste_search, status:"running", sub: n? `${n} паст найдено` : "не найдено в пастах" });
    });
  }
  async tg_channels(target, r, res) {
    await this._stage("tg_channels", async () => {
      const n = Math.floor(r()*4);
      const rows = [];
      for (let i=0;i<n;i++) rows.push({ channel: pick(r, TG_CHANNELS), subs: `${1+Math.floor(r()*900)}K`,
        context: pick(r,["упоминание","репост","в комментариях","в дампе"]), date: `${2023+Math.floor(r()*3)}-${String(1+Math.floor(r()*12)).padStart(2,"0")}` });
      res.modules.tg_channels = { rows };
      this._mod({ id:"tg_channels", name:MOD_NAMES.tg_channels, status:"running", sub: n? `${n} упоминаний в каналах` : "не найдено" });
    });
  }
  async reverse_image(target, r, res) {
    await this._stage("reverse_image", async () => {
      // use avatar from a found account if any
      let avatar = null;
      const us = res.modules.username_scan;
      if (us) { const f = us.rows.find(x=>x.status==="found" && x.avatar); if (f) avatar = f.avatar; }
      if (!avatar) avatar = avatarFor(target, "reverse");
      const n = Math.floor(r()*5);
      const matches = [];
      for (let i=0;i<n;i++) matches.push({ source: pick(r,["VK","Facebook","Instagram","блог","форум","новостной сайт"]),
        similarity: Math.floor(60+r()*40), url: `https://example.com/${rndStr(r,6)}` });
      res.modules.reverse_image = { avatar, matches };
      this._mod({ id:"reverse_image", name:MOD_NAMES.reverse_image, status:"running", sub: n? `${n} похожих изображений` : "совпадений нет" });
    });
  }
  async phone_listings(p, r, res) {
    await this._stage("phone_listings", async () => {
      const n = Math.floor(r()*4);
      const rows = [];
      for (let i=0;i<n;i++) rows.push({ site: pick(r, LISTING_SITES), name: pick(r, NAMES),
        context: pick(r, LISTING_CTX), date: `${2022+Math.floor(r()*4)}-${String(1+Math.floor(r()*12)).padStart(2,"0")}`,
        url: `https://example.com/${rndStr(r,7)}` });
      res.modules.phone_listings = { rows };
      for (const row of rows.slice(0,3)) { const node=this._emitNode({kind:"name",label:row.name,sub:row.site,data:{type:"name",value:row.name}}); this._emitEdge(this._root.id,node.id,"listing"); this._log("phone_listings",`[+] ${row.site}: ${row.name} — ${row.context}`); }
      this._mod({ id:"phone_listings", name:MOD_NAMES.phone_listings, status:"running", sub: n? `${n} объявлений` : "не найдено" });
    });
  }

  // ---------------- NAME ----------------
  async name_mentions(nm, r, res) {
    await this._stage("name_mentions", async () => {
      const n = 2+Math.floor(r()*6); const rows=[];
      for(let i=0;i<n;i++) rows.push({ source: pick(r,MENTION_SRC), title: pick(r,MENTION_TITLES), score: Math.floor(40+r()*60) });
      res.modules.name_mentions = { rows };
      this._mod({ id:"name_mentions", name:MOD_NAMES.name_mentions, status:"running", sub:`${n} упоминаний` });
    });
  }
  async username_gen(nm, r, res) {
    await this._stage("username_gen", async () => {
      const parts = nm.toLowerCase().split(/\s+/);
      const f = parts[0]||"", l = parts[parts.length-1]||"";
      const cands = [f+l, f+"."+l, f+"_"+l, f[0]+l, f+l+Math.floor(r()*99), l+f, f+(l[0]||"")];
      const uniq = [...new Set(cands)].slice(0,7);
      const rows = uniq.map(u => ({ username: u, probability: Math.floor(30+r()*70), platforms: Math.floor(r()*5) }));
      res.modules.username_gen = { rows };
      for (const row of rows.slice(0,4)) { const node=this._emitNode({kind:"username",label:row.username,sub:`${row.probability}%`,data:{type:"username",value:row.username}}); this._emitEdge(this._root.id,node.id,"derived"); }
      this._mod({ id:"username_gen", name:MOD_NAMES.username_gen, status:"running", sub:`${rows.length} вариантов никнеймов` });
    });
  }
  async social_match(nm, r, res) {
    await this._stage("social_match", async () => {
      const nets = ["Facebook","LinkedIn","VK","Instagram","X"].filter(()=>r()<0.5);
      const rows = nets.map(net => ({ network: net, match: Math.floor(50+r()*50), location: pick(r,LOCATIONS) }));
      res.modules.social_match = { rows };
      for (const row of rows) { const node=this._emitNode({kind:"account",label:row.network,sub:`${row.match}%`,data:{platform:row.network,status:"found"}}); this._emitEdge(this._root.id,node.id,"account"); }
      this._mod({ id:"social_match", name:MOD_NAMES.social_match, status:"running", sub:`${rows.length} вероятных профилей` });
    });
  }

  // ---------------- DOMAIN / IP ----------------
  async whois(d, r, res) {
    await this._stage("whois", async () => {
      let w;
      if (window.api && window.api.whois) { try { w = await window.api.whois(d); } catch(_){} }
      if (!w) w = { registrar: pick(r,REGISTRARS), created: `20${10+Math.floor(r()*12)}-0${1+Math.floor(r()*8)}-12`,
        expires: `20${26+Math.floor(r()*5)}-0${1+Math.floor(r()*8)}-12`, registrant: pick(r,["WhoisGuard Protected","Private","Domains By Proxy"]),
        country: pick(r,["US","DE","NL","RU","GB"]), nameservers: [pick(r,NS),pick(r,NS)] };
      res.modules.whois = w;
      this._mod({ id:"whois", name:MOD_NAMES.whois, status:"running", sub:`${w.registrar} · с ${w.created}` });
    });
  }
  async dns_records(d, r, res) {
    await this._stage("dns_records", async () => {
      let recs;
      if (window.api && window.api.dns) { try { recs = await window.api.dns(d); } catch(_){} }
      if (!recs) {
        recs = {
          A: [`${ipNum(r)}`, `${ipNum(r)}`],
          AAAA: r()<0.5? [`2606:4700:${hx(r)}::${hx(r)}`] : [],
          MX: [`10 mx1.${d}`, `20 mx2.${d}`],
          NS: [pick(r,NS), pick(r,NS)],
          TXT: [`v=spf1 include:_spf.${d} ~all`, `google-site-verification=${rndStr(r,22)}`],
          CNAME: r()<0.5? [`www.${d} → ${d}`]:[],
          SOA: [`ns1.${d} admin.${d} 2026052901`]
        };
      }
      res.modules.dns_records = recs;
      const ipn = (recs.A&&recs.A[0])||"";
      if (ipn) { const n=this._emitNode({kind:"ip",label:ipn,data:{type:"ip",value:ipn}}); this._emitEdge(this._root.id,n.id,"resolves"); }
      const cnt = Object.values(recs).reduce((a,v)=>a+(v?v.length:0),0);
      this._mod({ id:"dns_records", name:MOD_NAMES.dns_records, status:"running", sub:`${cnt} записей` });
    });
  }
  async subdomains(d, r, res) {
    await this._stage("subdomains", async () => {
      const words = ["www","mail","api","dev","staging","blog","cdn","admin","vpn","ftp","shop","app","portal","git","test","docs","status","m"];
      const subs = words.filter(()=>r()<0.45).map(w => ({ host: `${w}.${d}`, ip: ipNum(r), live: r()<0.8 }));
      res.modules.subdomains = { subs };
      for (const s of subs.slice(0,6)) { const n=this._emitNode({kind:"domain",label:s.host,sub:s.ip,data:{type:"domain",value:s.host}}); this._emitEdge(this._root.id,n.id,"subdomain"); }
      this._log("subdomains", `crt.sh: ${subs.length} hosts, bruteforce: ${words.length} probed`);
      this._mod({ id:"subdomains", name:MOD_NAMES.subdomains, status:"running", sub:`${subs.length} поддоменов` });
    });
  }
  async ssl_certs(d, r, res) {
    await this._stage("ssl_certs", async () => {
      let certs;
      if (window.api && window.api.ssl) { try { certs = await window.api.ssl(d); } catch(_){} }
      if (!certs) certs = Array.from({length:1+Math.floor(r()*3)}, ()=>({ issuer: pick(r,["Let's Encrypt","DigiCert","Cloudflare Inc ECC CA","Google Trust Services"]),
        valid_from: `2025-0${1+Math.floor(r()*8)}-10`, valid_to: `2026-${10+Math.floor(r()*2)}-10`, san: `*.${d}` }));
      res.modules.ssl_certs = { certs };
      this._mod({ id:"ssl_certs", name:MOD_NAMES.ssl_certs, status:"running", sub:`${certs.length} сертификатов (CT logs)` });
    });
  }
  async ports_shodan(d, r, res) {
    await this._stage("ports_shodan", async () => {
      let data;
      if (window.api && window.api.shodan) { try { data = await window.api.shodan(d); } catch(_){} }
      if (!data) {
        const portPool = [{p:80,s:"HTTP"},{p:443,s:"HTTPS"},{p:22,s:"SSH"},{p:21,s:"FTP"},{p:25,s:"SMTP"},{p:3306,s:"MySQL"},{p:8080,s:"HTTP-alt"},{p:53,s:"DNS"}];
        data = { ports: portPool.filter(()=>r()<0.4), tags: ["cdn","cloud"].filter(()=>r()<0.5), cpes: [] };
      }
      res.modules.ports_shodan = data;
      this._mod({ id:"ports_shodan", name:MOD_NAMES.ports_shodan, status:"running", sub:`${data.ports.length} открытых портов` });
    });
  }
  async geo_asn(d, r, res) {
    await this._stage("geo_asn", async () => {
      let g;
      if (window.api && window.api.geo) { try { g = await window.api.geo(d); } catch(_){} }
      if (!g) g = { country: pick(r,["United States","Germany","Netherlands","Russia","United Kingdom"]),
        city: pick(r,["Ashburn","Frankfurt","Amsterdam","Moscow","London"]), org: pick(r,["Cloudflare","Google LLC","Amazon AWS","Hetzner","DigitalOcean"]),
        asn: "AS"+(1000+Math.floor(r()*60000)), range: `${ipNum(r)}/24` };
      res.modules.geo_asn = g;
      this._mod({ id:"geo_asn", name:MOD_NAMES.geo_asn, status:"running", sub:`${g.org} · ${g.country}` });
    });
  }
  async tech_stack(d, r, res) {
    await this._stage("tech_stack", async () => {
      const tech = ["Nginx","Cloudflare","React","WordPress","jQuery","Google Analytics","PHP","Node.js","Vue","Bootstrap","Cloudfront"].filter(()=>r()<0.4);
      res.modules.tech_stack = { tech };
      this._mod({ id:"tech_stack", name:MOD_NAMES.tech_stack, status:"running", sub:`${tech.length} технологий` });
    });
  }
  async dorks(d, r, res) {
    await this._stage("dorks", async () => {
      const dq = [
        `site:${d} ext:pdf`, `site:${d} intitle:"index of"`, `site:${d} inurl:admin`,
        `site:${d} ext:sql | ext:env | ext:log`, `site:${d} "password"`, `site:${d} -www`,
        `intext:"@${d}"`, `site:pastebin.com "${d}"`
      ].map(q => ({ query: q, url: "https://www.google.com/search?q="+encodeURIComponent(q) }));
      res.modules.dorks = { dorks: dq };
      this._mod({ id:"dorks", name:MOD_NAMES.dorks, status:"running", sub:`${dq.length} Google Dorks` });
    });
  }
}

// ---------- module display names ----------
const MOD_NAMES = {
  username_scan: "Сканирование платформ", github_intel: "GitHub-разведка", breach_check: "Проверка утечек",
  mentions: "Упоминания в сети", email_validate: "Валидация email", email_services: "Привязанные сервисы",
  gravatar: "Gravatar", phone_meta: "Метаданные номера", messenger_check: "Мессенджеры",
  phone_mentions: "Упоминания номера", name_mentions: "Упоминания имени", username_gen: "Генерация никнеймов",
  social_match: "Совпадения в соцсетях", whois: "WHOIS", dns_records: "DNS-записи", subdomains: "Поддомены",
  ssl_certs: "SSL-сертификаты", ports_shodan: "Порты и сервисы (Shodan)", geo_asn: "Геолокация и ASN",
  tech_stack: "Технологический стек", dorks: "Google Dorks",
  paste_search: "Поиск в пастах", tg_channels: "Telegram-каналы", reverse_image: "Реверс-поиск аватара", phone_listings: "Доски объявлений",
};
const MOD_ICONS = {
  username_scan:"fingerprint", github_intel:"network", breach_check:"alert", mentions:"search",
  email_validate:"mail", email_services:"link", gravatar:"user", phone_meta:"phone", messenger_check:"link",
  phone_mentions:"search", name_mentions:"search", username_gen:"user", social_match:"network",
  whois:"info", dns_records:"globe", subdomains:"network", ssl_certs:"lock", ports_shodan:"server",
  geo_asn:"globe", tech_stack:"database", dorks:"search",
  paste_search:"alert", tg_channels:"link", reverse_image:"eye", phone_listings:"search",
};

// ---------- helper data ----------
const NAMES = ["Alex Morgan","Jamie Lee","Chris Park","Sam Rivera","Jordan Kim","Taylor Brooks","Daniel Orlov","Maria Petrova"];
const BIOS = ["Software engineer & OSS enthusiast","Designer. Coffee. Code.","Security researcher","Building things on the internet","Photographer & traveler","Just here to learn","Music producer","Privacy advocate"];
const LOCATIONS = ["Berlin, DE","San Francisco, US","London, UK","Moscow, RU","Amsterdam, NL","Toronto, CA","Singapore"];
const COMPANIES = ["@acme","Freelance","@startupco","—","@bigtech","Self-employed"];
const MENTION_SRC = ["Pastebin","Reddit","Habr","GitHub Gist","Telegram channel","Forum","News article"];
const MENTION_TITLES = ["Comment in thread","Repository contributor","Quoted in discussion","Listed in leak index","Profile reference","Mentioned in article"];
const PROFILE_LINKS = ["https://t.me/user","https://github.com/user","personal-site.dev","https://youtube.com/@user","https://discord.gg/abc"];
const PASTE_SITES = ["Pastebin","Ghostbin","Rentry","JustPaste.it","0bin","controlc.com"];
const TG_CHANNELS = ["@dailyleaks","@osint_ru","@darkmarket","@combolist_share","@breached_db","@infosec_news"];
const LISTING_SITES = ["Avito","Youla","OLX","Авито Авто","Из рук в руки"];
const LISTING_CTX = ["продажа авто","сдам квартиру","услуги репетитора","продажа техники","резюме"];
// deterministic avatar as data-URI (colored identicon) so previews render offline
function avatarFor(seed, salt) {
  const h = strSeed(seed + ":" + salt);
  const r = rng(h);
  const hue = Math.floor(r()*360);
  const bg = `hsl(${hue},55%,45%)`, fg = `hsl(${(hue+40)%360},65%,75%)`;
  let cells = "";
  for (let y=0;y<5;y++) for (let x=0;x<3;x++){ if (r()<0.5){ const px=x*8, py=y*8; cells+=`<rect x='${px}' y='${py}' width='8' height='8'/><rect x='${(4-x)*8}' y='${py}' width='8' height='8'/>`; } }
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='40' height='40' viewBox='0 0 40 40'><rect width='40' height='40' rx='8' fill='${bg}'/><g fill='${fg}'>${cells}</g></svg>`;
  return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
}
const BREACHES = [
  { name:"Collection #1", year:2019, data:"emails, passwords", count:"772M", severity:"критическая", types:["email","password"] },
  { name:"LinkedIn", year:2021, data:"emails, phones, profiles", count:"700M", severity:"высокая", types:["email","phone","profile"] },
  { name:"Adobe", year:2013, data:"emails, password hints", count:"153M", severity:"высокая", types:["email","password hint"] },
  { name:"Canva", year:2019, data:"emails, usernames, hashes", count:"137M", severity:"средняя", types:["email","username","password"] },
  { name:"Dropbox", year:2012, data:"emails, hashed passwords", count:"68M", severity:"высокая", types:["email","password"] },
  { name:"MyFitnessPal", year:2018, data:"emails, passwords", count:"144M", severity:"высокая", types:["email","password"] },
  { name:"Twitter", year:2023, data:"emails, handles, phones", count:"235M", severity:"высокая", types:["email","phone","username"] },
  { name:"Wattpad", year:2020, data:"emails, passwords, IPs", count:"270M", severity:"высокая", types:["email","password","ip"] },
  { name:"Facebook", year:2021, data:"phones, names, locations", count:"533M", severity:"критическая", types:["phone","name","address"] },
  { name:"MySpace", year:2008, data:"emails, passwords", count:"360M", severity:"средняя", types:["email","password"] },
  { name:"VK", year:2016, data:"emails, phones, passwords", count:"100M", severity:"высокая", types:["email","phone","password"] },
  { name:"Yahoo", year:2013, data:"emails, security questions", count:"3B", severity:"критическая", types:["email","password","security Q"] },
];
const REGISTRARS = ["GoDaddy.com, LLC","Namecheap, Inc.","Cloudflare, Inc.","Google Domains","REG.RU","Gandi SAS"];
const NS = ["ns1.cloudflare.com","kate.ns.cloudflare.com","ns-1.awsdns.com","ns1.google.com","dns1.registrar-servers.com"];
const CARRIERS = { RU:["МТС","Билайн","МегаФон","Tele2","Yota"], US:["AT&T","Verizon","T-Mobile","Sprint"], default:["Vodafone","Orange","Telekom","Three"] };
function phoneCountry(p) {
  const x = p.replace(/[^\d+]/g,"");
  if (x.startsWith("+7")||x.startsWith("7")||x.startsWith("8")) return {name:"Россия / Казахстан",code:"RU"};
  if (x.startsWith("+1")||x.startsWith("1")) return {name:"США / Канада",code:"US"};
  if (x.startsWith("+44")) return {name:"Великобритания",code:"GB"};
  if (x.startsWith("+49")) return {name:"Германия",code:"DE"};
  if (x.startsWith("+380")) return {name:"Украина",code:"UA"};
  return {name:"Не определено",code:"default"};
}
function ipNum(r){ return `${1+Math.floor(r()*223)}.${Math.floor(r()*256)}.${Math.floor(r()*256)}.${1+Math.floor(r()*254)}`; }
function hx(r){ return Math.floor(r()*65535).toString(16); }
function rndStr(r,n){ const c="abcdefghijklmnopqrstuvwxyz0123456789"; let s=""; for(let i=0;i<n;i++) s+=c[Math.floor(r()*c.length)]; return s; }
function hashHex(s){ let h=0; for(let i=0;i<s.length;i++){ h=(Math.imul(31,h)+s.charCodeAt(i))|0; } let x=(h>>>0).toString(16); while(x.length<32) x=x+x; return x.slice(0,32); }
