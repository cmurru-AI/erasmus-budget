export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const eurFmt = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always' });
export const eur = (n) => eurFmt.format(Number(n) || 0);
export const money = (n, cur) => {
  try { return new Intl.NumberFormat('it-IT', { style: 'currency', currency: cur }).format(Number(n) || 0); }
  catch { return `${(Number(n) || 0).toFixed(2)} ${cur}`; }
};
export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
export const fmtDate = (iso) => (iso ? new Date(iso + 'T00:00:00').toLocaleDateString('it-IT') : '');
export const today = () => new Date().toISOString().slice(0, 10);

// Accetta "12,50", "12.50", "1.234,56", "1,234.56", "1 234,56"
export function parseAmount(raw) {
  if (raw == null) return NaN;
  let s = String(raw).replace(/[^\d.,\-]/g, '');
  if (!s) return NaN;
  const lastComma = s.lastIndexOf(','), lastDot = s.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    const dec = lastComma > lastDot ? ',' : '.';
    const thou = dec === ',' ? '.' : ',';
    s = s.split(thou).join('').replace(dec, '.');
  } else if (lastComma > -1) {
    // una sola virgola = decimali (uso europeo); più virgole = separatori delle migliaia
    s = s.match(/,/g).length > 1 ? s.split(',').join('') : s.replace(',', '.');
  } else if (lastDot > -1 && s.match(/\./g).length > 1) {
    s = s.split('.').join('');
  }
  return parseFloat(s);
}

export function toast(msg, ms = 2600) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), ms);
}

export function download(filename, content, type) {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

export const blobToDataURL = (blob) =>
  new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });

export const dataURLToBlob = async (url) => (await fetch(url)).blob();

export async function sha256(blob) {
  if (!crypto?.subtle) return null;
  const buf = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
