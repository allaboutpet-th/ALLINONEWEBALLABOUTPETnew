import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronLeft, Flashlight, FlashlightOff, ImageUp, PackageMinus, PackagePlus, CameraOff, Check, RotateCcw, FileText, AlertTriangle } from 'lucide-react';
import { useNav } from '@/components/mobile/Layout';
import { supabase } from '@/lib/supabase';
import { parsePicklist, readImage, readPdf, type PickItem } from '@/lib/picklist';

type Matched = PickItem & { product?: string };

/** Attach our product names; items whose SKU/barcode we don't stock stay unmatched. */
async function matchProducts(items: PickItem[]): Promise<Matched[]> {
  if (items.length === 0) return [];
  const skus = items.map((i) => i.sku);
  const { data } = await supabase.from('products').select('name, sku, barcode').or(`sku.in.(${skus.join(',')}),barcode.in.(${skus.join(',')})`);
  const rows = (data ?? []) as { name: string; sku: string | null; barcode: string | null }[];
  return items.map((i) => ({ ...i, product: rows.find((r) => r.sku === i.sku || r.barcode === i.sku)?.name }));
}

type Mode = 'out' | 'in';
const MODES: { value: Mode; label: string; icon: typeof PackageMinus }[] = [
  { value: 'out', label: 'เบิกออก', icon: PackageMinus },
  { value: 'in', label: 'รับเข้า', icon: PackagePlus },
];

