import { useState } from 'react';
import { X } from 'lucide-react';

/** Product picture that opens full screen when tapped, so the look of the item can be checked clearly. */
export function ZoomImg({ src, alt, className, style, caption }: { src: string; alt?: string; className?: string; style?: React.CSSProperties; caption?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={(e) => { e.stopPropagation(); setOpen(true); }} aria-label="ดูภาพขยาย" className="shrink-0 cursor-zoom-in">
        <img src={src} alt={alt ?? ''} loading="lazy" className={className} style={style} />
      </button>
      {open && (
        <div className="fixed inset-0 z-[90] flex flex-col items-center justify-center gap-3 bg-black/90 p-4" onClick={() => setOpen(false)}>
          <button aria-label="ปิด" className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full bg-white/20 text-white"><X size={22} /></button>
          <img src={src} alt={alt ?? ''} onClick={(e) => e.stopPropagation()} className="aspect-square w-[94vw] max-w-[760px] rounded-2xl bg-white object-contain" style={{ maxHeight: '62vh', width: 'min(94vw, 62vh)', touchAction: 'pinch-zoom' }} />
          {caption && <div className="max-w-full text-center text-white" onClick={(e) => e.stopPropagation()}>{caption}</div>}
        </div>
      )}
    </>
  );
}
