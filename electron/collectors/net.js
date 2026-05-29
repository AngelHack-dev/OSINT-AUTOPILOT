/* Lightweight network helpers using only Node built-ins (no npm deps). */
const https = require("https");
const dns = require("dns").promises;
const net = require("net");
const tls = require("tls");

function getJSON(url, opts = {}) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: Object.assign({ "User-Agent": "OSINT-Autopilot/1.0", "Accept": "application/json" }, opts.headers || {}),
      timeout: opts.timeout || 8000,
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return resolve(getJSON(res.headers.location, opts));
      }
      let data = "";
      res.on("data", (c) => data += c);
      res.on("end", () => {
        try { resolve({ status: res.statusCode, json: JSON.parse(data) }); }
        catch (_) { resolve({ status: res.statusCode, json: null, text: data }); }
      });
    });
    req.on("timeout", () => { req.destroy(); reject(new Error("timeout")); });
    req.on("error", reject);
  });
}

async function github(username) {
  const r = await getJSON(`https://api.github.com/users/${encodeURIComponent(username)}`);
  if (r.status === 200 && r.json) {
    const g = r.json;
    return { login: g.login, name: g.name, public_repos: g.public_repos, followers: g.followers,
      location: g.location, company: g.company, created_at: (g.created_at||"").slice(0,10), bio: g.bio };
  }
  return null;
}

async function emailValidate(email) {
  const domain = (email.split("@")[1] || "").toLowerCase();
  let mx = false;
  try { const recs = await dns.resolveMx(domain); mx = recs && recs.length > 0; } catch (_) {}
  const disposable = ["mailinator.com","tempmail.com","10minutemail.com","guerrillamail.com","throwaway.email"].includes(domain);
  return { domain, mx, disposable };
}

async function dnsRecords(domain) {
  const out = { A: [], AAAA: [], MX: [], NS: [], TXT: [], CNAME: [], SOA: [] };
  const safe = async (fn, key, map) => { try { const r = await fn(); out[key] = map ? r.map(map) : r; } catch (_) {} };
  await Promise.all([
    safe(() => dns.resolve4(domain), "A"),
    safe(() => dns.resolve6(domain), "AAAA"),
    safe(() => dns.resolveMx(domain), "MX", (m)=>`${m.priority} ${m.exchange}`),
    safe(() => dns.resolveNs(domain), "NS"),
    safe(() => dns.resolveTxt(domain), "TXT", (t)=>t.join("")),
    safe(() => dns.resolveCname(domain), "CNAME"),
    safe(async () => { const s = await dns.resolveSoa(domain); return [`${s.nsname} ${s.hostmaster} ${s.serial}`]; }, "SOA"),
  ]);
  return out;
}

async function whois(domain) {
  // RDAP via IANA bootstrap (works for most TLDs, JSON, no deps)
  try {
    const r = await getJSON(`https://rdap.org/domain/${encodeURIComponent(domain)}`);
    if (r.json) {
      const j = r.json;
      const ev = (a) => (j.events||[]).find(e=>e.eventAction===a);
      const reg = (j.entities||[]).find(e=>(e.roles||[]).includes("registrar"));
      const regName = reg && reg.vcardArray ? (reg.vcardArray[1].find(x=>x[0]==="fn")||[])[3] : undefined;
      return {
        registrar: regName || "—",
        created: (ev("registration")||{}).eventDate?.slice(0,10) || "—",
        expires: (ev("expiration")||{}).eventDate?.slice(0,10) || "—",
        country: (j.country) || "—",
        nameservers: (j.nameservers||[]).map(n=>n.ldhName),
        registrant: "—",
      };
    }
  } catch (_) {}
  return null;
}

async function sslCerts(domain) {
  // crt.sh CT log search (no deps)
  try {
    const r = await getJSON(`https://crt.sh/?q=${encodeURIComponent(domain)}&output=json`, { timeout: 12000 });
    if (Array.isArray(r.json)) {
      const seen = new Set(); const certs = [];
      for (const c of r.json.slice(0, 40)) {
        const key = c.issuer_name + c.not_before;
        if (seen.has(key)) continue; seen.add(key);
        certs.push({ issuer: (c.issuer_name||"").replace(/.*O=([^,]+).*/, "$1"),
          valid_from: (c.not_before||"").slice(0,10), valid_to: (c.not_after||"").slice(0,10), san: c.common_name });
        if (certs.length >= 8) break;
      }
      return certs;
    }
  } catch (_) {}
  return null;
}

async function subdomainsFromCRT(domain) {
  try {
    const r = await getJSON(`https://crt.sh/?q=%25.${encodeURIComponent(domain)}&output=json`, { timeout: 12000 });
    if (Array.isArray(r.json)) {
      const set = new Set();
      for (const c of r.json) (c.name_value||"").split("\n").forEach(n=>{ if(n.endsWith(domain) && !n.startsWith("*")) set.add(n.trim()); });
      return Array.from(set).slice(0, 40);
    }
  } catch (_) {}
  return null;
}

async function shodan(domainOrIp) {
  // Shodan InternetDB is free & key-less
  let ip = domainOrIp;
  if (!net.isIP(domainOrIp)) { try { const a = await dns.resolve4(domainOrIp); ip = a[0]; } catch (_) { return null; } }
  try {
    const r = await getJSON(`https://internetdb.shodan.io/${ip}`);
    if (r.json && r.json.ports) {
      const svcMap = {80:"HTTP",443:"HTTPS",22:"SSH",21:"FTP",25:"SMTP",53:"DNS",3306:"MySQL",8080:"HTTP-alt",6379:"Redis",27017:"MongoDB"};
      return { ports: r.json.ports.map(p=>({p, s: svcMap[p]||"unknown"})), tags: r.json.tags||[], cpes: r.json.cpes||[], ip };
    }
  } catch (_) {}
  return null;
}

async function geo(domainOrIp) {
  let ip = domainOrIp;
  if (!net.isIP(domainOrIp)) { try { const a = await dns.resolve4(domainOrIp); ip = a[0]; } catch (_) {} }
  try {
    const r = await getJSON(`http://ip-api.com/json/${ip}?fields=status,country,city,isp,org,as,query`.replace("http://","https://"));
    // ip-api free is http only; fallback to https variant ipwho.is
    if (!r.json || r.json.status !== "success") {
      const r2 = await getJSON(`https://ipwho.is/${ip}`);
      if (r2.json && r2.json.success) {
        return { country: r2.json.country, city: r2.json.city, org: r2.json.connection?.org || r2.json.connection?.isp,
          asn: "AS"+(r2.json.connection?.asn||""), range: ip };
      }
    } else {
      return { country: r.json.country, city: r.json.city, org: r.json.org||r.json.isp, asn: r.json.as, range: ip };
    }
  } catch (_) {}
  return null;
}

module.exports = { github, emailValidate, dnsRecords, whois, sslCerts, subdomainsFromCRT, shodan, geo };
