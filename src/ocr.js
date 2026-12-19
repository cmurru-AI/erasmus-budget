import { parseReceipt } from './receipt-parser.js';

// Lettura dello scontrino SUL DISPOSITIVO (Tesseract.js): la foto non viene inviata a nessun server.
// Al primo utilizzo scarica il motore e le lingue (alcuni MB), poi restano in cache.
let workerPromise = null;
async function getWorker(onProgress) {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker } = await import('tesseract.js');
      return createWorker(['eng', 'ita', 'deu', 'fra', 'spa', 'pol'], 1, {
        logger: (m) => onProgress?.(m)
      });
    })();
    workerPromise.catch(() => { workerPromise = null; });
  }
  return workerPromise;
}

export async function readReceipt(blob, onProgress) {
  const worker = await getWorker(onProgress);
  const { data } = await worker.recognize(blob);
  return { ...parseReceipt(data.text || ''), text: data.text || '' };
}
