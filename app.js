{
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const r0 = n => Math.round(n || 0);
const r1 = n => Math.round((n || 0) * 10) / 10;
const MEALS = [['b','Frühstück'],['l','Mittagessen'],['d','Abendessen'],['s','Snacks']];

// ---------- Speicher ----------
const LEGACY = 'kt.v1';
let KEY = LEGACY;
const DEF = {settings:{kcal:2200,p:140,c:240,f:75,usda:''}, log:{}, recent:[], own:[], del:[]};
const load = k => { try { return Object.assign(structuredClone(DEF), JSON.parse(localStorage.getItem(k) || '{}')); } catch { return structuredClone(DEF); } };
let S = load(KEY);
const save = (fromSync) => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { toast('Speichern fehlgeschlagen'); } if (fromSync !== true) Cloud.schedule(); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// ---------- Datum ----------
const dkey = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
let day = new Date();
const today = () => dkey(new Date());
const fmtDay = d => d.toLocaleDateString('de-CH', {weekday:'long', day:'numeric', month:'long'});
function dayTitle(d){
  const k = dkey(d), t = new Date(); const y = new Date(); y.setDate(t.getDate()-1);
  if (k === dkey(t)) return 'Heute'; if (k === dkey(y)) return 'Gestern';
  return d.toLocaleDateString('de-CH', {weekday:'long'});
}
const entries = k => S.log[k] || (S.log[k] = []);
const defaultMeal = () => { const h = new Date().getHours(); return h < 10 ? 'b' : h < 15 ? 'l' : h < 21 ? 'd' : 's'; };

// ---------- Berechnung ----------
const calc = (n, g) => ({kcal:n.kcal*g/100, p:n.p*g/100, c:n.c*g/100, f:n.f*g/100});
function sum(list){ const t = {kcal:0,p:0,c:0,f:0}; for (const e of list){ const v = calc(e.n, e.g); for (const k in t) t[k] += v[k]; } return t; }

// ---------- Navigation ----------
let view = 'today', addMeal = null;
function go(v, meal){
  view = v; if (v === 'add') addMeal = meal || addMeal || defaultMeal();
  for (const s of ['today','add','goals','cal','foods']) $('#v-'+s).classList.toggle('hidden', s !== v);
  document.querySelectorAll('nav [data-go]').forEach(b => b.classList.toggle('on', b.dataset.go === v));
  if (v === 'today') renderToday(); if (v === 'add') renderAdd(); if (v === 'goals') renderGoals(); if (v === 'cal') renderCal(); if (v === 'foods') renderFoods();
  scrollTo(0,0);
}
document.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); });

// ---------- Heute ----------
function renderToday(){
  const k = dkey(day), list = entries(k), t = sum(list), g = S.settings;
  $('#dTitle').textContent = dayTitle(day);
  $('#dSub').textContent = fmtDay(day);
  $('#next').style.visibility = k >= today() ? 'hidden' : 'visible';
  const rest = g.kcal - t.kcal, C = 2*Math.PI*52, frac = Math.min(t.kcal / (g.kcal||1), 1);
  $('#ringArc').setAttribute('stroke-dasharray', `${frac*C} ${C}`);
  $('#ringArc').style.stroke = rest < 0 ? 'var(--warn)' : 'var(--acc)';
  $('#rest').textContent = r0(Math.abs(rest)).toLocaleString('de-CH');
  $('#restLbl').textContent = rest < 0 ? 'kcal zu viel' : 'kcal übrig';
  $('#eaten').textContent = r0(t.kcal).toLocaleString('de-CH');
  $('#goalTxt').textContent = r0(g.kcal).toLocaleString('de-CH');
  $('#macros').innerHTML = [['Protein','p','--p'],['Kohlenh.','c','--c'],['Fett','f','--f']].map(([n,m,col]) => `
    <div class="macro"><div class="row"><span>${n}</span><span class="num mute">${r0(t[m])} / ${r0(g[m])} g</span></div>
    <div class="bar"><i style="width:${Math.min(100, t[m]/(g[m]||1)*100)}%;background:var(${col})"></i></div></div>`).join('');
  $('#meals').innerHTML = MEALS.map(([id, name]) => {
    const its = list.map((e,i) => [e,i]).filter(([e]) => e.meal === id), mt = sum(its.map(x => x[0]));
    return `<div class="card meal"><header><h2 class="sp">${name}</h2><span class="num mute small" style="margin-right:4px">${its.length ? r0(mt.kcal)+' kcal' : ''}</span><button class="add" data-addmeal="${id}">+ Hinzufügen</button></header>
      ${its.map(([e,i]) => `<button class="item" data-edit="${i}"><div class="nm"><b>${esc(e.name)}</b><span>${esc(e.brand ? e.brand+' · ' : '')}${r1(e.g)} g</span></div><span class="num">${r0(calc(e.n,e.g).kcal)} kcal</span></button>`).join('')}
</div>`;
  }).join('');
}
$('#prev').onclick = () => { day.setDate(day.getDate()-1); renderToday(); };
$('#next').onclick = () => { day.setDate(day.getDate()+1); renderToday(); };
$('#meals').addEventListener('click', e => {
  const a = e.target.closest('[data-addmeal]'); if (a) return go('add', a.dataset.addmeal);
  const it = e.target.closest('[data-edit]'); if (it) { const en = entries(dkey(day))[+it.dataset.edit]; openFood(en, {edit:+it.dataset.edit}); }
});

