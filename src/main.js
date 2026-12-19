import './style.css';
import { db, CATEGORIES, PAYMENTS, CURRENCIES, catLabel, payLabel, requestPersistence } from './db.js';
import { esc, eur, money, round2, fmtDate, today, parseAmount, toast, download, sha256 } from './util.js';
import { compressImage } from './image.js';
import { fetchEcbRate } from './rates.js';
import { exportBackup, importBackup } from './backup.js';
import { renderReport, exportCsv } from './report.js';

const app = document.getElementById('app');
const photoUrls = [];
const objUrl = (blob) => { const u = URL.createObjectURL(blob); photoUrls.push(u); return u; };
const clearUrls = () => { while (photoUrls.length) URL.revokeObjectURL(photoUrls.pop()); };

// ---------- Router ----------
const routes = [
  [/^#?\/?$/, home],
  [/^#\/m\/new$/, () => mobilityForm()],
  [/^#\/m\/(\d+)\/edit$/, (id) => mobilityForm(+id)],
  [/^#\/m\/(\d+)$/, (id) => mobilityView(+id)],
  [/^#\/m\/(\d+)\/e\/new(\?scan)?$/, (id, scan) => expenseForm(+id, null, !!scan)],
  [/^#\/e\/(\d+)$/, (id) => expenseForm(null, +id)],
  [/^#\/m\/(\d+)\/report$/, (id) => reportView(+id)]
];

async function render() {
  clearUrls();
  document.body.classList.remove('report-mode');
  const h = location.hash || '#/';
  for (const [re, fn] of routes) {
    const m = h.match(re);
    if (m) { window.scrollTo(0, 0); return fn(...m.slice(1)); }
  }
  location.hash = '#/';
}
window.addEventListener('hashchange', render);

// ---------- Calcoli ----------
async function summary(mobility) {
  const expenses = await db.expenses.where('mobilityId').equals(mobility.id).toArray();
  const byCat = {};
  for (const c of CATEGORIES) byCat[c.id] = { budget: Number(mobility.budgets?.[c.id]) || 0, spent: 0 };
  for (const e of expenses) byCat[e.category] ? (byCat[e.category].spent += e.amountEur) : null;
  const budget = Object.values(byCat).reduce((s, c) => s + c.budget, 0);
  const spent = round2(expenses.reduce((s, e) => s + e.amountEur, 0));
  return { expenses, byCat, budget, spent, left: round2(budget - spent) };
}

const bar = (spent, budget) => {
  const pct = budget > 0 ? Math.min(100, (spent / budget) * 100) : spent > 0 ? 100 : 0;
  const cls = budget > 0 && spent > budget ? 'over' : pct > 85 ? 'warn' : '';
  return `<div class="bar ${cls}"><span style="width:${pct}%"></span></div>`;
};

// ---------- Home ----------
async function home() {
  const list = await db.mobilities.orderBy('startDate').reverse().toArray();
  const cards = await Promise.all(list.map(async (m) => {
    const s = await summary(m);
    return `<a class="card mob" href="#/m/${m.id}">
      <div class="row"><strong>${esc(m.name)}</strong><span class="muted">${esc(m.destination || '')}</span></div>
      <div class="muted small">${fmtDate(m.startDate)} – ${fmtDate(m.endDate)}</div>
      ${bar(s.spent, s.budget)}
      <div class="row small"><span>Speso ${eur(s.spent)}</span><span class="${s.left < 0 ? 'neg' : ''}">Residuo ${eur(s.left)}</span></div>
    </a>`;
  }));
  app.innerHTML = `
    <section>
      <div class="row"><h1>Le mie mobilità</h1></div>
      ${cards.length ? cards.join('') : `<div class="empty card">
        <p><strong>Benvenuto!</strong></p>
        <p>Crea la tua prima mobilità: inserisci il budget per voce, poi registra le spese fotografando gli scontrini.</p>
        <p class="small muted">Tutti i dati restano solo su questo dispositivo.</p></div>`}
      <a class="btn primary block" href="#/m/new">+ Nuova mobilità</a>
    </section>
    <section class="card">
      <h2>Backup</h2>
      <p class="small muted">I dati sono salvati solo su questo dispositivo. Esporta un backup regolarmente (ad esempio a fine giornata) e conservalo su chiavetta o cloud personale.</p>
      <div class="btns">
        <button class="btn" id="bk-exp">Esporta backup</button>
        <label class="btn">Importa backup<input type="file" id="bk-imp" accept="application/json,.json" hidden></label>
      </div>
    </section>`;
  document.getElementById('bk-exp').onclick = async () => { await exportBackup(); toast('Backup esportato'); };
  document.getElementById('bk-imp').onchange = async (ev) => {
    const f = ev.target.files[0]; if (!f) return;
    try { const n = await importBackup(f); toast(`Importate ${n.mobilities} mobilità e ${n.expenses} spese`); render(); }
    catch (e) { alert('File di backup non valido: ' + e.message); }
  };
}

// ---------- Mobilità: modulo ----------
async function mobilityForm(id) {
  const m = id ? await db.mobilities.get(id) : { name: '', destination: '', startDate: today(), endDate: today(), currency: 'EUR', participants: '', projectCode: '', budgets: {} };
  if (!m) return (location.hash = '#/');
  app.innerHTML = `
    <form class="card form" id="f">
      <h1>${id ? 'Modifica mobilità' : 'Nuova mobilità'}</h1>
      <label>Nome <input name="name" required value="${esc(m.name)}" placeholder="es. Job shadowing Cracovia"></label>
      <label>Codice progetto (facoltativo) <input name="projectCode" value="${esc(m.projectCode)}" placeholder="es. 2026-1-IT02-KA121-SCH-000..."></label>
      <label>Destinazione <input name="destination" value="${esc(m.destination)}" placeholder="Città, Paese"></label>
      <div class="grid2">
        <label>Dal <input type="date" name="startDate" required value="${esc(m.startDate)}"></label>
        <label>Al <input type="date" name="endDate" required value="${esc(m.endDate)}"></label>
      </div>
      <label>Valuta del paese di destinazione
        <select name="currency">${CURRENCIES.map((c) => `<option ${c === m.currency ? 'selected' : ''}>${c}</option>`).join('')}</select>
      </label>
      <label>Partecipanti (uno per riga)
        <textarea name="participants" rows="3" placeholder="Mario Rossi (accompagnatore)&#10;...">${esc(m.participants)}</textarea>
      </label>
      <h2>Budget per voce (€)</h2>
      <p class="small muted">Lascia vuote le voci che non ti riguardano.</p>
      ${CATEGORIES.map((c) => `<label>${esc(c.label)}
        <input inputmode="decimal" name="b_${c.id}" value="${m.budgets?.[c.id] ? String(m.budgets[c.id]).replace('.', ',') : ''}" placeholder="0,00"></label>`).join('')}
      <div class="total-line">Budget totale: <strong id="btot"></strong></div>
      <div class="btns">
        <button class="btn primary" type="submit">Salva</button>
        <a class="btn" href="${id ? `#/m/${id}` : '#/'}">Annulla</a>
        ${id ? '<button class="btn danger" type="button" id="del">Elimina</button>' : ''}
      </div>
    </form>`;
  const f = document.getElementById('f');
  const readBudgets = () => Object.fromEntries(CATEGORIES.map((c) => [c.id, round2(parseAmount(f[`b_${c.id}`].value) || 0)]));
  const upd = () => (document.getElementById('btot').textContent = eur(Object.values(readBudgets()).reduce((a, b) => a + b, 0)));
  f.addEventListener('input', upd); upd();
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    if (f.endDate.value < f.startDate.value) return alert('La data di fine è precedente a quella di inizio.');
    const data = {
      name: f.name.value.trim(), projectCode: f.projectCode.value.trim(), destination: f.destination.value.trim(),
      startDate: f.startDate.value, endDate: f.endDate.value, currency: f.currency.value,
      participants: f.participants.value.trim(), budgets: readBudgets()
    };
    const newId = id ? (await db.mobilities.update(id, data), id) : await db.mobilities.add({ ...data, createdAt: Date.now() });
    requestPersistence();
    location.hash = `#/m/${newId}`;
  };
  if (id) document.getElementById('del').onclick = async () => {
    const n = await db.expenses.where('mobilityId').equals(id).count();
    if (!confirm(`Eliminare la mobilità "${m.name}" e le sue ${n} spese? L'operazione non si può annullare.`)) return;
    await db.transaction('rw', db.mobilities, db.expenses, async () => {
      await db.expenses.where('mobilityId').equals(id).delete();
      await db.mobilities.delete(id);
    });
    location.hash = '#/';
  };
}

// ---------- Mobilità: cruscotto ----------
async function mobilityView(id) {
  const m = await db.mobilities.get(id);
  if (!m) return (location.hash = '#/');
  const s = await summary(m);
  const exps = s.expenses.sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id) || b.id - a.id);
  const toVerify = exps.filter((e) => !e.verified).length;
  app.innerHTML = `
    <section class="card">
      <div class="row"><h1>${esc(m.name)}</h1><a class="link" href="#/m/${id}/edit">Modifica</a></div>
      <div class="muted small">${esc(m.destination)} · ${fmtDate(m.startDate)} – ${fmtDate(m.endDate)}</div>
      <div class="kpis">
        <div><span>Budget</span><strong>${eur(s.budget)}</strong></div>
        <div><span>Speso</span><strong>${eur(s.spent)}</strong></div>
        <div><span>Residuo</span><strong class="${s.left < 0 ? 'neg' : 'pos'}">${eur(s.left)}</strong></div>
      </div>
      ${bar(s.spent, s.budget)}
    </section>
    <div class="actions">
      <a class="btn primary big" href="#/m/${id}/e/new?scan">📷 Fotografa scontrino</a>
      <a class="btn big" href="#/m/${id}/e/new">✍️ Inserisci a mano</a>
    </div>
    <section class="card">
      <h2>Per voce</h2>
      ${CATEGORIES.filter((c) => s.byCat[c.id].budget || s.byCat[c.id].spent).map((c) => {
        const v = s.byCat[c.id];
        return `<div class="cat"><div class="row small"><span>${esc(c.label)}</span>
          <span>${eur(v.spent)} / ${eur(v.budget)}</span></div>${bar(v.spent, v.budget)}
          ${v.budget && v.spent > v.budget ? `<div class="small neg">Sforamento di ${eur(v.spent - v.budget)}</div>` : ''}</div>`;
      }).join('') || '<p class="muted small">Nessun budget inserito.</p>'}
    </section>
    <section class="card">
      <div class="row"><h2>Spese (${exps.length})</h2>${toVerify ? `<span class="badge warn">${toVerify} da verificare</span>` : ''}</div>
      ${exps.length ? `<ul class="list">${exps.map((e) => `
        <li><a href="#/e/${e.id}">
          ${e.photo ? `<img src="${objUrl(e.photo)}" alt="">` : '<div class="nophoto">—</div>'}
          <div class="grow"><strong>${esc(e.merchant || catLabel(e.category))}</strong>
            <div class="small muted">${fmtDate(e.date)} · ${esc(catLabel(e.category))}${e.verified ? '' : ' · <span class="neg">da verificare</span>'}</div></div>
          <div class="amt">${eur(e.amountEur)}${e.currency !== 'EUR' ? `<div class="small muted">${money(e.amountOrig, e.currency)}</div>` : ''}</div>
        </a></li>`).join('')}</ul>` : '<p class="muted small">Nessuna spesa registrata.</p>'}
    </section>
    <section class="card">
      <h2>Report finale</h2>
      <div class="btns">
        <a class="btn" href="#/m/${id}/report">Apri report (stampa / PDF)</a>
        <button class="btn" id="csv">Esporta Excel (CSV)</button>
      </div>
    </section>`;
  document.getElementById('csv').onclick = () => exportCsv(m, s.expenses);
}

// ---------- Spesa: modulo con lettura scontrino ----------
async function expenseForm(mobilityId, expenseId, scan) {
  const e = expenseId ? await db.expenses.get(expenseId) : null;
  if (expenseId && !e) return (location.hash = '#/');
  const m = await db.mobilities.get(e ? e.mobilityId : mobilityId);
  if (!m) return (location.hash = '#/');
  const participants = (m.participants || '').split('\n').map((p) => p.trim()).filter(Boolean);
  const cur = e?.currency || m.currency || 'EUR';
  const st = { photo: e?.photo || null, photoHash: e?.photoHash || null, ocrText: e?.ocrText || '' };

  app.innerHTML = `
    <form class="card form" id="f">
      <h1>${e ? 'Spesa' : 'Nuova spesa'}</h1>
      <div class="photo-box" id="pbox">
        ${st.photo ? `<img id="pimg" src="${objUrl(st.photo)}" alt="Scontrino">` : '<div class="muted small" id="pimg-ph">Nessuna foto</div>'}
        <div class="btns">
          <label class="btn">📷 ${st.photo ? 'Cambia foto' : 'Fotografa'}<input type="file" id="cam" accept="image/*" capture="environment" hidden></label>
          <label class="btn">🖼️ Dalla galleria<input type="file" id="gal" accept="image/*" hidden></label>
          ${st.photo ? '<button type="button" class="btn" id="ocr-again">🔍 Rileggi</button>' : ''}
        </div>
        <div id="ocr-status" class="small muted"></div>
      </div>
      <div id="dup" class="alert" hidden></div>
      <div class="grid2">
        <label>Importo <input name="amountOrig" inputmode="decimal" required value="${e ? String(e.amountOrig).replace('.', ',') : ''}" placeholder="0,00"></label>
        <label>Valuta <select name="currency">${CURRENCIES.map((c) => `<option ${c === cur ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      </div>
      <div id="fx" class="grid2">
        <label>Cambio (1 € = …) <input name="rate" inputmode="decimal" value="${e?.rate && e.currency !== 'EUR' ? String(e.rate).replace('.', ',') : ''}"></label>
        <div><button type="button" class="btn small-btn" id="getrate">Tasso BCE del giorno</button></div>
      </div>
      <div class="total-line">Importo in euro: <strong id="eurval">—</strong></div>
      <label>Data <input type="date" name="date" required value="${esc(e?.date || today())}"></label>
      <label>Voce di spesa <select name="category">${CATEGORIES.map((c) => `<option value="${c.id}" ${c.id === (e?.category || 'supporto_individuale') ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select></label>
      <label>Esercente / descrizione <input name="merchant" value="${esc(e?.merchant || '')}" placeholder="es. Ristorante, Hotel, Biglietti metro"></label>
      <label>Pagato con <select name="payment">${PAYMENTS.map((p) => `<option value="${p.id}" ${p.id === (e?.payment || 'contanti') ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}</select></label>
      <label>Chi ha pagato
        <input name="paidBy" list="plist" value="${esc(e?.paidBy || '')}" placeholder="Nome di chi ha anticipato la spesa">
        <datalist id="plist">${participants.map((p) => `<option value="${esc(p)}">`).join('')}</datalist>
      </label>
      <label>Note <textarea name="note" rows="2">${esc(e?.note || '')}</textarea></label>
      <label class="check"><input type="checkbox" name="verified" ${e?.verified || !e ? 'checked' : ''}> Ho controllato importo, data e valuta</label>
      <div class="btns">
        <button class="btn primary" type="submit">Salva spesa</button>
        <a class="btn" href="#/m/${m.id}">Annulla</a>
        ${e ? '<button class="btn danger" type="button" id="del">Elimina</button>' : ''}
      </div>
    </form>`;

  const f = document.getElementById('f');
  const status = document.getElementById('ocr-status');
  const getRate = () => (f.currency.value === 'EUR' ? 1 : parseAmount(f.rate.value));
  const calc = () => {
    const amt = parseAmount(f.amountOrig.value), rate = getRate();
    document.getElementById('fx').hidden = f.currency.value === 'EUR';
    const v = amt > 0 && rate > 0 ? round2(amt / rate) : NaN;
    document.getElementById('eurval').textContent = isNaN(v) ? '—' : eur(v);
    return v;
  };
  f.addEventListener('input', calc); f.addEventListener('change', calc); calc();

  const loadRate = async (silent) => {
    if (f.currency.value === 'EUR') return;
    try {
      const r = await fetchEcbRate(f.currency.value, f.date.value);
      f.rate.value = String(r).replace('.', ','); calc();
      if (!silent) toast(`Tasso BCE: 1 € = ${r} ${f.currency.value}`);
    } catch { if (!silent) toast('Tasso non disponibile (sei offline?). Inseriscilo a mano.'); }
  };
  document.getElementById('getrate').onclick = () => loadRate(false);
  f.currency.addEventListener('change', () => { f.rate.value = ''; calc(); loadRate(true); });
  if (!e && cur !== 'EUR') loadRate(true);

  const checkDup = async () => {
    const box = document.getElementById('dup');
    const amt = parseAmount(f.amountOrig.value);
    const others = (await db.expenses.where('mobilityId').equals(m.id).toArray()).filter((x) => x.id !== e?.id);
    const d = others.find((x) => (st.photoHash && x.photoHash === st.photoHash) ||
      (x.date === f.date.value && Math.abs(x.amountOrig - amt) < 0.005 && x.currency === f.currency.value));
    box.hidden = !d;
    if (d) box.innerHTML = `⚠️ Possibile doppione: esiste già una spesa di ${money(d.amountOrig, d.currency)} del ${fmtDate(d.date)}${d.merchant ? ` (${esc(d.merchant)})` : ''}${d.photoHash === st.photoHash && st.photoHash ? ', con la stessa foto' : ''}.`;
    return d;
  };
  f.amountOrig.addEventListener('change', checkDup); f.date.addEventListener('change', checkDup);

  const runOcr = async () => {
    if (!st.photo) return;
    status.textContent = 'Lettura dello scontrino in corso… (la prima volta può richiedere un minuto)';
    try {
      const { readReceipt } = await import('./ocr.js');
      const r = await readReceipt(st.photo, (p) => {
        if (p.status === 'recognizing text') status.textContent = `Lettura dello scontrino… ${Math.round(p.progress * 100)}%`;
        else if (p.status?.includes('loading')) status.textContent = 'Preparazione del lettore (solo la prima volta)…';
      });
      st.ocrText = r.text;
      const found = [];
      if (r.total) { f.amountOrig.value = String(r.total).replace('.', ','); found.push('importo'); }
      if (r.date) { f.date.value = r.date; found.push('data'); }
      if (r.currency && r.currency !== f.currency.value) { f.currency.value = r.currency; f.rate.value = ''; loadRate(true); found.push('valuta'); }
      if (r.merchant && !f.merchant.value) { f.merchant.value = r.merchant; found.push('esercente'); }
      f.verified.checked = false;
      calc(); checkDup();
      status.innerHTML = found.length
        ? `✅ Letti: ${found.join(', ')}. <strong>Controlla i valori</strong> prima di salvare.`
        : '⚠️ Non sono riuscito a leggere i dati. Inseriscili a mano: la foto resta archiviata.';
    } catch (err) {
      console.error(err);
      status.textContent = '⚠️ Lettura non riuscita (al primo uso serve la connessione). Inserisci i dati a mano: la foto resta archiviata.';
    }
  };

  const onFile = async (ev) => {
    const file = ev.target.files[0]; if (!file) return;
    status.textContent = 'Elaboro la foto…';
    st.photo = await compressImage(file);
    st.photoHash = await sha256(st.photo);
    const box = document.getElementById('pbox');
    const old = box.querySelector('#pimg, #pimg-ph');
    const img = document.createElement('img'); img.id = 'pimg'; img.alt = 'Scontrino'; img.src = objUrl(st.photo);
    old.replaceWith(img);
    await checkDup();
    runOcr();
  };
  document.getElementById('cam').onchange = onFile;
  document.getElementById('gal').onchange = onFile;
  document.getElementById('ocr-again')?.addEventListener('click', runOcr);
  if (scan && !e) setTimeout(() => document.getElementById('cam').click(), 50);

  f.onsubmit = async (ev) => {
    ev.preventDefault();
    const amt = round2(parseAmount(f.amountOrig.value)), eurV = calc();
    if (!(amt > 0)) return alert('Inserisci un importo valido.');
    if (!(eurV > 0)) return alert('Inserisci il tasso di cambio (1 € = quante unità della valuta).');
    if (f.date.value < m.startDate || f.date.value > m.endDate) {
      if (!confirm(`La data ${fmtDate(f.date.value)} è fuori dal periodo della mobilità (${fmtDate(m.startDate)} – ${fmtDate(m.endDate)}). Salvare comunque?`)) return;
    }
    if (!e && (await checkDup()) && !confirm('Sembra un doppione di una spesa già registrata. Salvare comunque?')) return;
    const data = {
      mobilityId: m.id, date: f.date.value, amountOrig: amt, currency: f.currency.value, rate: getRate(), amountEur: eurV,
      category: f.category.value, merchant: f.merchant.value.trim(), payment: f.payment.value, paidBy: f.paidBy.value.trim(),
      note: f.note.value.trim(), verified: f.verified.checked, photo: st.photo, photoHash: st.photoHash, ocrText: st.ocrText
    };
    if (e) await db.expenses.update(e.id, data); else await db.expenses.add({ ...data, createdAt: Date.now() });
    requestPersistence();
    toast('Spesa salvata');
    location.hash = `#/m/${m.id}`;
  };
  if (e) document.getElementById('del').onclick = async () => {
    if (!confirm('Eliminare questa spesa e la sua foto?')) return;
    await db.expenses.delete(e.id);
    location.hash = `#/m/${m.id}`;
  };
}

// ---------- Report ----------
async function reportView(id) {
  const m = await db.mobilities.get(id);
  if (!m) return (location.hash = '#/');
  const s = await summary(m);
  document.body.classList.add('report-mode');
  app.innerHTML = renderReport(m, s, objUrl);
  document.getElementById('print').onclick = () => window.print();
}

render();
