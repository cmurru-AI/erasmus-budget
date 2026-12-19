import { db } from './db.js';
import { blobToDataURL, dataURLToBlob, download } from './util.js';

// Backup completo (dati + foto) in un unico file JSON.
export async function exportBackup() {
  const mobilities = await db.mobilities.toArray();
  const expenses = await Promise.all((await db.expenses.toArray()).map(async (e) => ({
    ...e, photo: e.photo ? await blobToDataURL(e.photo) : null
  })));
  const data = { app: 'erasmus-budget', version: 1, exportedAt: new Date().toISOString(), mobilities, expenses };
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  download(`erasmus-budget-backup-${stamp}.json`, JSON.stringify(data), 'application/json');
}

// L'importazione AGGIUNGE i dati (non cancella quelli presenti): utile anche per unire
// le spese registrate da più accompagnatori sui loro telefoni.
export async function importBackup(file) {
  const data = JSON.parse(await file.text());
  if (data.app !== 'erasmus-budget' || !Array.isArray(data.mobilities)) throw new Error('formato non riconosciuto');
  let nm = 0, ne = 0;
  await db.transaction('rw', db.mobilities, db.expenses, async () => {
    for (const m of data.mobilities) {
      const { id: oldId, ...rest } = m;
      const newId = await db.mobilities.add(rest);
      nm++;
      for (const e of data.expenses.filter((x) => x.mobilityId === oldId)) {
        const { id, ...er } = e;
        await db.expenses.add({ ...er, mobilityId: newId, photo: er.photo ? await dataURLToBlob(er.photo) : null });
        ne++;
      }
    }
  });
  return { mobilities: nm, expenses: ne };
}
