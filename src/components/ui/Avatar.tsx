import { useState } from 'react';

const PALETTE = ['#FF6A13', '#2F7CF6', '#8B5CF6', '#12A150', '#E11D74', '#0F766E', '#D97706', '#0EA5E9'];

/** First Thai/Latin letter after common honorifics ("พี่กอย" → "ก"). */
export function initialOf(name?: string | null) {
  const n = (name ?? '').trim().replace(/^(พี่|น้อง|นางสาว|นาย|นาง|คุณ)\s*/, '') || (name ?? '?');
  return n.match(/^[เแโใไ]?./)?.[0] ?? '?';
}

/** Profile photo, or a coloured initial when there is none or the image fails to load. */
export function Avatar({ src, name, size = 40, ring = false, className = '' }: { src?: string | null; name?: string | null; size?: number; ring?: boolean; className?: string }) {
  const [broken, setBroken] = useState(false);
  let h = 0; for (const ch of name ?? '') h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const col = PALETTE[h % PALETTE.length];
  return (
    <span className={`relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full font-bold text-white ${ring ? 'ring-2 ring-[var(--surface)] shadow-sm' : ''} ${className}`}
      style={{ width: size, height: size, fontSize: size * 0.4, background: `linear-gradient(140deg, ${col}, ${col}cc)` }}>
      {src && !broken
        ? <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-cover" />
        : initialOf(name)}
    </span>
  );
}
