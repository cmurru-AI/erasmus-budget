import Dexie from 'dexie';

// Tutti i dati restano nel dispositivo (IndexedDB del browser).
export const db = new Dexie('erasmus-budget');
db.version(1).stores({
  mobilities: '++id, startDate',
  expenses: '++id, mobilityId, date, photoHash'
});

export const CATEGORIES = [
  { id: 'viaggio', label: 'Viaggio' },
  { id: 'supporto_individuale', label: 'Supporto individuale (vitto, alloggio, trasporti locali)' },
  { id: 'supporto_organizzativo', label: 'Supporto organizzativo' },
  { id: 'inclusione', label: "Supporto all'inclusione" },
  { id: 'costi_eccezionali', label: 'Costi eccezionali' },
  { id: 'tasse_corsi', label: 'Tasse di iscrizione ai corsi' },
  { id: 'altro', label: 'Altro' }
];

export const PAYMENTS = [
  { id: 'contanti', label: 'Contanti' },
  { id: 'carta_ente', label: "Carta dell'ente / della scuola" },
  { id: 'carta_personale', label: 'Carta personale' },
  { id: 'bonifico', label: 'Bonifico' },
  { id: 'altro', label: 'Altro' }
];

export const CURRENCIES = ['EUR', 'PLN', 'CZK', 'HUF', 'RON', 'BGN', 'SEK', 'DKK', 'NOK', 'ISK', 'CHF', 'GBP', 'TRY', 'RSD', 'MKD', 'USD'];

export const catLabel = (id) => CATEGORIES.find((c) => c.id === id)?.label ?? id;
export const payLabel = (id) => PAYMENTS.find((p) => p.id === id)?.label ?? id;

export async function requestPersistence() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch { /* non supportato: nessun problema */ }
}