// ---------- Erfassen ----------
const BASE = (window.BASE_FOODS || []).map(([name,kcal,p,c,f]) => ({key:'base:'+name, name, src:'base', n:{kcal,p,c,f}}));
const SRC = {base:'Richtwert', off:'OFF', usda:'USDA', own:'Eigenes'};
let results = {local:[], off:null, usda:null, offErr:'', usdaErr:''}, lastQ = '';
function itemHtml(f, i, sec){
  return `<button class="item" data-pick="${sec}:${i}"><div class="nm"><b>${esc(f.name)}<span class="tag">${SRC[f.src]||''}</span></b><span>${esc(f.brand ? f.brand+' · ' : '')}${r0(f.n.kcal)} kcal · P ${r1(f.n.p)} · K ${r1(f.n.c)} · F ${r1(f.n.f)} /100 g</span></div></button>`;
}
function renderAdd(){
  $('#addFor').textContent = `${MEALS.find(m => m[0] === addMeal)[1]} · ${dayTitle(day)}`;
  const q = $('#q').value.trim().toLowerCase();
  let h = '';
  if (!q) {
    const own = S.own.slice(0, 8);
    if (own.length) h += `<div class="sec row"><span class="sp">Meine Lebensmittel</span>${S.own.length > 8 ? '<button class="add" data-go="foods">Alle anzeigen</button>' : ''}</div><div class="card list" style="padding:0;overflow:hidden">${own.map((f,i) => itemHtml(f,i,'own')).join('')}</div>`;
    const rec = S.recent.filter(r => r.src !== 'own').slice(0, 25);
    results.rec = rec;
    h += rec.length ? `<div class="sec">Zuletzt verwendet</div><div class="card list" style="padding:0;overflow:hidden">${rec.map((f,i) => itemHtml(f,i,'rec')).join('')}</div>`
                    : own.length ? '' : `<div class="empty">Scanne einen Barcode oder suche nach «Reis», «Apfel», «Joghurt» …</div>`;
  } else {
    results.local = [...S.own, ...BASE, ...S.recent.filter(r => r.src !== 'base' && r.src !== 'own')].filter((f,i,a) => f.name.toLowerCase().includes(q) && a.findIndex(x => x.key === f.key) === i).slice(0, 30);
    if (results.local.length) h += `<div class="sec">Grundnahrungsmittel & Eigene</div><div class="card list" style="padding:0;overflow:hidden">${results.local.map((f,i) => itemHtml(f,i,'local')).join('')}</div>`;
    if (lastQ === q) {
      h += secHtml('Verpackte Produkte (Open Food Facts)', results.off, results.offErr, 'off');
      h += secHtml('USDA (englische Namen)', results.usda, results.usdaErr, 'usda');
    } else h += `<p class="small mute" style="text-align:center;margin-top:16px">Für Markenprodukte «Suchen» drücken.</p>`;
  }
  $('#results').innerHTML = h;
}
function secHtml(title, arr, err, sec){
  if (arr === null && !err) return `<div class="sec">${title}</div><div class="empty"><span class="spin"></span> lädt …</div>`;
  if (err) return `<div class="sec">${title}</div><div class="empty small">${esc(err)}</div>`;
  if (!arr.length) return `<div class="sec">${title}</div><div class="empty small">Nichts gefunden.</div>`;
  return `<div class="sec">${title}</div><div class="card list" style="padding:0;overflow:hidden">${arr.map((f,i) => itemHtml(f,i,sec)).join('')}</div>`;
}
$('#q').addEventListener('input', () => { if ($('#q').value.trim().toLowerCase() !== lastQ) lastQ = ''; renderAdd(); });
$('#sForm').addEventListener('submit', e => { e.preventDefault(); const q = $('#q').value.trim(); if (!q) return; $('#q').blur(); if (/^\d{8,14}$/.test(q)) return lookup(q); remoteSearch(q); });
$('#results').addEventListener('click', e => {
  const b = e.target.closest('[data-pick]'); if (!b) return;
  const [sec, i] = b.dataset.pick.split(':');
  const f = sec === 'rec' ? results.rec[+i] : sec === 'own' ? S.own[+i] : sec === 'local' ? results.local[+i] : results[sec][+i];
  if (f) openFood(f);
});
$('#ownBtn').onclick = () => openOwn();

