// Parses Shopee / TikTok / Lazada pick lists (PDF text or OCR text) into SKU + qty rows.
export interface PickItem {
  sku: string;
  name: string;
  qty: number;
  orders: string[];
}

const SKU = /^\d{8,13}$/;
const QTY = /^\d{1,4}$/;
const ORDER = /^(?=.*\d)(?:[0-9A-Z]{14,20})$/;
const UNIT = /^(kg|kg\.|g|g\.|ml|l|กก\.?|กรัม|ซอง|กระป๋อง)$/i;

export function parsePicklist(text: string): PickItem[] {
  const items = new Map<string, PickItem>();
  let last: PickItem | null = null;

  // PDF fonts sometimes map Thai tone marks to private-use glyphs.
  for (const line of text.replace(/[\uE000-\uF8FF]/g, '').split(/\r?\n/)) {
    const t = line.trim().split(/\s+/).filter(Boolean);
    let si = -1;
    t.forEach((w, i) => {
      if (SKU.test(w)) si = i;
    });

    if (si < 0) {
      // Continuation line: extra order numbers belong to the previous SKU.
      const o = t.find((w) => ORDER.test(w));
      if (o && last && !last.orders.includes(o)) last.orders.push(o);
      continue;
    }

    const after = t.slice(si + 1);
    const oi = after.findIndex((w) => ORDER.test(w));
    let qty = NaN;
    if (oi >= 0) {
      // TikTok/Lazada: "<order> <qty>", Shopee: "<qty> <order>"
      if (QTY.test(after[oi + 1] ?? '')) qty = +after[oi + 1];
      else if (oi > 0 && QTY.test(after[oi - 1])) qty = +after[oi - 1];
    }
    if (isNaN(qty)) {
      const qi = after.findIndex((w, i) => QTY.test(w) && !UNIT.test(after[i + 1] ?? ''));
      if (qi >= 0) qty = +after[qi];
    }
    if (isNaN(qty) || qty <= 0) continue;

    let lead = 0;
    while (lead < si && /^\d+$/.test(t[lead])) lead++;
    let name = t.slice(lead, si).join(' ');
    if (!name) name = after.slice(0, oi >= 0 ? oi : undefined).filter((w) => !QTY.test(w)).join(' ');

    const sku = t[si];
    const order = oi >= 0 ? after[oi] : undefined;
    const prev = items.get(sku);
    if (prev) {
      prev.qty += qty;
      if (order && !prev.orders.includes(order)) prev.orders.push(order);
      last = prev;
    } else {
      last = { sku, name: name.slice(0, 80), qty, orders: order ? [order] : [] };
      items.set(sku, last);
    }
  }
  return [...items.values()];
}

/** Rebuilds visual lines from pdf.js text items (grouped by baseline y). */
export function pdfItemsToText(items: { str: string; transform: number[] }[]): string {
  const rows = new Map<number, { x: number; s: string }[]>();
  for (const it of items) {
    if (!it.str.trim()) continue;
    const y = Math.round(it.transform[5] / 3) * 3;
    if (!rows.has(y)) rows.set(y, []);
    rows.get(y)!.push({ x: it.transform[4], s: it.str });
  }
  return [...rows.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([, r]) => r.sort((a, b) => a.x - b.x).map((c) => c.s).join('  '))
    .join('\n');
}

export async function readPdf(file: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const pages: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const content = await (await doc.getPage(p)).getTextContent();
    pages.push(pdfItemsToText(content.items as { str: string; transform: number[] }[]));
  }
  return pages.join('\n');
}

export async function readImage(image: Blob, onProgress?: (p: number) => void): Promise<string> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng', 1, {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') onProgress?.(m.progress);
    },
  });
  try {
    const { data } = await worker.recognize(image);
    return data.text;
  } finally {
    await worker.terminate();
  }
}
