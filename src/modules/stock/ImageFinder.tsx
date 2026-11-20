import { useRef, useState } from 'react';
import { ImageDown, Loader2, Square } from 'lucide-react';
import { Button, Modal } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import type { SItem } from './data';
import { useStock } from './parts';

/**
 * Fill in missing product photos from open barcode databases (pet food first, then food, then other products).
 * Runs in the browser: these APIs allow it and need no key. Only products without a photo are touched.
 */
const SOURCES = ['https://world.openpetfoodfacts.org', 'https://world.openfoodfacts.org', 'https://world.openproductsfacts.org'];

async function lookup(code: string, signal: AbortSignal): Promise<string | null> {
  for (const base of SOURCES) {
    try {
      const r = await fetch(`${base}/api/v2/product/${code}.json?fields=image_front_url,image_url`, { signal });
      if (!r.ok) continue;
      const j = (await r.json()) as { status?: number; product?: { image_front_url?: string; image_url?: string } };
      const url = j.status === 1 ? j.product?.image_front_url || j.product?.image_url : null;
      if (url) return url;
    } catch (e) { if (signal.aborted) throw e; }
  }
  return null;
}

export function ImageFinder({ onClose }: { onClose: () => void }) {
  const { items, demo, mutate } = useStock();
  const todo = items.filter((i) => !i.image && /^\d{8,14}$/.test((i.barcode || i.sku || '').trim()));
  const noCode = items.filter((i) => !i.image).length - todo.length;
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const [found, setFound] = useState<SItem[]>([]);
  const [msg, setMsg] = useState('');
  const stop = useRef<AbortController | null>(null);

  const run = async () => {
    const ac = new AbortController(); stop.current = ac;
    setBusy(true); setDone(0); setFound([]); setMsg('');
    const list = [...todo];
    let i = 0, saved = 0, failed = 0;
    // 3 at a time, about 2 requests a second per source: polite to these free services.
    const worker = async () => {
      while (i < list.length && !ac.signal.aborted) {
        const it = list[i++];
        try {
          const url = await lookup((it.barcode || it.sku).trim(), ac.signal);
          if (url) {
            const { error } = demo ? { error: null } : await supabase.from('products').update({ image_url: url }).eq('id', it.id);
            if (error) failed++;
            else { saved++; mutate((xs) => xs.map((x) => (x.id === it.id ? { ...x, image: url } : x))); setFound((f) => [{ ...it, image: url }, ...f].slice(0, 24)); }
          }
        } catch { if (ac.signal.aborted) break; }
        setDone((d) => d + 1);
        await new Promise((r) => setTimeout(r, 350));
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    setBusy(false);
    setMsg(`${ac.signal.aborted ? 'หยุดแล้ว · ' : 'เสร็จแล้ว · '}ได้รูปเพิ่ม ${saved.toLocaleString()} รายการ${failed ? ` · บันทึกไม่สำเร็จ ${failed}` : ''}`);
  };

  const pct = todo.length ? Math.round((done / todo.length) * 100) : 0;
  return (
    <Modal open onClose={() => { stop.current?.abort(); onClose(); }} title="หารูปสินค้าอัตโนมัติ" subtitle="ค้นด้วยบาร์โค้ดจากฐานข้อมูลสินค้าสากล ใส่เฉพาะตัวที่ยังไม่มีรูป" icon={<ImageDown size={20} />} size="lg"
      footer={busy
        ? <Button variant="secondary" onClick={() => stop.current?.abort()} leftIcon={<Square className="h-4 w-4" />}>หยุด</Button>
        : <><Button variant="tertiary" onClick={onClose}>ปิด</Button><Button onClick={run} disabled={!todo.length}>เริ่มหารูป {todo.length.toLocaleString()} รายการ</Button></>}>
      <div className="space-y-3 text-sm">
        <ul className="space-y-1 text-[var(--ink-2)]">
          <li>• ยังไม่มีรูป <b>{todo.length.toLocaleString()}</b> รายการที่มีบาร์โค้ด{noCode ? ` (อีก ${noCode} รายการไม่มีบาร์โค้ด ค้นไม่ได้)` : ''}</li>
          <li>• ตัวที่มีรูปแล้วจะไม่ถูกแตะ · ใช้เวลาประมาณ {Math.max(1, Math.round(todo.length / 6 / 60))} นาที เปิดหน้านี้ค้างไว้</li>
          <li>• ตัวที่ไม่เจอ: กดดินสอที่สินค้า → ค้นรูปใน Google (ไทยก่อน) แล้ววางลิงก์รูป</li>
        </ul>
        {(busy || done > 0) && (
          <div>
            <p className="num mb-1 font-semibold text-[var(--ink)]">{busy && <Loader2 size={14} className="mr-1 inline animate-spin" />}ค้นแล้ว {done.toLocaleString()} / {todo.length.toLocaleString()} · เจอ {found.length >= 24 ? '24+' : found.length}</p>
            <div className="h-3 overflow-hidden rounded-full bg-[var(--bg)] ring-1 ring-inset ring-[var(--line)]"><div className="h-full rounded-full bg-[var(--brand)] transition-all" style={{ width: `${pct}%` }} /></div>
          </div>
        )}
        {msg && <p className="rounded-xl bg-emerald-500/10 p-2.5 font-semibold text-emerald-700 dark:text-emerald-300">{msg}</p>}
        {found.length > 0 && (
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
            {found.map((f) => (
              <figure key={f.id} className="overflow-hidden rounded-xl bg-white ring-1 ring-inset ring-[var(--line)]">
                <img src={f.image!} alt={f.name} className="aspect-square w-full object-contain" loading="lazy" />
                <figcaption className="truncate px-1 py-0.5 text-[10px] text-[var(--ink-3)]">{f.name}</figcaption>
              </figure>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
