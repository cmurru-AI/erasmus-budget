import { CATEGORIES, catLabel, payLabel } from './db.js';
import { esc, eur, money, fmtDate, download } from './util.js';

const sortExp = (list) => [...list].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);

export function renderReport(m, s, objUrl) {
  const exps = sortExp(s.expenses);
  const withPhoto = exps.map((e, i) => ({ ...e, n: i + 1 })).filter((e) => e.photo);
  const byPerson = {};
  for (const e of exps) if (e.paidBy) byPerson[e.paidBy] = (byPerson[e.paidBy] || 0) + e.amountEur;
  const unverified = exps.filter((e) => !e.verified).length;

  return `
  <div class="no-print report-bar">
    <a class="btn" href="#/m/${m.id}">← Indietro</a>
    <button class="btn primary" id="print">Stampa / Salva PDF</button>
  </div>
  ${unverified ? `<div class="alert no-print">⚠️ ${unverified} spese non sono ancora state verificate.</div>` : ''}
  <article class="report">
    <h1>Rendiconto spese – ${esc(m.name)}</h1>
    <table class="meta">
      ${m.projectCode ? `<tr><th>Codice progetto</th><td>${esc(m.projectCode)}</td></tr>` : ''}
      <tr><th>Destinazione</th><td>${esc(m.destination)}</td></tr>
      <tr><th>Periodo</th><td>${fmtDate(m.startDate)} – ${fmtDate(m.endDate)}</td></tr>
      ${m.participants ? `<tr><th>Partecipanti</th><td>${esc(m.participants).replace(/\n/g, '<br>')}</td></tr>` : ''}
      <tr><th>Data del rendiconto</th><td>${new Date().toLocaleDateString('it-IT')}</td></tr>
    </table>

    <h2>Riepilogo per voce</h2>
    <table class="tbl">
      <thead><tr><th>Voce</th><th class="r">Budget</th><th class="r">Speso</th><th class="r">Residuo</th></tr></thead>
      <tbody>${CATEGORIES.filter((c) => s.byCat[c.id].budget || s.byCat[c.id].spent).map((c) => {
        const v = s.byCat[c.id];
        return `<tr><td>${esc(c.label)}</td><td class="r">${eur(v.budget)}</td><td class="r">${eur(v.spent)}</td><td class="r ${v.budget - v.spent < 0 ? 'neg' : ''}">${eur(v.budget - v.spent)}</td></tr>`;
      }).join('')}</tbody>
      <tfoot><tr><th>Totale</th><th class="r">${eur(s.budget)}</th><th class="r">${eur(s.spent)}</th><th class="r ${s.left < 0 ? 'neg' : ''}">${eur(s.left)}</th></tr></tfoot>
    </table>

    ${Object.keys(byPerson).length ? `<h2>Spese anticipate per persona</h2>
    <table class="tbl"><tbody>${Object.entries(byPerson).map(([p, v]) => `<tr><td>${esc(p)}</td><td class="r">${eur(v)}</td></tr>`).join('')}</tbody></table>` : ''}

    <h2>Elenco delle spese</h2>
    <div class="scroll"><table class="tbl small">
      <thead><tr><th>All.</th><th>Data</th><th>Descrizione</th><th>Voce</th><th>Pagamento</th><th class="r">Importo</th><th class="r">Cambio</th><th class="r">Euro</th></tr></thead>
      <tbody>${exps.map((e, i) => `<tr>
        <td>${e.photo ? i + 1 : `${i + 1}*`}</td><td>${fmtDate(e.date)}</td>
        <td>${esc(e.merchant)}${e.paidBy ? `<br><span class="muted">pagato da ${esc(e.paidBy)}</span>` : ''}${e.note ? `<br><span class="muted">${esc(e.note)}</span>` : ''}</td>
        <td>${esc(catLabel(e.category))}</td><td>${esc(payLabel(e.payment))}</td>
        <td class="r">${money(e.amountOrig, e.currency)}</td><td class="r">${e.currency === 'EUR' ? '' : String(e.rate).replace('.', ',')}</td><td class="r">${eur(e.amountEur)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><th colspan="7">Totale</th><th class="r">${eur(s.spent)}</th></tr></tfoot>
    </table></div>
    <p class="small muted">* spesa senza giustificativo fotografico. Cambio espresso come 1 € = unità di valuta locale.</p>

    <div class="sign">
      <div>Luogo e data<br><br>______________________</div>
      <div>Firma del responsabile<br><br>______________________</div>
    </div>

    ${withPhoto.length ? `<h2 class="page-break">Allegati – giustificativi</h2>
    <div class="annexes">${withPhoto.map((e) => `<figure>
      <img src="${objUrl(e.photo)}" alt="Allegato ${e.n}">
      <figcaption><strong>All. ${e.n}</strong> – ${fmtDate(e.date)} – ${esc(e.merchant)} – ${money(e.amountOrig, e.currency)}</figcaption>
    </figure>`).join('')}</div>` : ''}
  </article>`;
}

export function exportCsv(m, expenses) {
  const exps = sortExp(expenses);
  const num = (n) => String(n ?? '').replace('.', ',');
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['Allegato', 'Data', 'Esercente/descrizione', 'Voce', 'Pagamento', 'Pagato da', 'Importo', 'Valuta', 'Cambio (1 EUR =)', 'Importo EUR', 'Verificata', 'Note']];
  exps.forEach((e, i) => rows.push([i + 1, e.date, e.merchant, catLabel(e.category), payLabel(e.payment), e.paidBy, num(e.amountOrig), e.currency, num(e.rate), num(e.amountEur), e.verified ? 'sì' : 'no', e.note]));
  const csv = '\ufeff' + rows.map((r) => r.map(q).join(';')).join('\r\n');
  const safe = m.name.replace(/[^\w\-]+/g, '_').slice(0, 40);
  download(`spese_${safe}.csv`, csv, 'text/csv;charset=utf-8');
}