export function ScanPage() {
  const { back } = useNav();
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [cam, setCam] = useState<'starting' | 'on' | 'error'>('starting');
  const [torch, setTorch] = useState<boolean | null>(null); // null = unsupported
  const [mode, setMode] = useState<Mode>('out');
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<{ items: Matched[]; source: string } | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      .then((s) => {
        if (cancelled) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        if (video.current) video.current.srcObject = s;
        const caps = s.getVideoTracks()[0]?.getCapabilities?.() as { torch?: boolean } | undefined;
        if (caps?.torch) setTorch(false);
        setCam('on');
      })
      .catch(() => setCam('error'));
    if (!navigator.mediaDevices) setCam('error');
    return () => {
      cancelled = true;
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const toggleTorch = async () => {
    const track = stream.current?.getVideoTracks()[0];
    if (!track || torch === null) return;
    await track.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] }).catch(() => {});
    setTorch(!torch);
  };

  const run = async (source: string, read: () => Promise<string>) => {
    setProgress(0);
    try {
      const text = await read();
      setResult({ items: await matchProducts(parsePicklist(text)), source });
    } catch {
      setResult({ items: [], source });
    }
    setChecked(new Set());
    setConfirmed(false);
    setProgress(null);
  };

  const capture = () => {
    const v = video.current;
    if (!v || cam !== 'on' || progress !== null) return;
    const c = document.createElement('canvas');
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext('2d')!.drawImage(v, 0, 0);
    navigator.vibrate?.(30);
    c.toBlob((b) => b && run('ภาพถ่าย', () => readImage(b, setProgress)), 'image/jpeg', 0.92);
  };

  const pickFile = (f: File | undefined) => {
    if (!f) return;
    const isPdf = f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf');
    run(f.name, () => (isPdf ? readPdf(f) : readImage(f, setProgress)));
  };

  const toggle = (sku: string) =>
    setChecked((s) => {
      const n = new Set(s);
      if (!n.delete(sku)) n.add(sku);
      return n;
    });

  const items = result?.items ?? [];
  const totalQty = items.reduce((t, i) => t + i.qty, 0);
  const allChecked = items.length > 0 && checked.size === items.length;
  const label = MODES.find((m) => m.value === mode)!.label;

  return (
    <div className="fixed inset-0 flex flex-col bg-black text-white">
      {/* Camera */}
      <div className="relative flex-1 overflow-hidden">
        <video ref={video} autoPlay playsInline muted className="absolute inset-0 h-full w-full object-cover" />
        {cam === 'error' && (
          <div className="absolute inset-0 grid place-items-center bg-[#15171C] p-8 text-center">
            <div>
              <CameraOff size={44} className="mx-auto text-white/60" />
              <p className="mt-3 text-[17px] font-semibold">เปิดกล้องไม่ได้</p>
              <p className="mt-1 text-sm text-white/60">อนุญาตการใช้กล้องในเบราว์เซอร์ หรือเลือกรูป / ไฟล์ PDF ใบออเดอร์แทน</p>
            </div>
          </div>
        )}

        {/* Dim outside the frame */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/55 via-transparent to-black/60" />

        {/* Top bar */}
        <div className="safe-top absolute inset-x-0 top-0 z-10">
          <div className="flex h-14 items-center justify-between px-2">
            <button onClick={back} aria-label="ย้อนกลับ" className="grid h-11 w-11 place-items-center rounded-full active:bg-white/10">
              <ChevronLeft size={28} />
            </button>
            <h1 className="text-[18px] font-bold">สแกนใบออเดอร์</h1>
            {torch === null ? (
              <span className="w-11" />
            ) : (
              <button onClick={toggleTorch} aria-label={torch ? 'ปิดไฟฉาย' : 'เปิดไฟฉาย'} className={`grid h-11 w-11 place-items-center rounded-full border ${torch ? 'border-[var(--brand)] bg-[var(--brand)]' : 'border-white/70'}`}>
                {torch ? <Flashlight size={20} /> : <FlashlightOff size={20} />}
              </button>
            )}
          </div>
          <p className="mt-2 px-6 text-center text-[15px] leading-relaxed text-white/90">
            รองรับใบ Picklist <b>Shopee · TikTok · Lazada</b>
            <br />
            ถ่ายให้เห็นคอลัมน์ <b>เลข SKU</b> และ <b>จำนวน</b> ชัดเจน
          </p>
        </div>

        {/* Scan frame with moving beam */}
        <div className="pointer-events-none absolute inset-x-[6%] bottom-[22%] top-[24%]">
          {['left-0 top-0 border-l-4 border-t-4 rounded-tl-3xl', 'right-0 top-0 border-r-4 border-t-4 rounded-tr-3xl', 'left-0 bottom-0 border-l-4 border-b-4 rounded-bl-3xl', 'right-0 bottom-0 border-r-4 border-b-4 rounded-br-3xl'].map((c) => (
            <span key={c} className={`absolute h-10 w-10 border-white ${c}`} />
          ))}
          <div className="absolute inset-0 overflow-hidden rounded-3xl">{progress === null && <div className="scan-line" />}</div>
        </div>

        {/* Bottom actions over camera */}
        <div className="absolute inset-x-0 bottom-5 z-10 flex flex-col items-center gap-4">
          <p className="text-sm text-white/85">วางใบออเดอร์ให้อยู่ในกรอบ แล้วกดถ่าย</p>
          <div className="flex w-full items-center justify-center gap-6 px-6">
            <label className="flex h-12 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full bg-white/15 px-4 text-[15px] font-semibold backdrop-blur active:bg-white/25">
              <ImageUp size={20} /> รูป / PDF
              <input type="file" accept="image/*,application/pdf,.pdf" className="hidden" onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
            <motion.button
              whileTap={{ scale: 0.9 }}
              onClick={capture}
              disabled={cam !== 'on'}
              aria-label="ถ่ายภาพใบออเดอร์"
              className="grid h-[72px] w-[72px] place-items-center rounded-full border-4 border-white disabled:opacity-40"
            >
              <span className="h-14 w-14 rounded-full" style={{ background: 'var(--brand-grad)' }} />
            </motion.button>
            <span className="w-[108px]" />
          </div>
        </div>

        {/* Processing */}
        <AnimatePresence>
          {progress !== null && (
            <motion.div className="absolute inset-0 z-20 grid place-items-center bg-black/60 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <div className="w-60 text-center">
                <div className="mx-auto h-14 w-14 animate-spin rounded-full border-4 border-white/20 border-t-[var(--brand)]" />
                <p className="mt-4 text-[17px] font-semibold">กำลังอ่านใบออเดอร์…</p>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/20">
                  <motion.div className="h-full rounded-full bg-[var(--brand)]" animate={{ width: `${Math.max(8, progress * 100)}%` }} />
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Mode tabs: เบิกออก / รับเข้า */}
      <div className="safe-bottom bg-[var(--surface)] text-[var(--ink)]">
        <div className="grid h-[76px] grid-cols-2" role="tablist" aria-label="ประเภทรายการ">
          {MODES.map((m) => (
            <button key={m.value} role="tab" aria-selected={mode === m.value} onClick={() => setMode(m.value)} className={`relative flex flex-col items-center justify-center gap-1 ${mode === m.value ? 'text-[var(--brand)]' : 'text-[var(--ink-2)]'}`}>
              <m.icon size={26} strokeWidth={1.8} />
              <span className={`text-[16px] ${mode === m.value ? 'font-bold' : 'font-medium'}`}>{m.label}</span>
              {mode === m.value && <motion.span layoutId="scan-tab" className="absolute bottom-1.5 h-1 w-12 rounded-full bg-[var(--brand)]" />}
            </button>
          ))}
        </div>
      </div>

      {/* Result sheet */}
      <AnimatePresence>
        {result && (
          <div className="fixed inset-0 z-30 flex items-end justify-center">
            <motion.div className="absolute inset-0 bg-black/50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setResult(null)} />
            <motion.div
              role="dialog"
              aria-label={`สรุปรายการ${label}`}
              className="relative flex max-h-[90dvh] w-full max-w-md flex-col rounded-t-[28px] bg-[var(--surface)] text-[var(--ink)]"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 380, damping: 36 }}
            >
              <div className="px-5 pt-3">
                <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-black/10" />
                <div className="flex items-center gap-3">
                  <span className={`grid h-11 w-11 place-items-center rounded-2xl ${mode === 'out' ? 'bg-[var(--brand-50)] text-[var(--brand)]' : 'bg-green-50 text-[var(--success)]'}`}>
                    {mode === 'out' ? <PackageMinus size={24} /> : <PackagePlus size={24} />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-lg font-bold">สรุปรายการ{label}</p>
                    <p className="flex items-center gap-1 truncate text-sm text-[var(--ink-3)]">
                      <FileText size={14} /> {result.source}
                    </p>
                  </div>
                </div>
                {items.length > 0 && (
                  <>
                    <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                      <Pill label={`SKU · พบ ${items.filter((i) => i.product).length}`} value={items.length} />
                      <Pill label="ชิ้นรวม" value={totalQty} />
                      <Pill label="ตรวจแล้ว" value={`${checked.size}/${items.length}`} />
                    </div>
                    <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[var(--bg)]">
                      <motion.div className="h-full rounded-full bg-[var(--success)]" animate={{ width: `${(checked.size / items.length) * 100}%` }} />
                    </div>
                    <p className="mt-2 text-xs text-[var(--ink-3)]">แตะแต่ละรายการเมื่อหยิบ/นับของตรงแล้ว</p>
                  </>
                )}
              </div>

              <div className="mt-2 flex-1 overflow-y-auto px-5">
                {items.length === 0 ? (
                  <div className="py-8 text-center">
                    <AlertTriangle size={40} className="mx-auto text-amber-500" />
                    <p className="mt-3 font-semibold">อ่านไม่พบเลข SKU</p>
                    <p className="mt-1 text-sm text-[var(--ink-2)]">ลองถ่ายใหม่ให้ตรง แสงพอ และเห็นคอลัมน์ SKU / จำนวนชัด หรือแนบไฟล์ PDF ใบ Picklist</p>
                  </div>
                ) : (
                  items.map((it) => {
                    const on = checked.has(it.sku);
                    return (
                      <button key={it.sku} onClick={() => toggle(it.sku)} className="flex w-full items-center gap-3 border-b border-[var(--line)] py-3 text-left last:border-0">
                        <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 transition ${on ? 'border-[var(--success)] bg-[var(--success)] text-white' : 'border-[#D5D8DF]'}`}>
                          {on && <Check size={16} strokeWidth={3} />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className={`block truncate text-[15px] font-medium ${on ? 'text-[var(--ink-3)] line-through' : ''}`}>{it.product || it.name || 'ไม่ทราบชื่อสินค้า'}</span>
                          {!it.product && <span className="block text-xs font-semibold text-amber-600">ไม่พบ SKU นี้ในระบบสินค้า</span>}
                          <span className="num block text-sm text-[var(--ink-2)]">
                            {it.sku}
                            {it.orders.length > 0 && <span className="text-[var(--ink-3)]"> · {it.orders.length} ออเดอร์</span>}
                          </span>
                        </span>
                        <span className="num shrink-0 rounded-xl bg-[var(--brand-50)] px-3 py-1 text-[17px] font-bold text-[var(--brand-600)]">×{it.qty}</span>
                      </button>
                    );
                  })
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
                <button onClick={() => setResult(null)} className="m-btn m-btn-ghost">
                  <RotateCcw size={18} /> สแกนใหม่
                </button>
                {confirmed ? (
                  <span className="m-btn !bg-[var(--success)]">
                    <Check size={18} /> ถูกต้องครบ
                  </span>
                ) : (
                  <button onClick={() => setConfirmed(true)} disabled={!allChecked} className="m-btn">
                    ยืนยันถูกต้อง
                  </button>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Pill({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-2xl bg-[var(--bg)] py-2">
      <p className="num text-[20px] font-bold">{value}</p>
      <p className="text-xs text-[var(--ink-2)]">{label}</p>
    </div>
  );
}
