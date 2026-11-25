import { useMemo, useState } from 'react';
import { Check, Layers, Loader2, Search, Wand2 } from 'lucide-react';
import { Modal } from '@/components/ui';
import type { SItem } from './data';
import { Thumb, useStock } from './parts';
import { useNotes } from './notes';

/** The name without its size, so "Canine z/d Small Bite 1.5kg" and "… 7lb" come out the same. */
const base = (name: string) => name
  .replace(/\([^)]*\)/g, ' ')
  .replace(/\b\d+(?:[.,]\d+)?\s*(?:kg|kgs|g|gm|ml|l|lb|lbs|oz|pcs|pc)\b/gi, ' ')
  .replace(/\d+(?:[.,]\d+)?\s*(?:กก\.?|กิโล|กรัม|มล\.?|ลิตร|ซอง|ชิ้น|ปอนด์)/g, ' ')
  .replace(/\b\d+(?:[.,]\d+)?\s*x\s*\d+\b/gi, ' ')
  .replace(/[-–_/,.]+/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Put products of the same formula together (e.g. one food in two bag sizes): the stock page then shows them
 * under one coloured "สูตร" header, like the merged header on the stock sheet's cards.
 * Suggests groups from the names (same name once the size is removed); everything can be changed or picked by hand.
 */
export function FormulaTool({ onClose }: { onClose: () => void }) {
  const { items, canEdit } = useStock();
  const notes = useNotes()!;
  const [company, setCompany] = useState('');
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [sugName, setSugName] = useState<Record<string, string>>({});

  const companies = useMemo(() => [...new Set(items.map((i) => i.brand || 'ไม่ระบุบริษัท'))].sort((a, b) => a.localeCompare(b, 'th')), [items]);
  const pool = useMemo(() => items.filter((i) => (!company || (i.brand || 'ไม่ระบุบริษัท') === company)), [items, company]);
  const sug = useMemo(() => {
    const m = new Map<string, SItem[]>();
    for (const i of pool) { if (notes.box(i.id).formula) continue; const k = `${i.brand}|${base(i.name).toLowerCase()}`; if (base(i.name).length < 3) continue; (m.get(k) ?? m.set(k, []).get(k)!).push(i); }
    return [...m.entries()].filter(([, l]) => l.length >= 2).map(([k, l]) => ({ k, list: l, name: sugName[k] ?? base(l[0].name) }));
  }, [pool, notes, sugName]);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return pool.filter((i) => !t || `${i.name} ${i.sku} ${i.barcode}`.toLowerCase().includes(t)).slice(0, 120);
  }, [pool, q]);
  const formulas = useMemo(() => [...new Set(pool.map((i) => notes.box(i.id).formula).filter(Boolean))], [pool, notes]);

  const apply = async (ids: string[], formula: string) => {
    setBusy(true); setMsg(null);
    try {
      for (const id of ids) await notes.saveBox(id, { ...notes.box(id), formula: formula.trim() });
      setMsg({ ok: true, text: formula.trim() ? `ตั้งสูตร "${formula.trim()}" ให้ ${ids.length} รายการแล้ว` : `ล้างสูตรของ ${ids.length} รายการแล้ว` });
      setPicked(new Set());
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ' }); } finally { setBusy(false); }
  };
  const inp = 'h-10 w-full rounded-xl border-0 bg-[var(--bg)] px-3 text-sm ring-1 ring-inset ring-[var(--line)]';

  return (
    <Modal open onClose={onClose} size="lg" title="จัดกลุ่มสูตร" subtitle="สินค้าสูตรเดียวกันคนละขนาด จะอยู่ใต้หัวสูตรเดียวกัน" icon={<Layers size={20} />}>
      <div className="space-y-4 text-sm">
        {notes.missing && <p className="rounded-xl bg-amber-500/10 p-3 text-amber-800 dark:text-amber-200">ฐานข้อมูลยังไม่มีที่เก็บข้อมูลนี้ ต้องรัน SQL ของหมายเหตุ/ขนาดกล่องก่อน</p>}
        <select value={company} onChange={(e) => { setCompany(e.target.value); setPicked(new Set()); }} aria-label="บริษัท" className={inp}>
          <option value="">ทุกบริษัท</option>{companies.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>

        <section>
          <p className="mb-1.5 flex items-center gap-1.5 font-bold text-[var(--ink)]"><Wand2 size={15} className="text-[var(--brand-600)]" />ระบบเดาให้จากชื่อ <span className="font-normal text-[var(--ink-3)]">({sug.length} กลุ่ม)</span></p>
          {sug.length === 0 && <p className="rounded-xl bg-[var(--bg)] p-3 text-[var(--ink-3)]">ไม่พบกลุ่มที่ชื่อเหมือนกันและยังไม่มีสูตร ใช้เลือกเองด้านล่างได้</p>}
          <ul className="space-y-2">
            {sug.slice(0, 40).map((g) => (
              <li key={g.k} className="rounded-xl p-2.5 ring-1 ring-inset ring-[var(--line)]">
                <div className="flex items-center gap-2">
                  <input value={g.name} onChange={(e) => setSugName((o) => ({ ...o, [g.k]: e.target.value }))} aria-label="ชื่อสูตร" className={`${inp} h-9 font-semibold`} />
                  <button disabled={busy || !canEdit || !g.name.trim()} onClick={() => apply(g.list.map((i) => i.id), g.name)} className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl bg-[var(--brand)] px-3 font-bold text-white disabled:opacity-50"><Check size={14} />ใช้</button>
                </div>
                <p className="mt-1.5 flex flex-wrap gap-1.5 text-[11px] text-[var(--ink-3)]">{g.list.map((i) => <span key={i.id} className="inline-flex items-center gap-1 rounded-full bg-[var(--bg)] py-0.5 pl-0.5 pr-2"><Thumb item={i} size={18} className="!rounded-full" />{i.name}</span>)}</p>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <p className="mb-1.5 font-bold text-[var(--ink)]">หรือเลือกเอง</p>
          <label className="mb-2 flex items-center gap-2 rounded-xl bg-[var(--bg)] px-3 ring-1 ring-inset ring-[var(--line)]"><Search size={15} className="text-[var(--ink-3)]" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อ / SKU" className="h-10 min-w-0 flex-1 border-0 bg-transparent p-0 text-sm [box-shadow:none!important] focus:ring-0" /></label>
          <ul className="max-h-[260px] divide-y divide-[var(--line)] overflow-y-auto rounded-xl ring-1 ring-inset ring-[var(--line)]">
            {list.map((i) => {
              const on = picked.has(i.id), f = notes.box(i.id).formula;
              return (
                <li key={i.id}><label className={`flex cursor-pointer items-center gap-2.5 px-2.5 py-2 ${on ? 'bg-[var(--brand-50)]' : ''}`}>
                  <input type="checkbox" checked={on} onChange={() => setPicked((s) => { const n = new Set(s); if (n.has(i.id)) n.delete(i.id); else n.add(i.id); return n; })} className="h-4 w-4" />
                  <Thumb item={i} size={32} className="!rounded-lg" /><span className="min-w-0 flex-1 truncate">{i.name}</span>
                  {f && <span className="shrink-0 rounded-full bg-violet-500/15 px-2 py-0.5 text-[11px] font-bold text-violet-700 dark:text-violet-300">{f}</span>}
                </label></li>
              );
            })}
          </ul>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input list="formula-pool" value={name} onChange={(e) => setName(e.target.value)} placeholder={`ชื่อสูตร (เลือกไว้ ${picked.size})`} className={`${inp} flex-1 basis-48`} />
            <datalist id="formula-pool">{formulas.map((f) => <option key={f} value={f} />)}</datalist>
            <button disabled={busy || !canEdit || !picked.size || !name.trim()} onClick={() => apply([...picked], name)} className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--brand)] px-4 font-bold text-white disabled:opacity-50">{busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}ตั้งสูตร</button>
            <button disabled={busy || !canEdit || !picked.size} onClick={() => apply([...picked], '')} className="h-10 rounded-xl px-3 font-semibold text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)] disabled:opacity-50">ล้างสูตร</button>
          </div>
        </section>
        {msg && <p className={`rounded-xl p-3 ${msg.ok ? 'bg-emerald-500/10 text-[#15803D]' : 'bg-red-500/10 text-[var(--danger)]'}`}>{msg.text}</p>}
      </div>
    </Modal>
  );
}