// ---------- Datenquellen ----------
function fromOFF(p){
  const n = p.nutriments || {};
  let kcal = n['energy-kcal_100g']; if (kcal == null && n['energy-kj_100g'] != null) kcal = n['energy-kj_100g'] / 4.184; if (kcal == null && n.energy_100g != null) kcal = n.energy_100g / 4.184;
  if (kcal == null) return null;
  const name = p.product_name_de || p.product_name || p.product_name_fr || p.product_name_it || p.generic_name || 'Unbenanntes Produkt';
  const sq = parseFloat(p.serving_quantity);
  return {key:'off:'+p.code, code:p.code, name, brand:(Array.isArray(p.brands) ? p.brands[0] || '' : (p.brands||'').split(',')[0]).replace(/^[a-z]{2}:/,'').replace(/-/g,' ').trim(), src:'off',
    n:{kcal:+kcal||0, p:+n.proteins_100g||0, c:+n.carbohydrates_100g||0, f:+n.fat_100g||0},
    serving: sq > 0 ? {g:sq, label:p.serving_size || sq+' g'} : null, qty:p.quantity || ''};
}
async function getJSON(url, ms = 15000){
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try { const r = await fetch(url, {signal:ctl.signal}); if (!r.ok) throw new Error('HTTP '+r.status); return await r.json(); }
  finally { clearTimeout(t); }
}
const offErrMsg = e => !navigator.onLine ? 'Offline. Grundnahrungsmittel und Eigene funktionieren trotzdem.' : e.name === 'AbortError' ? 'Open Food Facts antwortet gerade nicht. Später nochmals versuchen.' : 'Open Food Facts nicht erreichbar ('+e.message+').';
async function remoteSearch(q){
  lastQ = q.toLowerCase(); results.off = null; results.usda = null; results.offErr = results.usdaErr = ''; renderAdd();
  const fields = 'code,product_name,product_name_de,product_name_fr,brands,nutriments,serving_quantity,serving_size,quantity';
  const qs = q.replace(/[":()\[\]{}^~*?\\/!+-]/g, " ").trim() || q;
  const sal = qq => getJSON(`https://search.openfoodfacts.org/search?q=${encodeURIComponent(qq)}&langs=de,fr&page_size=25&fields=${fields}`).then(d => (d.hits||[]).map(fromOFF).filter(Boolean));
  const offP = (async () => {
    let list = $('#chOnly').checked ? await sal(`${qs} countries:"en:switzerland"`) : [];
    if (list.length < 8) { const more = await sal(qs); list = [...list, ...more.filter(m => !list.some(x => x.code === m.code))]; }
    results.off = list.slice(0, 30);
  })().catch(e => { results.offErr = offErrMsg(e); });
  const key = S.settings.usda || 'DEMO_KEY';
  const usdaP = getJSON(`https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${encodeURIComponent(key)}&query=${encodeURIComponent(q)}&dataType=Foundation,SR%20Legacy&pageSize=15`)
    .then(d => { results.usda = (d.foods||[]).map(fromUSDA).filter(Boolean); })
    .catch(e => { results.usdaErr = /429/.test(e.message) ? 'USDA-Tageslimit erreicht. Eigenen Key unter «Ziele» eintragen.' : 'USDA nicht erreichbar.'; });
  offP.then(() => lastQ === q.toLowerCase() && renderAdd()); usdaP.then(() => lastQ === q.toLowerCase() && renderAdd());
}
function fromUSDA(f){
  const get = (...nums) => { for (const x of f.foodNutrients||[]) if (nums.includes(String(x.nutrientNumber))) return x.value; return null; };
  let kcal = get('208', '957', '958'); if (kcal == null) { const kj = get('268'); if (kj != null) kcal = kj/4.184; }
  if (kcal == null) return null;
  return {key:'usda:'+f.fdcId, name:f.description.charAt(0) + f.description.slice(1).toLowerCase(), src:'usda', n:{kcal, p:get('203')||0, c:get('205')||0, f:get('204')||0}};
}
async function lookup(code){
  const own = S.own.find(f => f.code === code) || S.recent.find(f => f.code === code && f.src === 'own');
  if (own) return openFood(own);
  toast('Suche ' + code + ' …', 20000);
  try {
    const d = await getJSON(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=code,product_name,product_name_de,product_name_fr,product_name_it,generic_name,brands,nutriments,serving_quantity,serving_size,quantity`);
    toast(null);
    const f = d.status === 1 && d.product ? fromOFF({...d.product, code}) : null;
    if (f) return openFood(f);
    if (d.status === 1) { toast('Produkt gefunden, aber ohne Nährwerte. Bitte selbst erfassen.'); return openOwn({code, name:d.product.product_name || ''}); }
    toast('Barcode ' + code + ' nicht in Open Food Facts. Einmal selbst erfassen, danach kennt die App ihn.'); openOwn({code});
  } catch (e) {
    const c = S.recent.find(f => f.code === code); if (c) { toast(null); return openFood(c); }
    toast(offErrMsg(e)); openOwn({code});
  }
}

// ---------- Sheet: Menge wählen ----------
function sheet(html){ $('#sheetHost').innerHTML = `<div class="veil"><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div></div>`; const v = $('#sheetHost .veil'); v.addEventListener('click', e => { if (e.target === v) closeSheet(); }); return v; }
const closeSheet = () => { $('#sheetHost').innerHTML = ''; };
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (scanning) stopScan(); else closeSheet(); } });
function openFood(src, opt = {}){
  const isEdit = opt.edit != null;
  const f = isEdit ? src : src;
  let g = isEdit ? src.g : (f.lastG || f.serving?.g || 100), meal = isEdit ? src.meal : (addMeal || defaultMeal());
  const chips = [...new Set([f.serving && f.serving.g, 50, 100, 150, 200, 250].filter(Boolean))];
  const v = sheet(`
    <h2 style="font-size:20px">${esc(f.name)}</h2>
    <div class="small mute">${esc([f.brand, f.qty, SRC[f.src]].filter(Boolean).join(' · '))}${f.code ? ' · '+esc(f.code) : ''}</div>
    <div class="nut" id="sN"></div>
    <label class="f" for="sG">Menge (g bzw. ml)</label>
    <div class="row"><button class="btn2 icon" id="sMinus" aria-label="weniger">−</button><input id="sG" type="number" inputmode="decimal" step="any" value="${r1(g)}" style="text-align:center;font-size:20px;font-weight:700"><button class="btn2 icon" id="sPlus" aria-label="mehr">+</button></div>
    <div class="chips">${chips.map(c => `<button data-g="${c}">${f.serving && c === f.serving.g ? 'Portion ('+r1(c)+' g)' : c+' g'}</button>`).join('')}</div>
    <label class="f">Mahlzeit</label>
    <div class="seg">${MEALS.map(([id,n]) => `<button data-m="${id}" class="${id===meal?'on':''}">${n.replace('essen','')}</button>`).join('')}</div>
    <p class="small mute" style="margin:4px 0 12px">Pro 100 g: ${r0(f.n.kcal)} kcal · Protein ${r1(f.n.p)} g · Kohlenhydrate ${r1(f.n.c)} g · Fett ${r1(f.n.f)} g</p>
    <div class="row">${isEdit ? '<button class="btn2" id="sDel">Löschen</button>' : ''}<button class="btn sp" id="sOk">${isEdit ? 'Speichern' : 'Hinzufügen'}</button></div>`);
  const upd = () => { const x = calc(f.n, g); v.querySelector('#sN').innerHTML = [['kcal',r0(x.kcal),''],['Protein',r1(x.p),' g'],['Kohlenh.',r1(x.c),' g'],['Fett',r1(x.f),' g']].map(([l,n,u]) => `<div><b class="num">${n}${u}</b><span>${l}</span></div>`).join(''); };
  const inp = v.querySelector('#sG');
  inp.addEventListener('input', () => { g = parseFloat(inp.value.replace(',','.')) || 0; upd(); });
  v.querySelector('#sMinus').onclick = () => { g = Math.max(0, g - 10); inp.value = r1(g); upd(); };
  v.querySelector('#sPlus').onclick = () => { g = g + 10; inp.value = r1(g); upd(); };
  v.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { g = +b.dataset.g; inp.value = r1(g); upd(); });
  v.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { meal = b.dataset.m; v.querySelectorAll('[data-m]').forEach(x => x.classList.toggle('on', x === b)); });
  v.querySelector('#sOk').onclick = () => {
    if (!(g > 0)) return toast('Bitte eine Menge eingeben');
    const k = dkey(day);
    if (isEdit) { Object.assign(entries(k)[opt.edit], {g, meal, u:Date.now()}); }
    else {
      entries(k).push({name:f.name, brand:f.brand||'', src:f.src, code:f.code||'', key:f.key, n:{...f.n}, g, meal, t:Date.now(), id:uid()});
      const r = {...f, lastG:g}; delete r.meal; delete r.g; delete r.t;
      S.recent = [r, ...S.recent.filter(x => x.key !== f.key)].slice(0, 60);
    }
    save(); closeSheet(); toast(isEdit ? 'Gespeichert' : `${r0(calc(f.n,g).kcal)} kcal hinzugefügt`); go('today');
  };
  if (isEdit) v.querySelector('#sDel').onclick = () => { const k = dkey(day); const [gone] = entries(k).splice(opt.edit, 1); S.del.push(gone.id || String(gone.t)); save(); closeSheet(); renderToday(); toast('Gelöscht', 5000, 'Rückgängig', () => { entries(k).splice(opt.edit, 0, gone); S.del = S.del.filter(x => x !== (gone.id || String(gone.t))); save(); renderToday(); }); };
  upd();
}

// ---------- Eigenes Lebensmittel ----------
function openOwn(pre = {}, then = 'add'){
  const edit = !!(pre.key && pre.src === 'own'), n = pre.n || {};
  const val = x => x == null || x === 0 && !edit ? '' : x;
  const v = sheet(`<h2 style="font-size:20px">${edit ? 'Lebensmittel bearbeiten' : 'Neues Lebensmittel'}</h2>
    <p class="small mute" style="margin:4px 0 0">Werte von der Verpackung abschreiben, pro 100 g. Es wird in deinem Konto gespeichert und steht dir danach immer unter «Meine Lebensmittel» zur Verfügung.</p>
    <label class="f" for="oN">Name</label><input id="oN" value="${esc(pre.name||'')}" placeholder="z.B. Birchermüesli Mama">
    <label class="f" for="oB">Marke (optional)</label><input id="oB" value="${esc(pre.brand||'')}">
    <div class="grid2"><div><label class="f" for="oK">kcal /100 g</label><input id="oK" type="number" inputmode="decimal" step="any" value="${val(n.kcal)}"></div>
    <div><label class="f" for="oP">Protein g</label><input id="oP" type="number" inputmode="decimal" step="any" value="${val(n.p)}"></div>
    <div><label class="f" for="oC">Kohlenhydrate g</label><input id="oC" type="number" inputmode="decimal" step="any" value="${val(n.c)}"></div>
    <div><label class="f" for="oF">Fett g</label><input id="oF" type="number" inputmode="decimal" step="any" value="${val(n.f)}"></div></div>
    <div class="grid2"><div><label class="f" for="oS">Portion in g (optional)</label><input id="oS" type="number" inputmode="decimal" step="any" value="${pre.serving ? pre.serving.g : ''}" placeholder="z.B. 250"></div>
    <div><label class="f" for="oCode">Barcode (optional)</label><input id="oCode" inputmode="numeric" value="${esc(pre.code||'')}"></div></div>
    <div class="row" style="margin-top:16px">${edit ? '<button class="btn2" id="oDel">Löschen</button>' : ''}<button class="btn sp" id="oOk">${then === 'add' ? 'Speichern und erfassen' : 'Speichern'}</button></div>`);
  v.querySelector('#oOk').onclick = () => {
    const num = id => parseFloat((v.querySelector(id).value||'').replace(',','.')) || 0;
    const name = v.querySelector('#oN').value.trim(); if (!name) return toast('Bitte einen Namen eingeben');
    const code = v.querySelector('#oCode').value.replace(/\D/g, ''), sg = num('#oS');
    const f = {key: edit ? pre.key : 'own:' + (code || uid()), code, name, brand:v.querySelector('#oB').value.trim(), src:'own',
      n:{kcal:num('#oK'), p:num('#oP'), c:num('#oC'), f:num('#oF')}, serving: sg > 0 ? {g:sg, label:sg+' g'} : null, u:Date.now()};
    if (!f.n.kcal) return toast('Bitte kcal pro 100 g eingeben');
    S.del = S.del.filter(x => x !== f.key);
    S.own = [f, ...S.own.filter(x => x.key !== f.key)];
    S.recent = S.recent.map(x => x.key === f.key ? {...f, lastG:x.lastG} : x);
    save();
    if (then === 'add') openFood(f); else { closeSheet(); toast(edit ? 'Gespeichert' : 'Lebensmittel gespeichert'); rerender(); }
  };
  if (edit) v.querySelector('#oDel').onclick = () => {
    S.own = S.own.filter(x => x.key !== pre.key); S.recent = S.recent.filter(x => x.key !== pre.key); S.del.push(pre.key); save(); closeSheet(); rerender();
    toast('Gelöscht', 5000, 'Rückgängig', () => { S.del = S.del.filter(x => x !== pre.key); S.own = [pre, ...S.own]; save(); rerender(); });
  };
}

// ---------- Meine Lebensmittel ----------
function renderFoods(){
  const q = ($('#fq').value || '').trim().toLowerCase();
  const list = S.own.map((f, i) => [f, i]).filter(([f]) => !q || (f.name + ' ' + (f.brand||'')).toLowerCase().includes(q)).sort((a, b) => a[0].name.localeCompare(b[0].name, 'de'));
  $('#foodsList').innerHTML = !S.own.length
    ? `<div class="card empty"><b style="color:var(--ink)">Noch keine eigenen Lebensmittel</b><br>Leg Sachen an, die du oft isst und die keinen Barcode haben, z.B. dein Müesli oder ein Familienrezept. Sie werden in deinem Konto gespeichert.</div>`
    : list.length ? `<div class="card list" style="padding:0;overflow:hidden">${list.map(([f, i]) => `<div class="item" style="padding-right:8px"><button class="nm" data-fadd="${i}" style="text-align:left;padding:0;min-height:0"><b>${esc(f.name)}</b><span>${esc(f.brand ? f.brand + ' · ' : '')}${r0(f.n.kcal)} kcal · P ${r1(f.n.p)} · K ${r1(f.n.c)} · F ${r1(f.n.f)} /100 g${f.serving ? ' · Portion ' + r1(f.serving.g) + ' g' : ''}</span></button><button class="add" data-fadd="${i}">+ Erfassen</button><button class="icon ghost" data-fedit="${i}" aria-label="Bearbeiten"><svg width="20" height="20"><use href="#i-edit"/></svg></button></div>`).join('')}</div>`
    : `<div class="empty">Nichts gefunden für «${esc(q)}».</div>`;
  $('#foodsCount').textContent = S.own.length ? `${S.own.length} gespeichert` : '';
}
$('#fq').addEventListener('input', renderFoods);
$('#fNew').onclick = () => openOwn({}, 'list');
$('#foodsList').addEventListener('click', e => {
  const a = e.target.closest('[data-fadd]'), ed = e.target.closest('[data-fedit]');
  if (ed) return openOwn(S.own[+ed.dataset.fedit], 'list');
  if (a) { addMeal = addMeal || defaultMeal(); openFood(S.own[+a.dataset.fadd]); }
});

// ---------- Kalender ----------
let calMonth = new Date(); calMonth.setDate(1);
function renderCal(){
  const y = calMonth.getFullYear(), m = calMonth.getMonth(), goal = S.settings.kcal || 1;
  $('#calTitle').textContent = calMonth.toLocaleDateString('de-CH', {month:'long', year:'numeric'});
  const first = new Date(y, m, 1), offset = (first.getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate(), tk = today(), sel = dkey(day);
  let h = ['Mo','Di','Mi','Do','Fr','Sa','So'].map(d => `<div class="cal-h">${d}</div>`).join('') + '<div></div>'.repeat(offset);
  const vals = [];
  for (let d = 1; d <= days; d++) {
    const k = dkey(new Date(y, m, d)), list = S.log[k] || [], kc = sum(list).kcal, pct = kc / goal;
    if (list.length) vals.push(kc);
    const cls = !list.length ? '' : pct > 1.05 ? 'over' : pct >= 0.85 ? 'hit' : 'under';
    h += `<button class="cal-d ${cls}${k === tk ? ' today' : ''}${k === sel ? ' sel' : ''}${k > tk ? ' future' : ''}" data-day="${k}" ${k > tk ? 'disabled' : ''}>
      <span class="dn">${d}</span>${list.length ? `<span class="kc num">${r0(kc).toLocaleString('de-CH')}</span><i style="width:${Math.min(100, pct * 100)}%"></i>` : ''}</button>`;
  }
  $('#calGrid').innerHTML = h;
  const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
  const hit = vals.filter(v => v / goal >= 0.85 && v / goal <= 1.05).length;
  $('#calStats').innerHTML = [[vals.length, 'Tage erfasst'], [vals.length ? r0(avg).toLocaleString('de-CH') : '–', 'kcal im Schnitt'], [hit, 'Tage im Ziel']].map(([n, l]) => `<div><b class="num">${n}</b><span>${l}</span></div>`).join('');
  const now = new Date(); $('#calNext').style.visibility = (y > now.getFullYear() || (y === now.getFullYear() && m >= now.getMonth())) ? 'hidden' : 'visible';
}
$('#v-today .date').addEventListener('click', () => { calMonth = new Date(day.getFullYear(), day.getMonth(), 1); go('cal'); });
$('#v-today .date').style.cursor = 'pointer'; $('#v-today .date').title = 'Kalender öffnen';
$('#calPrev').onclick = () => { calMonth.setMonth(calMonth.getMonth() - 1); renderCal(); };
$('#calNext').onclick = () => { calMonth.setMonth(calMonth.getMonth() + 1); renderCal(); };
$('#calToday').onclick = () => { calMonth = new Date(); calMonth.setDate(1); renderCal(); };
$('#calGrid').addEventListener('click', e => { const b = e.target.closest('[data-day]'); if (!b || b.disabled) return; const [yy, mm, dd] = b.dataset.day.split('-').map(Number); day = new Date(yy, mm - 1, dd); go('today'); });

// ---------- Scanner ----------
let stream = null, zx = null, scanning = false;
const loadZX = () => window.ZXingBrowser ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'zxing-browser.min.js'; s.onload = ok; s.onerror = () => no(new Error('Scanner-Bibliothek nicht geladen')); document.head.appendChild(s); });
async function startScan(){
  $('#scan').classList.remove('hidden'); $('#scanMsg').textContent = 'Kamera wird gestartet …'; scanning = true;
  const vid = $('#vid');
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Kein Kamerazugriff in diesem Browser (HTTPS nötig).');
    let native = null;
    if ('BarcodeDetector' in window) { try { const fm = await BarcodeDetector.getSupportedFormats(); if (fm.includes('ean_13')) native = new BarcodeDetector({formats:['ean_13','ean_8','upc_a','upc_e']}); } catch {} }
    if (native) {
      stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment', width:{ideal:1280}, height:{ideal:720}}, audio:false});
      vid.srcObject = stream; await vid.play(); $('#scanMsg').textContent = 'Barcode in den Rahmen halten';
      const loop = async () => { if (!scanning) return; try { const r = await native.detect(vid); if (r[0]) return gotCode(r[0].rawValue); } catch {} setTimeout(loop, 120); };
      loop();
    } else {
      await loadZX();
      const reader = new ZXingBrowser.BrowserMultiFormatReader();
      zx = await reader.decodeFromConstraints({video:{facingMode:'environment', width:{ideal:1280}, height:{ideal:720}}}, vid, (res) => { if (res && scanning) gotCode(res.getText()); });
      $('#scanMsg').textContent = 'Barcode in den Rahmen halten';
    }
  } catch (e) {
    $('#scanMsg').textContent = (e.name === 'NotAllowedError' ? 'Kamerazugriff verweigert. ' : (e.message || 'Kamera nicht verfügbar.') + ' ') + 'Tipp: «Foto statt Live» verwenden.';
  }
}
function stopScan(){
  scanning = false; try { zx && zx.stop(); } catch {} zx = null;
  if (stream) stream.getTracks().forEach(t => t.stop()); stream = null;
  const vid = $('#vid'); if (vid.srcObject) { vid.srcObject.getTracks?.().forEach(t => t.stop()); vid.srcObject = null; }
  $('#scan').classList.add('hidden');
}
function gotCode(code){ if (!scanning) return; navigator.vibrate?.(60); stopScan(); $('#q').value = ''; lookup(String(code).trim()); }
$('#scanBtn').onclick = startScan;
$('#scanClose').onclick = stopScan;
$('#photo').addEventListener('change', async e => {
  const file = e.target.files[0]; if (!file) return; e.target.value = '';
  $('#scanMsg').textContent = 'Foto wird gelesen …';
  try {
    if ('BarcodeDetector' in window) { try { const bmp = await createImageBitmap(file); const r = await new BarcodeDetector().detect(bmp); if (r[0]) return gotCode(r[0].rawValue); } catch {} }
    await loadZX(); const url = URL.createObjectURL(file);
    const res = await new ZXingBrowser.BrowserMultiFormatReader().decodeFromImageUrl(url); URL.revokeObjectURL(url);
    gotCode(res.getText());
  } catch { $('#scanMsg').textContent = 'Kein Barcode erkannt. Näher ran, scharf und gut beleuchtet nochmals versuchen.'; }
});

// ---------- Ziele ----------
function renderGoals(){
  renderAccount(); renderThemes();
  const g = S.settings; $('#gK').value = g.kcal; $('#gP').value = g.p; $('#gC').value = g.c; $('#gF').value = g.f; $('#usda').value = g.usda || '';
  hint();
  const days = [...Array(7)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); return d; });
  const vals = days.map(d => sum(S.log[dkey(d)] || []).kcal), mx = Math.max(g.kcal, ...vals) || 1;
  $('#week').innerHTML = days.map((d, i) => `<div><span class="num">${vals[i] ? r0(vals[i]) : ''}</span><i class="${vals[i] > g.kcal ? 'over' : ''}" style="height:${vals[i]/mx*90}px"></i>${d.toLocaleDateString('de-CH',{weekday:'short'}).slice(0,2)}</div>`).join('');
  const logged = vals.filter(Boolean); $('#weekAvg').textContent = logged.length ? `Schnitt an ${logged.length} erfassten Tagen: ${r0(logged.reduce((a,b)=>a+b,0)/logged.length).toLocaleString('de-CH')} kcal` : 'Noch keine Einträge diese Woche.';
}
function hint(){ const p = +$('#gP').value||0, c = +$('#gC').value||0, f = +$('#gF').value||0, k = +$('#gK').value||0; const m = p*4 + c*4 + f*9; $('#gHint').textContent = `Makros ergeben ${r0(m)} kcal${k ? ` (${m > k ? '+' : ''}${r0(m-k)} zum Kalorienziel)` : ''}.`; }
['#gK','#gP','#gC','#gF'].forEach(s => $(s).addEventListener('input', hint));
$('#gSave').onclick = () => { const n = s => Math.max(0, parseFloat($(s).value) || 0); S.settings = {...S.settings, kcal:n('#gK')||2000, p:n('#gP'), c:n('#gC'), f:n('#gF'), usda:$('#usda').value.trim(), _ts:Date.now()}; save(); toast('Ziele gespeichert'); renderGoals(); };
$('#usda').addEventListener('change', () => { S.settings.usda = $('#usda').value.trim(); S.settings._ts = Date.now(); save(); });
$('#exBtn').onclick = async () => {
  const data = JSON.stringify(S);
  try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], {type:'application/json'})); a.download = `kalorien-backup-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); } catch {}
  try { await navigator.clipboard.writeText(data); toast('Backup heruntergeladen und kopiert'); } catch { toast('Backup heruntergeladen'); }
};
$('#imBtn').onclick = () => { $('#ioTxt').classList.toggle('hidden'); $('#imGo').classList.toggle('hidden'); };
$('#imGo').onclick = () => {
  try { const d = JSON.parse($('#ioTxt').value); if (!d.log || !d.settings) throw 0; S = merge(S, Object.assign(structuredClone(DEF), d)); save(); toast('Import übernommen'); $('#ioTxt').value = ''; go('today'); }
  catch { toast('Das sieht nicht nach einem Backup dieser App aus'); }
};

// ---------- Toast ----------
let tT;
function toast(msg, ms = 2800, action, fn){
  clearTimeout(tT); const h = $('#toastHost'); if (!msg) { h.innerHTML = ''; return; }
  h.innerHTML = `<div class="toast row"><span>${esc(msg)}</span>${action ? `<button class="add" style="color:inherit;text-decoration:underline">${esc(action)}</button>` : ''}</div>`;
  if (action) h.querySelector('button').onclick = () => { fn(); h.innerHTML = ''; };
  tT = setTimeout(() => { h.innerHTML = ''; }, ms);
}

// ---------- Start ----------
// ---------- Zusammenführen (mehrere Geräte) ----------
function merge(a, b){
  const out = structuredClone(DEF);
  out.del = [...new Set([...(a.del||[]), ...(b.del||[])])].slice(-3000);
  const dead = new Set(out.del), eid = e => e.id || String(e.t), ver = e => e.u || e.t || 0;
  const sa = a.settings || {}, sb = b.settings || {}, ta = sa._ts || 0, tb = sb._ts || 0;
  const isDef = x => ['kcal','p','c','f'].every(k => x[k] === DEF.settings[k]) && !x.usda;
  const bWins = tb !== ta ? tb > ta : (isDef(sa) && !isDef(sb));
  out.settings = bWins ? {...sa, ...sb} : {...sb, ...sa};
  for (const d of new Set([...Object.keys(a.log||{}), ...Object.keys(b.log||{})])) {
    const m = new Map();
    for (const e of [...(a.log[d]||[]), ...((b.log||{})[d]||[])]) { const k = eid(e); if (dead.has(k)) continue; if (!m.has(k) || ver(e) > ver(m.get(k))) m.set(k, e); }
    const list = [...m.values()].sort((x, y) => (x.t||0) - (y.t||0));
    if (list.length) out.log[d] = list;
  }
  const byKey = (x, y, n) => { const m = new Map(); for (const f of [...(x||[]), ...(y||[])]) { const o = m.get(f.key); if (!o || (f.u||0) > (o.u||0)) m.set(f.key, o ? {...o, ...f} : f); } return [...m.values()].slice(0, n); };
  out.recent = byKey(a.recent, b.recent, 60).filter(f => !dead.has(f.key));
  out.own = byKey(a.own, b.own, 500).filter(f => !dead.has(f.key));
  return out;
}
const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);

// ---------- Konto & Cloud (Supabase) ----------
const CFG = window.KT_CONFIG || {};
const Cloud = {
  sb: null, user: null, timer: null, busy: false, again: false, state: 'local',
  on: () => !!(CFG.url && CFG.key && window.supabase),
  init(){ if (this.on()) this.sb = supabase.createClient(CFG.url, CFG.key, {auth:{persistSession:true, autoRefreshToken:true, detectSessionInUrl:true}}); },
  schedule(){ if (!this.user) return; clearTimeout(this.timer); this.setState('pending'); this.timer = setTimeout(() => this.sync(), 1200); },
  setState(s){ this.state = s; const el = $('#syncState'); if (el) el.textContent = {local:'', pending:'Wird gespeichert …', ok:'In der Cloud gespeichert', off:'Offline: wird später hochgeladen', err:'Cloud-Speichern fehlgeschlagen, neuer Versuch folgt'}[s] || ''; },
  async sync(){
    if (!this.user) return;
    if (this.busy) { this.again = true; return; }
    this.busy = true;
    try {
      const {data, error} = await this.sb.from('kt_state').select('data').eq('user_id', this.user.id).maybeSingle();
      if (error) throw error;
      const before = JSON.stringify(S);
      const merged = data && data.data ? merge(S, data.data) : S;
      if (!data || !same(merged, data.data)) {
        const {error:e2} = await this.sb.from('kt_state').upsert({user_id:this.user.id, data:merged, updated_at:new Date().toISOString()});
        if (e2) throw e2;
      }
      if (JSON.stringify(merged) !== before) { S = merged; save(true); rerender(); }
      this.setState('ok');
    } catch (e) {
      console.warn('sync', e); this.setState(navigator.onLine ? 'err' : 'off');
      clearTimeout(this.timer); this.timer = setTimeout(() => this.sync(), navigator.onLine ? 20000 : 60000);
    } finally { this.busy = false; if (this.again) { this.again = false; this.sync(); } }
  }
};
const THEMES = [['gruen','Grün','#f3f6f4','#16a34a'],['blau','Blau','#f3f6fb','#2563eb'],['dunkel','Dunkel','#0b0e0d','#34d399'],['auto','Automatisch','linear-gradient(90deg,#f3f6f4 50%,#0b0e0d 50%)','#16a34a']];
function applyTheme(t){
  if (!THEMES.some(x => x[0] === t)) t = 'gruen';
  document.documentElement.dataset.skin = t;
  try { localStorage.setItem('kt.theme', t); } catch {}
  const dark = t === 'dunkel' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name=theme-color]').content = dark ? '#0b0e0d' : (t === 'blau' ? '#2563eb' : '#16a34a');
}
function renderThemes(){
  const cur = document.documentElement.dataset.skin;
  $('#themes').innerHTML = THEMES.map(([id, name, bg, acc]) => `<button data-theme-id="${id}" class="${id === cur ? 'on' : ''}" aria-pressed="${id === cur}"><span class="sw" style="background:${bg}"><i style="left:14%;right:14%;bottom:18%;height:22%;border-radius:4px;background:${acc}"></i><i style="left:14%;top:18%;width:40%;height:14%;border-radius:3px;background:${acc};opacity:.35"></i></span>${name}</button>`).join('');
}
$('#themes').addEventListener('click', e => { const b = e.target.closest('[data-theme-id]'); if (!b) return; applyTheme(b.dataset.themeId); S.settings = {...S.settings, theme:b.dataset.themeId, _ts:Date.now()}; save(); renderThemes(); });
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => applyTheme(document.documentElement.dataset.skin));
function rerender(){ if (S.settings.theme && S.settings.theme !== document.documentElement.dataset.skin) applyTheme(S.settings.theme); if ($('#sheetHost').innerHTML) return; if (view === 'today') renderToday(); else if (view === 'goals') renderGoals(); else if (view === 'cal') renderCal(); else if (view === 'foods') renderFoods(); else renderAdd(); }

