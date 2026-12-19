// Tassi di cambio BCE (fonte: Frankfurter, dati della Banca Centrale Europea).
// Convenzione: rate = quante unità di valuta locale valgono 1 euro (es. 1 EUR = 4,30 PLN).
export async function fetchEcbRate(currency, date) {
  if (currency === 'EUR') return 1;
  const d = date && date <= new Date().toISOString().slice(0, 10) ? date : 'latest';
  const res = await fetch(`https://api.frankfurter.dev/v1/${d}?base=EUR&symbols=${currency}`);
  if (!res.ok) throw new Error('Tasso non disponibile');
  const json = await res.json();
  const r = json?.rates?.[currency];
  if (!r) throw new Error('Valuta non disponibile');
  return r;
}
