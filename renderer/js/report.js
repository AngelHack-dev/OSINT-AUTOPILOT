/* Report builders: HTML (self-contained), JSON, CSV, and printable HTML for PDF. */

function esc(s){ return String(s==null?"":s).replace(/[&<>"]/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c])); }
function fmtDate(iso){ try{ return new Date(iso).toLocaleString(); }catch(_){ return iso; } }

function buildSummary(res){
  if(res.type==="multi" && res.results){
    let accounts=0,breaches=0,subdomains=0,ports=0;
    res.results.forEach(r=>{ const s=buildSummary({modules:r.modules,nodes:[]}); accounts+=s.accounts;breaches+=s.breaches;subdomains+=s.subdomains;ports+=s.ports; });
    return { accounts, breaches, subdomains, ports, nodes: (res.nodes||[]).length, intersections: (res.intersections||[]).length };
  }
  const m=res.modules||{}; let accounts=0, breaches=0;
  if(m.username_scan) accounts+=m.username_scan.found;
  if(m.email_services) accounts+=m.email_services.services.length;
  if(m.messenger_check) accounts+=(m.messenger_check.telegram?1:0)+(m.messenger_check.whatsapp?1:0);
  if(m.social_match) accounts+=m.social_match.rows.length;
  if(m.breach_check) breaches=m.breach_check.breaches.length;
  let subdomains = m.subdomains? m.subdomains.subs.length : 0;
  let ports = m.ports_shodan? m.ports_shodan.ports.length : 0;
  return { accounts, breaches, subdomains, ports, nodes: (res.nodes||[]).length };
}

function exportJSON(res){ return JSON.stringify(res, null, 2); }

function exportCSV(res){
  const lines=["target,module,field,value"];
  const tgt0=res.target||"";
  const add=(mod,field,val,tgt)=>lines.push(['"'+String(tgt!=null?tgt:tgt0).replace(/"/g,'""')+'"',mod,field,'"'+String(val).replace(/"/g,'""')+'"'].join(","));
  if(res.type==="multi" && res.results){
    res.results.forEach(r=>{
      const sub=exportCSV({target:r.value, modules:r.modules});
      sub.split("\n").slice(1).forEach(line=>{ if(line) lines.push(line); });
    });
    (res.intersections||[]).forEach(x=>add("intersection",x.kind,x.label,"общий"));
    return lines.join("\n");
  }
  const m=res.modules||{};
  if(m.username_scan) for(const r of m.username_scan.rows.filter(x=>x.status==="found")) add("username_scan",r.platform,r.url);
  if(m.breach_check) for(const b of m.breach_check.breaches) add("breach",b.name,b.year+" "+b.data);
  if(m.dns_records) for(const k of Object.keys(m.dns_records)) (m.dns_records[k]||[]).forEach(v=>add("dns_"+k,k,v));
  if(m.subdomains) for(const s of m.subdomains.subs) add("subdomain",s.host,s.ip);
  if(m.ports_shodan) for(const p of m.ports_shodan.ports) add("port",p.p,p.s);
  if(m.whois){ const w=m.whois; ["registrar","created","expires","country"].forEach(k=>w[k]&&add("whois",k,w[k])); }
  if(m.geo_asn){ const g=m.geo_asn; ["org","country","city","asn"].forEach(k=>g[k]&&add("geo",k,g[k])); }
  return lines.join("\n");
}

function moduleSectionsHTML(res){
  const sec0=(title,inner)=>`<section class="rsec"><h2>${esc(title)}</h2>${inner}</section>`;
  if(res.type==="multi" && res.results){
    let hh="";
    const inter = res.intersections||[];
    const tgts = res.targets||[];
    hh += sec0(`Пересечения целей — ${inter.length}`, inter.length
      ? `<table><thead><tr><th>Узел</th><th>Тип</th><th>Общий для</th></tr></thead><tbody>${inter.map(x=>`<tr><td><b>${esc(x.label)}</b>${x.sub?` (${esc(x.sub)})`:""}</td><td>${esc(x.kind)}</td><td>${(x.origins||[]).map(o=>esc(tgts[o]?tgts[o].value:o)).join(", ")}</td></tr>`).join("")}</tbody></table>`
      : "<p>Общих узлов между целями не обнаружено.</p>");
    res.results.forEach(r=>{
      hh += sec0(`Цель: ${esc(r.value)} (${esc(r.type)})`, "");
      hh += moduleSectionsHTML({ type:r.type, modules:r.modules, nodes:[] });
    });
    return hh;
  }
  const m=res.modules||{}; let h="";
  const sec=(title,inner)=>`<section class="rsec"><h2>${esc(title)}</h2>${inner}</section>`;
  const tbl=(head,rows)=>`<table><thead><tr>${head.map(x=>`<th>${esc(x)}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  const pill=(s)=>{const map={found:["pill-ok","найден"],notfound:["pill-no","нет"],private:["pill-priv","приватный"],error:["pill-err","ошибка"]};const[c,l]=map[s]||["pill-no",s];return `<span class="pill ${c}">${l}</span>`;};

  if(m.username_scan){
    const f=m.username_scan.rows.filter(r=>r.status==="found");
    h+=sec(`Сканирование платформ — найдено ${f.length} из ${m.username_scan.total}`,
      tbl(["Платформа","Категория","Статус","Подписчики","Регистрация","Ссылка"],
        m.username_scan.rows.filter(r=>r.status!=="notfound").map(r=>[esc(r.platform),esc(r.cat),pill(r.status),r.followers??"—",r.created??"—",`<a href="${esc(r.url)}">${esc(r.url)}</a>`])));
  }
  if(m.github_intel&&m.github_intel.profile){const g=m.github_intel.profile;
    h+=sec("GitHub-разведка", tbl(["Поле","Значение"],[["Логин",esc(g.login)],["Имя",esc(g.name||"—")],["Репозитории",g.public_repos],["Подписчики",g.followers],["Локация",esc(g.location||"—")],["Компания",esc(g.company||"—")],["Создан",esc(g.created_at||"—")],["Bio",esc(g.bio||"—")]]));}
  if(m.email_validate){const e=m.email_validate;
    h+=sec("Валидация email", tbl(["Поле","Значение"],[["Домен",esc(e.domain)],["MX-записи",e.mx?"да":"нет"],["Одноразовый",e.disposable?"да":"нет"],["Репутация",esc(e.reputation)]]));}
  if(m.email_services&&m.email_services.services.length) h+=sec("Привязанные сервисы",`<p>${m.email_services.services.map(esc).join(", ")}</p>`);
  if(m.gravatar) h+=sec("Gravatar",`<p>${m.gravatar.exists?"Профиль найден":"Не найден"} · hash: <code>${esc(m.gravatar.hash)}</code></p>`);
  if(m.breach_check){
    h+=sec(`Утечки данных — ${m.breach_check.breaches.length}`,
      m.breach_check.breaches.length? tbl(["Утечка","Год","Опасность","Данные","Записей"],m.breach_check.breaches.map(b=>[esc(b.name),b.year,esc(b.severity||"—"),esc(b.data),esc(b.count)])) : "<p>Утечек не обнаружено.</p>");
  }
  if(m.phone_meta){const p=m.phone_meta;
    h+=sec("Метаданные номера", tbl(["Поле","Значение"],[["Страна",esc(p.country)],["Оператор",esc(p.carrier)],["Тип линии",esc(p.line)],["Валидный",p.valid?"да":"нет"]]));}
  if(m.messenger_check){const c=m.messenger_check; h+=sec("Мессенджеры",`<p>Telegram: ${c.telegram?"найден":"нет"} · WhatsApp: ${c.whatsapp?"найден":"нет"}</p>`);}
  if(m.name_mentions) h+=sec("Упоминания имени", tbl(["Источник","Заголовок","Релевантность"],m.name_mentions.rows.map(r=>[esc(r.source),esc(r.title),r.score+"%"])));
  if(m.username_gen) h+=sec("Сгенерированные никнеймы", tbl(["Никнейм","Вероятность","Платформ"],m.username_gen.rows.map(r=>[`<code>${esc(r.username)}</code>`,r.probability+"%",r.platforms])));
  if(m.social_match) h+=sec("Совпадения в соцсетях", tbl(["Сеть","Совпадение","Локация"],m.social_match.rows.map(r=>[esc(r.network),r.match+"%",esc(r.location)])));
  if(m.whois){const w=m.whois; h+=sec("WHOIS", tbl(["Поле","Значение"],[["Регистратор",esc(w.registrar)],["Создан",esc(w.created)],["Истекает",esc(w.expires)],["Регистрант",esc(w.registrant||"—")],["Страна",esc(w.country||"—")],["NS",(w.nameservers||[]).map(esc).join(", ")]]));}
  if(m.dns_records){const d=m.dns_records; const rows=Object.keys(d).filter(k=>d[k]&&d[k].length).map(k=>[`<b>${k}</b>`,d[k].map(esc).join("<br>")]); h+=sec("DNS-записи", tbl(["Тип","Значения"],rows));}
  if(m.subdomains) h+=sec(`Поддомены — ${m.subdomains.subs.length}`, tbl(["Хост","IP","Статус"],m.subdomains.subs.map(s=>[`<code>${esc(s.host)}</code>`,esc(s.ip),s.live?"активен":"неактивен"])));
  if(m.ssl_certs) h+=sec("SSL-сертификаты", tbl(["Издатель","Действует с","По","SAN"],m.ssl_certs.certs.map(c=>[esc(c.issuer),esc(c.valid_from),esc(c.valid_to),esc(c.san)])));
  if(m.ports_shodan){const s=m.ports_shodan; h+=sec(`Открытые порты — ${s.ports.length}`, s.ports.length? tbl(["Порт","Сервис"],s.ports.map(p=>[p.p,esc(p.s)])):"<p>Открытых портов не обнаружено.</p>");}
  if(m.geo_asn){const g=m.geo_asn; h+=sec("Геолокация и ASN", tbl(["Поле","Значение"],[["Организация",esc(g.org)],["Страна",esc(g.country)],["Город",esc(g.city)],["ASN",esc(g.asn)],["Диапазон",esc(g.range||"—")]]));}
  if(m.tech_stack) h+=sec("Технологический стек",`<p>${m.tech_stack.tech.map(t=>`<span class="tag">${esc(t)}</span>`).join(" ")}</p>`);
  if(m.dorks) h+=sec("Google Dorks", tbl(["Запрос","Ссылка"],m.dorks.dorks.map(d=>[`<code>${esc(d.query)}</code>`,`<a href="${esc(d.url)}">поиск</a>`])));
  if(m.paste_search&&m.paste_search.rows.length) h+=sec(`Поиск в пастах — ${m.paste_search.rows.length}`, tbl(["Сайт","ID","Дата","Контекст"],m.paste_search.rows.map(r=>[esc(r.site),`<code>${esc(r.id)}</code>`,esc(r.date),esc(r.context)])));
  if(m.tg_channels&&m.tg_channels.rows.length) h+=sec(`Telegram-каналы — ${m.tg_channels.rows.length}`, tbl(["Канал","Подписчики","Контекст","Дата"],m.tg_channels.rows.map(r=>[`<code>${esc(r.channel)}</code>`,esc(r.subs),esc(r.context),esc(r.date)])));
  if(m.phone_listings&&m.phone_listings.rows.length) h+=sec(`Доски объявлений — ${m.phone_listings.rows.length}`, tbl(["Сайт","Имя","Контекст","Дата"],m.phone_listings.rows.map(r=>[esc(r.site),esc(r.name),esc(r.context),esc(r.date)])));
  if(m.reverse_image&&m.reverse_image.matches&&m.reverse_image.matches.length) h+=sec(`Реверс-поиск аватара — ${m.reverse_image.matches.length}`, tbl(["Источник","Схожесть"],m.reverse_image.matches.map(r=>[esc(r.source),r.similarity+"%"])));
  if(m.mentions&&m.mentions.rows.length) h+=sec("Упоминания в сети", tbl(["Источник","Заголовок","Дата"],m.mentions.rows.map(r=>[esc(r.source),esc(r.title),esc(r.date)])));
  return h;
}

function reportCSS(){
  return `:root{--a:#2f6bff;--bg:#fff;--tx:#1a1d23;--mut:#5b6370;--bd:#e2e6ec;--soft:#f5f7fa}
  *{box-sizing:border-box}body{margin:0;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:var(--tx);background:var(--soft);line-height:1.5}
  .cover{background:linear-gradient(135deg,#1a2233,#2f6bff);color:#fff;padding:64px 56px;}
  .cover .badge{display:inline-flex;align-items:center;gap:8px;font-size:12px;letter-spacing:1px;text-transform:uppercase;opacity:.85;border:1px solid rgba(255,255,255,.3);padding:5px 12px;border-radius:20px}
  .cover h1{font-size:40px;margin:20px 0 6px;font-weight:800;letter-spacing:-.5px}
  .cover .target{font-size:22px;font-family:ui-monospace,Consolas,monospace;background:rgba(255,255,255,.12);display:inline-block;padding:6px 16px;border-radius:8px;margin-top:8px}
  .cover .meta{margin-top:28px;display:flex;gap:40px;flex-wrap:wrap}
  .cover .meta div{font-size:13px}.cover .meta b{display:block;font-size:20px;font-weight:700;margin-top:2px}
  .wrap{max-width:900px;margin:0 auto;padding:32px 24px 80px}
  .toc{background:#fff;border:1px solid var(--bd);border-radius:12px;padding:20px 24px;margin-bottom:24px}
  .toc h3{margin:0 0 10px;font-size:13px;text-transform:uppercase;letter-spacing:.5px;color:var(--mut)}
  .toc ol{margin:0;padding-left:20px;columns:2;font-size:14px}.toc a{color:var(--a);text-decoration:none}
  .kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:24px}
  .kpi{background:#fff;border:1px solid var(--bd);border-radius:12px;padding:16px}.kpi b{display:block;font-size:28px;font-weight:800}.kpi span{font-size:12px;color:var(--mut)}
  .rsec{background:#fff;border:1px solid var(--bd);border-radius:12px;padding:20px 24px;margin-bottom:18px;page-break-inside:avoid}
  .rsec h2{font-size:17px;margin:0 0 14px;padding-bottom:10px;border-bottom:2px solid var(--soft)}
  table{width:100%;border-collapse:collapse;font-size:13px}th{text-align:left;padding:8px 10px;background:var(--soft);color:var(--mut);font-size:11px;text-transform:uppercase;letter-spacing:.4px;border-bottom:1px solid var(--bd)}
  td{padding:8px 10px;border-bottom:1px solid var(--soft);vertical-align:top;word-break:break-word}a{color:var(--a)}
  code{background:var(--soft);padding:1px 6px;border-radius:5px;font-size:12px}
  .pill{font-size:11px;font-weight:700;padding:2px 9px;border-radius:11px}.pill-ok{background:#e3f8ee;color:#1f9d5e}.pill-no{background:#eef1f5;color:#8b929e}.pill-priv{background:#f3e9fb;color:#8b4fc7}.pill-err{background:#fde8e8;color:#d64545}
  .tag{display:inline-block;background:var(--soft);border:1px solid var(--bd);padding:3px 10px;border-radius:6px;font-size:12px;margin:2px}
  .graphimg{width:100%;border:1px solid var(--bd);border-radius:12px;margin-bottom:8px}
  .foot{text-align:center;color:var(--mut);font-size:12px;margin-top:30px;border-top:1px solid var(--bd);padding-top:18px}
  .disc{background:#fff8ec;border:1px solid #f0dfb8;border-radius:10px;padding:14px 18px;font-size:12.5px;color:#7a5b18;margin-bottom:22px}
  @media print{body{background:#fff}.rsec,.kpi,.toc{break-inside:avoid}}`;
}

function buildReportHTML(res, graphImg, opts){
  opts=opts||{}; const s=buildSummary(res);
  const sectionIds=[];
  const sectionsRaw=moduleSectionsHTML(res);
  // inject ids into h2 for toc
  let idx=0;
  const sections=sectionsRaw.replace(/<h2>(.*?)<\/h2>/g,(m,title)=>{const id="s"+(++idx);sectionIds.push({id,title});return `<h2 id="${id}">${title}</h2>`;});
  const toc=`<div class="toc"><h3>Оглавление</h3><ol>${sectionIds.map(s=>`<li><a href="#${s.id}">${s.title}</a></li>`).join("")}</ol></div>`;
  const tmeta=typeof typeMeta==="function"?null:null;
  const liveScript = opts.interactive ? `<script>${INTERACTIVE_REPORT_JS}<\/script>` : "";
  const dataBlob = opts.interactive ? `<script id="osint-data" type="application/json">${esc(JSON.stringify(res))}<\/script>` : "";
  const filters = opts.interactive ? `<div class="rsec" id="filterbar" style="position:sticky;top:0;z-index:5"><input id="rfilter" placeholder="Поиск по отчёту…" style="width:100%;padding:10px 12px;border:1px solid var(--bd);border-radius:8px;font-size:14px;outline:none"></div>` : "";
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>OSINT отчёт — ${esc(res.target)}</title><style>${reportCSS()}</style></head><body>
<div class="cover">
  <span class="badge">🛡 OSINT AUTOPILOT · ОТЧЁТ О РАЗВЕДКЕ</span>
  <h1>Отчёт по открытым источникам</h1>
  <div class="target">${esc(res.target)}</div>
  <div class="meta">
    <div>Тип цели<b>${esc(res.type)}</b></div>
    <div>Дата сбора<b>${esc(fmtDate(res.startedAt))}</b></div>
    <div>Узлов в графе<b>${s.nodes}</b></div>
    <div>Аккаунтов<b>${s.accounts}</b></div>
  </div>
</div>
<div class="wrap">
  <div class="disc">⚠ Данные собраны исключительно из открытых источников ${esc(fmtDate(res.startedAt))}. Отчёт предназначен для образовательных целей, личной безопасности и авторизованного пентеста.</div>
  ${filters}
  <div class="kpis">
    <div class="kpi"><b>${s.accounts}</b><span>Найдено аккаунтов</span></div>
    <div class="kpi"><b>${s.breaches}</b><span>Утечек данных</span></div>
    <div class="kpi"><b>${s.subdomains}</b><span>Поддоменов</span></div>
    <div class="kpi"><b>${s.ports}</b><span>Открытых портов</span></div>
  </div>
  ${graphImg?`<div class="rsec"><h2 id="graph">Граф связей</h2><img class="graphimg" src="${graphImg}" alt="граф связей"></div>`:""}
  ${toc}
  ${sections}
  <div class="foot">Сгенерировано OSINT Autopilot v1.0.0 · ${esc(fmtDate(new Date().toISOString()))}<br>Данные из открытых источников. Используйте ответственно.</div>
</div>
${dataBlob}${liveScript}
</body></html>`;
}

const INTERACTIVE_REPORT_JS = `
(function(){
  var f=document.getElementById('rfilter'); if(!f) return;
  f.addEventListener('input',function(){
    var q=this.value.toLowerCase();
    document.querySelectorAll('.rsec').forEach(function(sec){
      if(sec.id==='filterbar') return;
      if(!q){sec.style.display='';sec.querySelectorAll('tbody tr').forEach(function(r){r.style.display='';});return;}
      var any=false;
      sec.querySelectorAll('tbody tr').forEach(function(r){var hit=r.textContent.toLowerCase().indexOf(q)>=0;r.style.display=hit?'':'none';if(hit)any=true;});
      var h=sec.querySelector('h2'); var htxt=h?h.textContent.toLowerCase().indexOf(q)>=0:false;
      sec.style.display=(any||htxt)?'':'none';
    });
  });
})();`;