function useAccount(user){
  Cloud.user = user; KEY = 'kt.v1.' + user.id;
  S = load(KEY);
  // Daten, die vor dem Login nur auf diesem Gerät lagen, einmalig ins Konto übernehmen
  try { const old = localStorage.getItem(LEGACY); if (old) { S = merge(S, Object.assign(structuredClone(DEF), JSON.parse(old))); localStorage.removeItem(LEGACY); } } catch {}
  save(true); if (S.settings.theme) applyTheme(S.settings.theme); $('#auth').classList.add('hidden'); go(view); Cloud.sync();
}
function showAuth(mode = 'in', msg = '', kind = 'ok'){
  $('#auth').classList.remove('hidden');
  const tabbed = mode === 'in' || mode === 'up';
  $('#aTabs').classList.toggle('hidden', !tabbed);
  $('#aTabs').querySelectorAll('[data-mode]').forEach(b => { b.classList.toggle('on', b.dataset.mode === mode); b.setAttribute('aria-selected', b.dataset.mode === mode); });
  $('#aTitle').classList.toggle('hidden', tabbed);
  $('#aTitle').textContent = {reset:'Passwort zurücksetzen', newpw:'Neues Passwort'}[mode] || '';
  $('#aSub').textContent = {in:'Willkommen zurück. Melde dich an, um deine Einträge zu sehen.', up:'Erstelle ein kostenloses Konto. Deine Daten sind dann auf allen Geräten gleich.', reset:'Wir schicken dir einen Link, mit dem du ein neues Passwort setzen kannst.', newpw:'Wähle ein neues Passwort für dein Konto.'}[mode];
  $('#aMode').value = mode;
  $('#aEmailRow').classList.toggle('hidden', mode === 'newpw');
  $('#aPwRow').classList.toggle('hidden', mode === 'reset');
  $('#aPw').autocomplete = mode === 'in' ? 'current-password' : 'new-password';
  $('#aGo').textContent = {in:'Anmelden', up:'Konto erstellen', reset:'Link schicken', newpw:'Passwort speichern'}[mode];
  $('#aSwitch').classList.toggle('hidden', tabbed);
  $('#aForgot').classList.toggle('hidden', mode !== 'in');
  $('#aLocal').classList.toggle('hidden', !tabbed);
  setMsg(msg, kind);
}
const setMsg = (m, kind = 'err') => { const el = $('#aMsg'); el.textContent = m || ''; el.className = 'amsg ' + kind; };
$('#aTabs').addEventListener('click', e => { const b = e.target.closest('[data-mode]'); if (b) showAuth(b.dataset.mode); });
$('#aEye').addEventListener('click', () => {
  const inp = $('#aPw'), show = inp.type === 'password';
  inp.type = show ? 'text' : 'password';
  $('#aEye').setAttribute('aria-pressed', show); $('#aEye').setAttribute('aria-label', show ? 'Passwort verbergen' : 'Passwort anzeigen');
  $('#aEye use').setAttribute('href', show ? '#i-eyeoff' : '#i-eye');
  inp.focus({preventScroll:true});
});
const authErr = e => { const m = (e && e.message) || ''; return /Invalid login/i.test(m) ? 'E-Mail oder Passwort stimmt nicht.' : /not confirmed/i.test(m) ? 'Bitte zuerst den Link in der Bestätigungsmail öffnen.' : /already registered/i.test(m) ? 'Für diese E-Mail gibt es schon ein Konto. Bitte anmelden.' : /least 6|weak/i.test(m) ? 'Das Passwort ist zu kurz oder zu schwach (mind. 6 Zeichen).' : /rate limit/i.test(m) ? 'Zu viele Versuche. Bitte kurz warten.' : !navigator.onLine ? 'Keine Internetverbindung.' : m || 'Unbekannter Fehler.'; };
$('#aForm').addEventListener('submit', async e => {
  e.preventDefault();
  const mode = $('#aMode').value, email = $('#aEmail').value.trim(), password = $('#aPw').value, sb = Cloud.sb, btn = $('#aGo');
  btn.disabled = true; setMsg('');
  if (mode !== 'newpw' && !/^\S+@\S+\.\S+$/.test(email)) { btn.disabled = false; return setMsg('Bitte eine gültige E-Mail-Adresse eingeben.'); }
  if (mode !== 'reset' && password.length < 6) { btn.disabled = false; return setMsg('Das Passwort braucht mindestens 6 Zeichen.'); }
  try {
    if (mode === 'in') { const {data, error} = await sb.auth.signInWithPassword({email, password}); if (error) throw error; useAccount(data.user); }
    else if (mode === 'up') {
      const {data, error} = await sb.auth.signUp({email, password, options:{emailRedirectTo: location.origin + location.pathname}}); if (error) throw error;
      if (data.session) useAccount(data.user); else showAuth('in', 'Fast geschafft: Öffne den Link in der Bestätigungsmail und melde dich danach hier an.', 'ok');
    }
    else if (mode === 'reset') { const {error} = await sb.auth.resetPasswordForEmail(email, {redirectTo: location.origin + location.pathname}); if (error) throw error; setMsg('Falls es ein Konto gibt, ist ein Link unterwegs.', 'ok'); }
    else if (mode === 'newpw') { const {data, error} = await sb.auth.updateUser({password}); if (error) throw error; toast('Passwort geändert'); useAccount(data.user); }
  } catch (err) { setMsg(authErr(err)); }
  finally { btn.disabled = false; }
});
$('#aSwitch').onclick = () => showAuth('in');
$('#aForgot').onclick = () => showAuth('reset');
$('#aLocal').onclick = () => { $('#auth').classList.add('hidden'); localOnly = true; go('today'); };
let localOnly = false;

