import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Loader2, Maximize2, Minimize2, RefreshCw, TriangleAlert } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { Pusher, pullShared } from './sync';

/**
 * เว็บคุมคูปอง (Voucher Ledger) — the coupon / discount / budget control app, opened inside the web app.
 * It keeps its OWN data (separate tables from the shop's), but in OUR database and shared by everyone who signs in:
 * before it opens we load the shared records into its browser database, and every change it makes is copied back (see sync.ts).
 */
type Phase = 'loading' | 'ready' | 'local';
/** `route` opens one page of the coupon app, e.g. "report" (รายงานส่งหัวหน้า) */
export function CouponWeb({ route }: { route?: string } = {}) {
  const { user } = useAuth();
  const [phase, setPhase] = useState<Phase>('loading');
  const [note, setNote] = useState('');
  const [status, setStatus] = useState<{ kind: 'idle' | 'saving' | 'saved' | 'error'; text?: string }>({ kind: 'idle' });
  const [round, setRound] = useState(0);
  const [full, setFull] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const pusher = useRef<Pusher | null>(null);
  const src = `${import.meta.env.BASE_URL}voucher-ledger.html${route ? `#/${route}` : ''}`;

  useEffect(() => {
    let off = false;
    setPhase('loading'); setNote('');
    pusher.current = new Pusher(user?.id ?? null, (kind, text) => setStatus({ kind, text }));
    pullShared(user?.id ?? null)
      .then((r) => { if (!off) { setNote(r === 'uploaded' ? 'อัปโหลดข้อมูลในเครื่องนี้ขึ้นส่วนกลางแล้ว' : ''); setPhase('ready'); } })
      .catch((e: unknown) => {
        if (off) return;
        const m = e instanceof Error ? e.message : String(e);
        setNote(/coupon_records|does not exist|schema cache/i.test(m) ? 'ยังไม่ได้เชื่อมฐานข้อมูล — ให้แอดมินรัน SQL ไฟล์ 20261213160000_coupon_records.sql (ตอนนี้ข้อมูลเก็บเฉพาะเครื่องนี้)' : /failed to fetch/i.test(m) ? 'เชื่อมต่อฐานข้อมูลไม่ได้ ตอนนี้ข้อมูลเก็บเฉพาะเครื่องนี้' : m);
        setPhase('local');
      });
    const p = pusher.current;
    const bye = () => { void p?.flush(); };
    window.addEventListener('beforeunload', bye);
    return () => { off = true; window.removeEventListener('beforeunload', bye); void p?.flush(); };
  }, [user?.id, round]);

  // real browser full screen (no re-mount, so the coupon app keeps its place); the page is only stretched when the browser has no such mode
  const box = useRef<HTMLDivElement>(null);
  const [native, setNative] = useState(false);
  useEffect(() => {
    const on = () => { const f = document.fullscreenElement === box.current; setNative(f); setFull(f); };
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  useEffect(() => {
    if (!full || native) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setFull(false); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [full, native]);
  const toggleFull = () => {
    if (full) { if (document.fullscreenElement) void document.exitFullscreen(); else setFull(false); return; }
    const el = box.current;
    if (el?.requestFullscreen) el.requestFullscreen().catch(() => setFull(true)); else setFull(true);
  };

  const onLoad = useCallback(() => {
    const w = frame.current?.contentWindow;
    if (w && phase === 'ready') pusher.current?.attach(w);
  }, [phase]);

  return (
    <div ref={box} className={`relative flex flex-col overflow-hidden bg-white dark:bg-slate-900 ${full ? (native ? 'h-screen w-screen' : 'fixed inset-0 z-[100]') : 'h-[calc(100dvh-210px)] min-h-[480px] rounded-xl ring-1 ring-slate-300 dark:ring-slate-700 lg:h-[calc(100dvh-150px)] lg:min-h-[520px]'}`}>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-300 bg-slate-50 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800">
        <span className="font-black">ระบบคุมคูปอง</span>
        <span className="hidden text-slate-500 md:inline">ข้อมูลของระบบนี้แยกจากข้อมูลร้าน · ทุกคนในทีมเห็นชุดเดียวกัน</span>
        <span className="ml-auto flex items-center gap-2">
          {status.kind === 'saving' && <span className="flex items-center gap-1 text-slate-600"><Loader2 size={14} className="animate-spin" />กำลังบันทึก…</span>}
          {status.kind === 'saved' && <span className="flex items-center gap-1 text-emerald-700"><Check size={14} />บันทึกแล้ว</span>}
          {status.kind === 'error' && <span className="flex items-center gap-1 rounded bg-red-600 px-2 py-0.5 text-white" title={status.text}><TriangleAlert size={14} />บันทึกไม่สำเร็จ</span>}
          <button onClick={toggleFull} title={full ? 'ย่อจอ (Esc)' : 'เปิดเต็มจอ'} className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2 py-1 font-bold text-white hover:bg-emerald-800">{full ? <Minimize2 size={14} /> : <Maximize2 size={14} />}<span className="hidden sm:inline">{full ? 'ย่อจอ' : 'เต็มจอ'}</span></button>
          <button onClick={() => setRound((r) => r + 1)} title="โหลดข้อมูลล่าสุดของทีม" className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-bold text-slate-600 ring-1 ring-slate-300 hover:bg-white"><RefreshCw size={14} /><span className="hidden sm:inline">โหลดล่าสุด</span></button>
        </span>
      </div>
      {note && <p className={`border-b px-3 py-1.5 text-sm font-semibold ${phase === 'local' ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>{note}</p>}
      {phase === 'loading' && <div className="flex items-center justify-center gap-2 py-16 text-slate-500"><Loader2 className="animate-spin" size={18} />กำลังโหลดข้อมูลคูปองของทีม…</div>}
      {phase !== 'loading' && <iframe key={round} ref={frame} title="ระบบคุมคูปอง" src={src} onLoad={onLoad} className="min-h-0 w-full flex-1 border-0" />}
    </div>
  );
}
