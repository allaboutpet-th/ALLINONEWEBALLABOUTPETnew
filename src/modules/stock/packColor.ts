import { useEffect, useState } from 'react';

/**
 * The colour of a product's package, taken from its photo: the most common strongly coloured hue
 * (white / grey / black are ignored). Used to tint the whole stock card (pink box → pink card, green → green).
 * Computed in the browser once per picture and remembered (memory + localStorage). Pictures that do not allow it (CORS) give null.
 */
const LS = 'aap:packcolor:v3';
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

function dominant(img: HTMLImageElement): string | null {
  const S = 60, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d', { willReadFrequently: true }); if (!x) return null;
  x.drawImage(img, 0, 0, S, S);
  let d: Uint8ClampedArray;
  try { d = x.getImageData(0, 0, S, S).data; } catch { return null; } // picture from another site without CORS
  const mk = () => Array.from({ length: 12 }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
  const edge = mk(), mid = mk();
  for (let p = 0; p < S * S; p++) {
    const i = p * 4;
    if (d[i + 3] < 128) continue;
    const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), df = mx - mn;
    const sat = mx ? df / mx : 0;
    if (sat < 0.3 || mx < 0.25) continue; // white, grey, black
    const h = df === 0 ? 0 : mx === r ? ((g - b) / df + 6) % 6 : mx === g ? (b - r) / df + 2 : (r - g) / df + 4;
    const px = p % S, py = Math.floor(p / S), m = S * 0.16;
    const ring = px < m || px >= S - m || py < m || py >= S - m;
    const core = px >= S * 0.27 && px < S * 0.73 && py >= S * 0.25 && py < S * 0.8; // where the pack sits, away from banner text and frame
    if (!ring && !core) continue;
    const k = (core ? mid : edge)[Math.floor((h / 6) * 12) % 12], w = sat * mx;
    k.w += w; k.r += d[i] * w; k.g += d[i + 1] * w; k.b += d[i + 2] * w;
  }
  // The listing picture often has a coloured backdrop/frame (e.g. an orange banner) around the pack: the pack itself is what counts.
  // So the colour that fills the edge of the picture is ignored when the middle has another colour of its own.
  const top = (bins: typeof edge) => bins.reduce((a, b) => (b.w > a.w ? b : a));
  const bi = edge.indexOf(top(edge)), frame = edge[bi].w > 10 ? bi : -1;
  const near = (i: number) => frame >= 0 && Math.min((i - frame + 12) % 12, (frame - i + 12) % 12) <= 1;
  const all = mid.map((b, i) => ({ ...b, i }));
  const own = all.filter((b) => !near(b.i)), mainAll = all.reduce((a, b) => (b.w > a.w ? b : a));
  const mainOwn = own.reduce((a, b) => (b.w > a.w ? b : a), { w: 0, r: 0, g: 0, b: 0, i: -1 });
  let best = mainOwn.w >= Math.max(10, mainAll.w * 0.2) ? mainOwn : mainAll;
  if (best.w < 8) { const e = top(edge); if (e.w < 8) return null; best = { ...e, i: -1 }; } // hardly any colour in the middle
  const hex = (v: number) => Math.round(v / best.w).toString(16).padStart(2, '0');
  return `#${hex(best.r)}${hex(best.g)}${hex(best.b)}`;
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