function renderAccount(){
  const box = $('#account'); if (!box) return;
  if (!Cloud.on()) { box.innerHTML = '<p class="small mute">Cloud-Speicherung ist noch nicht eingerichtet. Daten bleiben auf diesem Gerät.</p>'; return; }
  if (Cloud.user) box.innerHTML = `<div class="row"><div class="sp"><b>${esc(Cloud.user.email)}</b><div class="small mute" id="syncState"></div></div><button class="btn2" id="logout">Abmelden</button></div>`;
  else box.innerHTML = `<div class="row"><div class="sp small mute">Nicht angemeldet. Daten bleiben nur auf diesem Gerät.</div><button class="btn" id="login">Anmelden</button></div>`;
  Cloud.setState(Cloud.state);
  box.querySelector('#logout')?.addEventListener('click', async () => { await Cloud.sync(); await Cloud.sb.auth.signOut(); Cloud.user = null; KEY = LEGACY; S = load(KEY); Cloud.setState('local'); showAuth('in', 'Abgemeldet.', 'ok'); });
  box.querySelector('#login')?.addEventListener('click', () => showAuth('in'));
}

// ---------- Start ----------
document.addEventListener('visibilitychange', () => { if (document.hidden && scanning) stopScan(); if (!document.hidden && Cloud.user) Cloud.sync(); });
addEventListener('online', () => Cloud.user && Cloud.sync());
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
(async () => {
  Cloud.init();
  applyTheme(S.settings.theme || document.documentElement.dataset.skin);
  go('today');
  if (!Cloud.sb) return;
  Cloud.sb.auth.onAuthStateChange((ev, session) => {
    if (ev === 'PASSWORD_RECOVERY') setTimeout(() => showAuth('newpw'), 0);
    else if (ev === 'SIGNED_IN' && session && !Cloud.user && $('#aMode').value !== 'newpw') setTimeout(() => useAccount(session.user), 0);
  });
  const {data} = await Cloud.sb.auth.getSession();
  if (data.session) { if (!Cloud.user) useAccount(data.session.user); }
  else if (!localOnly && $('#aMode').value !== 'newpw') showAuth('in');
})();

}
