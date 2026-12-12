import { useEffect, useState } from 'react';

/**
 * The colour of a product's package, taken from its photo: the most common strongly coloured hue
 * (white / grey / black are ignored). Used to tint the whole stock card (pink box → pink card, green → green).
 * Computed in the browser once per picture and remembered (memory + localStorage). Pictures that do not allow it (CORS) give null.
 */
const LS = 'aap:packcolor:v5';
const memo = new Map<string, string | null>();
let loaded = false;
const load = () => {
  if (loaded) return; loaded = true;
  try { for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem(LS) || '{}') as Record<string, string>)) memo.set(k, v || null); } catch { /* none */ }
};
let saveT = 0;
const save = () => {
  window.clearTimeout(saveT);
  saveT = window.setTimeout(() => { try { localStorage.setItem(LS, JSON.stringify(Object.fromEntries([...memo].filter(([, v]) => v)))); } catch { /* full */ } }, 1500);
};

/**
 * Listing pictures usually have a coloured banner/frame around the pack (e.g. orange). That frame touches the picture's border,
 * so it is found by flood-filling from the border over pixels of the same hue and thrown away. Whatever colour is left inside
 * (the bag / can / label) is the pack colour, even when it is the same hue as the frame (an orange bag on an orange banner).
 * Pictures with no frame (a plain product photo) use the whole picture, white background ignored.
 */
function dominant(img: HTMLImageElement): string | null {
  const S = 72, N = 36, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d', { willReadFrequently: true }); if (!x) return null;
  x.drawImage(img, 0, 0, S, S);
  let d: Uint8ClampedArray;
  try { d = x.getImageData(0, 0, S, S).data; } catch { return null; } // picture from another site without CORS
  const hue = new Float32Array(S * S), col = new Uint8Array(S * S); // col: 1 = coloured pixel (not white / grey / black / transparent)
  for (let p = 0; p < S * S; p++) {
    const i = p * 4, r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255, mx = Math.max(r, g, b), df = mx - Math.min(r, g, b);
    if (d[i + 3] < 128 || mx < 0.25 || !mx || df / mx < 0.3) continue;
    col[p] = 1;
    hue[p] = (df === 0 ? 0 : mx === r ? ((g - b) / df + 6) % 6 : mx === g ? (b - r) / df + 2 : (r - g) / df + 4) * 60;
  }
  const m = Math.max(2, Math.round(S * 0.05)), onEdge = (p: number) => { const px = p % S, py = (p / S) | 0; return px < m || px >= S - m || py < m || py >= S - m; };
  const edge: number[] = []; for (let p = 0; p < S * S; p++) if (onEdge(p)) edge.push(p);
  const edgeCol = edge.filter((p) => col[p]);
  const framed = edgeCol.length / edge.length > 0.5;
  const gone = new Uint8Array(S * S);
  if (framed) {
    const hs = edgeCol.map((p) => hue[p]).sort((a, b) => a - b), fh = hs[hs.length >> 1];
    const like = (p: number) => col[p] === 1 && Math.min(Math.abs(hue[p] - fh), 360 - Math.abs(hue[p] - fh)) <= 25;
    const stack: number[] = [];
    for (const p of edge) if (like(p) && !gone[p]) { gone[p] = 1; stack.push(p); }
    while (stack.length) {
      const p = stack.pop()!, px = p % S, py = (p / S) | 0;
      for (const q of [px > 0 ? p - 1 : -1, px < S - 1 ? p + 1 : -1, py > 0 ? p - S : -1, py < S - 1 ? p + S : -1]) if (q >= 0 && !gone[q] && like(q)) { gone[q] = 1; stack.push(q); }
    }
  }
  const bins = Array.from({ length: N }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
  for (let p = 0; p < S * S; p++) {
    if (!col[p] || gone[p]) continue;
    const px = p % S, py = (p / S) | 0;
    // inside a frame, only where the pack sits (banner text and dots are outside this box)
    if (framed && !(px >= S * 0.36 && px < S * 0.9 && py >= S * 0.18 && py < S * 0.82)) continue;
    const i = p * 4, r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255, mx = Math.max(r, g, b), w = ((mx - Math.min(r, g, b)) / mx) * mx;
    const k = bins[Math.floor((hue[p] / 360) * N) % N];
    k.w += w; k.r += d[i] * w; k.g += d[i + 1] * w; k.b += d[i + 2] * w;
  }
  let best = 0; bins.forEach((b, i) => { if (b.w > bins[best].w) best = i; });
  if (bins[best].w < 3) return null; // no colour of its own: plain card
  const sel = [best - 1, best, best + 1].map((i) => bins[(i + N) % N]);
  const w = sel.reduce((t, v) => t + v.w, 0), hex = (v: number) => Math.round(v / w).toString(16).padStart(2, '0');
  return `#${hex(sel.reduce((t, v) => t + v.r, 0))}${hex(sel.reduce((t, v) => t + v.g, 0))}${hex(sel.reduce((t, v) => t + v.b, 0))}`;
}

// a few pictures at a time so 150 cards do not start 150 downloads at once
const queue: (() => void)[] = []; let running = 0;
const pump = () => { while (running < 4 && queue.length) { running++; queue.shift()!(); } };
const compute = (url: string) => new Promise<string | null>((done) => {
  queue.push(() => {
    const img = new Image(); img.crossOrigin = 'anonymous';
    const end = (v: string | null) => { running--; pump(); done(v); };
    img.onload = () => end(dominant(img)); img.onerror = () => end(null);
    img.src = url;
  }); pump();
});

export function usePackColor(url: string | null | undefined): string | null {
  load();
  const [c, setC] = useState<string | null>(url ? memo.get(url) ?? null : null);
  useEffect(() => {
    if (!url) { setC(null); return; }
    if (memo.has(url)) { setC(memo.get(url) ?? null); return; }
    let on = true;
    compute(url).then((v) => { memo.set(url, v); save(); if (on) setC(v); });
    return () => { on = false; };
  }, [url]);
  return c;
}
