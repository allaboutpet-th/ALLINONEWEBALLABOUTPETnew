import { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';

/**
 * "เต็มจอ" for a sheet page. Takes the nearest `[data-sheet-root]` (or the page's <main>) full screen with the browser's Fullscreen API;
 * where that is missing (iPhone Safari) it falls back to a fixed overlay. Esc leaves either mode.
 */
export function FullscreenButton({ variant = 'plain', className = '' }: { variant?: 'bar' | 'plain'; className?: string }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [on, setOn] = useState(false);
  const root = () => (btn.current?.closest('[data-sheet-root]') ?? document.querySelector('main')) as HTMLElement | null;

  useEffect(() => {
    const sync = () => setOn(!!document.fullscreenElement || !!document.querySelector('[data-fs-css]'));
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { document.querySelectorAll('[data-fs-css]').forEach((n) => n.removeAttribute('data-fs-css')); sync(); } };
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('fullscreenchange', sync); document.removeEventListener('keydown', esc); };
  }, []);

  const toggle = async () => {
    const css = document.querySelector('[data-fs-css]');
    if (document.fullscreenElement) { await document.exitFullscreen().catch(() => undefined); return; }
    if (css) { css.removeAttribute('data-fs-css'); setOn(false); return; }
    const el = root();
    if (!el) return;
    try { if (!el.requestFullscreen) throw new Error('no api'); await el.requestFullscreen(); }
    catch { el.setAttribute('data-fs-css', '1'); setOn(true); }
  };

  return (
    <>
      <button ref={btn} type="button" onClick={() => void toggle()} title={on ? 'ย่อจอ (Esc)' : 'เต็มจอ'} aria-label={on ? 'ย่อจอ' : 'เต็มจอ'}
        className={`order-last inline-flex shrink-0 items-center gap-1.5 ${variant === 'bar' ? 'rounded bg-white/15 px-2.5 py-0.5 text-sm font-bold text-white hover:bg-white/25' : 'h-10 rounded-lg bg-emerald-700 px-3 text-sm font-bold text-white hover:bg-emerald-800'} ${className}`}>
        {on ? <Minimize2 size={16} /> : <Maximize2 size={16} />}<span className="hidden sm:inline">{on ? 'ย่อจอ' : 'เต็มจอ'}</span>
      </button>
      {on && (
        <button type="button" onClick={() => void toggle()} aria-label="ย่อจอ" title="ย่อจอ (Esc)"
          className="fixed right-3 top-3 z-[200] inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-sm font-bold text-white shadow-lg hover:bg-emerald-800">
          <Minimize2 size={16} />ย่อจอ
        </button>
      )}
    </>
  );
}
