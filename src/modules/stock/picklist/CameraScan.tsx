import { useEffect, useRef, useState } from 'react';
import { Camera, X } from 'lucide-react';

export interface ScanFeedback { ok: boolean; msg: string }
type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };

let ctx: AudioContext | null = null;
const beep = (ok: boolean) => {
  try {
    ctx ??= new AudioContext();
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = ok ? 1320 : 220; o.type = ok ? 'sine' : 'square';
    g.gain.setValueAtTime(0.08, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + (ok ? 0.09 : 0.3));
    o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + (ok ? 0.1 : 0.32));
    if (!ok) navigator.vibrate?.(200);
  } catch { /* no audio */ }
};

/**
 * Phone camera as a barcode scanner (rear camera, no scanner gun). Stays open and counts every code it sees;
 * the same code is ignored for 1.5 s so one product in front of the camera is not counted twice.
 * Uses the browser's BarcodeDetector when it has one (Android Chrome), else zxing (iPhone / Safari / desktop).
 */
export function CameraScan({ onCode, onClose, title }: { onCode: (code: string) => ScanFeedback; onClose: () => void; title?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState('');
  const [fb, setFb] = useState<ScanFeedback | null>(null);
  const cb = useRef(onCode); cb.current = onCode;
  const last = useRef({ code: '', at: 0 });

  useEffect(() => {
    let stop = false; let stream: MediaStream | null = null; let raf = 0; let zx: { stop: () => void } | null = null;
    const hit = (code: string) => {
      const now = Date.now();
      if (code === last.current.code && now - last.current.at < 1500) return;
      last.current = { code, at: now };
      const r = cb.current(code); beep(r.ok); setFb(r);
    };
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera');
        const BD = (window as unknown as { BarcodeDetector?: new (o?: { formats: string[] }) => Detector }).BarcodeDetector;
        if (BD) {
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
          if (stop) { stream.getTracks().forEach((t) => t.stop()); return; }
          const v = video.current!; v.srcObject = stream; await v.play().catch(() => {});
          const det = new BD({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'code_93', 'itf', 'codabar', 'qr_code'] });
          let busy = false;
          const tick = async () => {
            if (stop) return;
            if (!busy && v.readyState >= 2) { busy = true; try { const r = await det.detect(v); if (r[0]?.rawValue) hit(r[0].rawValue); } catch { /* frame not ready */ } busy = false; }
            raf = window.setTimeout(tick, 120) as unknown as number;
          };
          tick();
        } else {
          const { BrowserMultiFormatReader } = await import('@zxing/browser');
          const reader = new BrowserMultiFormatReader(undefined, { delayBetweenScanAttempts: 120 });
          const ctl = await reader.decodeFromConstraints({ video: { facingMode: { ideal: 'environment' } }, audio: false }, video.current!, (res) => { if (res) hit(res.getText()); });
          if (stop) ctl.stop(); else zx = ctl;
        }
      } catch { setErr('เปิดกล้องไม่ได้ ตรวจว่าอนุญาตกล้องให้เว็บนี้แล้ว (ต้องเป็น https)'); }
    })();
    return () => { stop = true; window.clearTimeout(raf); stream?.getTracks().forEach((t) => t.stop()); zx?.stop(); };
  }, []);

  useEffect(() => { if (!fb) return; const t = window.setTimeout(() => setFb(null), 1800); return () => window.clearTimeout(t); }, [fb]);

  return (
    <div className="fixed inset-0 z-[80] flex flex-col bg-black">
      <div className="flex items-center justify-between gap-2 px-4 py-3 text-white">
        <p className="flex items-center gap-2 font-bold"><Camera size={18} />{title ?? 'สแกนด้วยกล้องหลัง'}</p>
        <button onClick={onClose} className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-white/15 px-4 text-sm font-bold"><X size={16} />ปิดกล้อง</button>
      </div>
      <div className="relative min-h-0 flex-1">
        <video ref={video} playsInline muted className="h-full w-full object-cover" />
        <div className="pointer-events-none absolute inset-x-8 top-1/2 h-40 -translate-y-1/2 rounded-3xl border-2 border-white/70" />
        {err && <p className="absolute inset-x-4 top-6 rounded-xl bg-red-600 px-3 py-2 text-sm font-semibold text-white">{err}</p>}
        {fb && <p className={`absolute inset-x-4 bottom-6 rounded-2xl px-4 py-3 text-center text-lg font-extrabold text-white ${fb.ok ? 'bg-emerald-600' : 'bg-red-600'}`}>{fb.msg}</p>}
      </div>
      <p className="px-4 py-2 text-center text-xs text-white/70">เล็งบาร์โค้ดให้อยู่ในกรอบ ยิงได้ต่อเนื่อง ไม่ต้องกดปุ่ม</p>
    </div>
  );
}
