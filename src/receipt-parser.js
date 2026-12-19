import { parseAmount } from './util.js';

// Parole che indicano il totale, in varie lingue europee
const TOTAL_WORDS = [
  'totale complessivo', 'totale euro', 'totale', 'importo pagato', 'da pagare', 'pagato',
  'grand total', 'total due', 'amount due', 'total to pay', 'total',
  'gesamtbetrag', 'gesamt', 'summe', 'zu zahlen', 'betrag',
  'à payer', 'a payer', 'montant', 'net à payer',
  'importe', 'total a pagar',
  'razem', 'suma', 'do zapłaty', 'do zaplaty',
  'celkem', 'k úhradě', 'spolu',
  'összesen', 'fizetendő',
  'totaal', 'te betalen',
  'summa', 'att betala', 'i alt', 'yhteensä',
  'общо', 'sumă', 'suma totala', 'toplam', 'ukupno', 'skupaj', 'kokku', 'iš viso', 'kopā'
];
const EXCLUDE_WORDS = ['subtotal', 'subtotale', 'zwischensumme', 'sous-total', 'iva', 'vat', 'mwst', 'tva', 'ptu', 'dph', 'áfa', 'moms', 'resto', 'change', 'rückgeld', 'contanti', 'cash', 'sconto', 'discount'];

const CURRENCY_HINTS = [
  [/zł|\bpln\b/i, 'PLN'], [/kč|\bczk\b/i, 'CZK'], [/\bft\b|\bhuf\b/i, 'HUF'], [/\blei\b|\bron\b/i, 'RON'],
  [/лв|\bbgn\b/i, 'BGN'], [/\bsek\b/i, 'SEK'], [/\bdkk\b/i, 'DKK'], [/\bnok\b/i, 'NOK'], [/\bisk\b/i, 'ISK'],
  [/\bchf\b/i, 'CHF'], [/£|\bgbp\b/i, 'GBP'], [/₺|\btry\b|\btl\b/i, 'TRY'], [/\brsd\b|\bdin\b/i, 'RSD'],
  [/\bden\b|\bmkd\b/i, 'MKD'], [/\$|\busd\b/i, 'USD'], [/€|\beur\b|\beuro\b/i, 'EUR']
];

const AMOUNT_RE = /(\d{1,3}(?:[ .,]\d{3})+[.,]\d{2}|\d+[.,]\d{2})(?!\d)/g;

function amountsIn(line) {
  return [...line.matchAll(AMOUNT_RE)].map((m) => parseAmount(m[1].replace(/ /g, ''))).filter((n) => n > 0 && n < 100000);
}

export function parseReceipt(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const low = lines.map((l) => l.toLowerCase());
  const result = { total: null, date: null, currency: null, merchant: null, confidence: 'bassa' };

  // Totale: riga con parola chiave (la più "forte" e più in basso), escludendo subtotali e IVA
  let best = null;
  low.forEach((l, i) => {
    if (EXCLUDE_WORDS.some((w) => l.includes(w)) && !/totale complessivo|grand total/.test(l)) return;
    const rank = TOTAL_WORDS.findIndex((w) => l.includes(w));
    if (rank === -1) return;
    let nums = amountsIn(lines[i]);
    if (!nums.length && lines[i + 1]) nums = amountsIn(lines[i + 1]);
    if (!nums.length) return;
    const cand = { value: nums[nums.length - 1], rank, i };
    if (!best || cand.rank < best.rank || (cand.rank === best.rank && cand.i > best.i)) best = cand;
  });
  if (best) { result.total = best.value; result.confidence = 'media'; }
  else {
    const all = lines.flatMap(amountsIn);
    if (all.length) result.total = Math.max(...all);
  }

  // Data
  for (const l of lines) {
    let m = l.match(/\b(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})\b/);
    if (m) {
      let [, d, mo, y] = m; y = y.length === 2 ? '20' + y : y;
      if (+d <= 31 && +mo <= 12) { result.date = `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`; break; }
    }
    m = l.match(/\b(20\d{2})[./-](\d{1,2})[./-](\d{1,2})\b/);
    if (m) { result.date = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`; break; }
  }

  // Valuta
  for (const [re, cur] of CURRENCY_HINTS) if (re.test(text)) { result.currency = cur; break; }

  // Esercente: prima riga "sensata" in alto
  result.merchant = lines.slice(0, 5).find((l) => /[a-zà-ž]{3,}/i.test(l) && !/^\d/.test(l))?.slice(0, 60) ?? null;
  return result;
}
