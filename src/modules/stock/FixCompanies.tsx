import { useEffect, useMemo, useState } from 'react';
import { Check, Loader2, Wand2 } from 'lucide-react';
import { Modal } from '@/components/ui';
import { Thumb, num, useStock } from './parts';
import type { SItem } from './data';

interface Move { item: SItem; from: string; to: string }
const NONE = 'ไม่ระบุบริษัท';
const brandOf = (i: SItem) => i.brand || NONE;

/**
 * Tidy companies using the shop's own workbook: its product list says which company sheet every barcode belongs to.
 * Products sitting in a tiny company (few products, "ยิบย้อย") are proposed to move into the company the sheet puts them in.
 * Nothing changes until "ย้าย" is pressed; the person ticks what to move.
 */
export function FixCompanies({ onClose }: { onClose: () => void }) {
  const { items, quickEdit } = useStock();
  const [data, setData] = useState<{ c: string[]; m: Record<string, number> } | null>(null);
  const [small, setSmall] = useState(true);
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const [msg, setMsg] = useState('');
  useEffect(() => { import('./sheetCompany.json').then((m) => setData(m.default as unknown as { c: string[]; m: Record<string, number> })); }, []);

  const moves = useMemo<Move[]>(() => {
    if (!data) return [];
    const size = new Map<string, number>();
    for (const i of items) size.set(brandOf(i), (size.get(brandOf(i)) ?? 0) + 1);
    // each sheet company → the company name already used on the web for most of its products
    const votes = new Map<number, Map<string, number>>();
    for (const i of items) {
      const k = [i.barcode, i.sku].map((x) => data.m[x]).find((x) => x != null);
      if (k == null) continue;
      const v = votes.get(k) ?? new Map<string, number>(); v.set(brandOf(i), (v.get(brandOf(i)) ?? 0) + 1); votes.set(k, v);
    }
    const target = new Map<number, string>();
    for (const [k, v] of votes) target.set(k, [...v].sort((a, b) => b[1] - a[1])[0][0]);
    const out: Move[] = [];
    for (const i of items) {
      const k = [i.barcode, i.sku].map((x) => data.m[x]).find((x) => x != null);
      if (k == null) continue;
      const to = target.get(k)!, from = brandOf(i);
      if (to === from) continue;
      if (small && (size.get(from) ?? 0) > 3) continue;
      out.push({ item: i, from, to });
    }
    return out.sort((a, b) => a.to.localeCompare(b.to, 'th') || a.item.name.localeCompare(b.item.name, 'th'));
  }, [data, items, small]);

  const chosen = moves.filter((m) => !skip.has(m.item.id));
  const apply = async () => {
    setState('busy'); setMsg('');
    try {
      const by = new Map<string, string[]>();
      for (const m of chosen) by.set(m.to, [...(by.get(m.to) ?? []), m.item.id]);
      for (const [to, ids] of by) await quickEdit(ids, { brand: to === NONE ? '' : to });
      setState('done'); setMsg(`ย้ายแล้ว ${chosen.length} รายการ`);
    } catch (e) { setState('error'); setMsg(e instanceof Error ? e.message : 'ย้ายไม่สำเร็จ'); }
  };

  return (
    <Modal open onClose={onClose} title="จัดสินค้าเข้าบริษัทให้ตรงกับชีต" subtitle="ดูว่าสินค้าอยู่บริษัทไหนในไฟล์ Excel สต๊อกสาขากม.9 แล้วย้ายให้ตรง" icon={<Wand2 size={20} />} size="lg"
      footer={<div className="flex w-full flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-[var(--ink-3)]">{msg || `เลือกย้าย ${chosen.length} จาก ${moves.length} รายการ`}</span>
        <div className="flex gap-2">
          <button onClick={onClose} className="h-11 rounded-xl px-4 text-sm font-semibold text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)]">{state === 'done' ? 'ปิด' : 'ยกเลิก'}</button>
          {state !== 'done' && <button disabled={!chosen.length || state === 'busy'} onClick={apply} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[var(--brand)] px-5 text-sm font-bold text-white disabled:opacity-50">{state === 'busy' ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}ย้าย {chosen.length} รายการ</button>}
        </div></div>}>
      <label className="mb-3 flex items-center gap-2 text-sm font-semibold text-[var(--ink)]"><input type="checkbox" checked={small} onChange={(e) => setSmall(e.target.checked)} />เฉพาะบริษัทเล็ก (มีสินค้าไม่เกิน 3 รายการ) · ปิดเพื่อดูทุกอย่างที่ไม่ตรงกับชีต</label>
      {state === 'error' && <p className="mb-2 rounded-xl bg-red-500/10 p-3 text-sm text-[var(--danger)]">{msg}</p>}
      {!data ? <p className="py-10 text-center text-[var(--ink-3)]"><Loader2 className="mx-auto animate-spin" /></p>
        : moves.length === 0 ? <p className="py-10 text-center text-[var(--ink-3)]">ไม่มีสินค้าที่ต้องย้าย</p>
        : (
          <ul className="max-h-[55vh] space-y-1.5 overflow-y-auto">
            {moves.map((m) => (
              <li key={m.item.id}><label className="flex items-center gap-3 rounded-xl bg-[var(--surface)] p-2 ring-1 ring-inset ring-[var(--line)]">
                <input type="checkbox" checked={!skip.has(m.item.id)} onChange={() => setSkip((s) => { const n = new Set(s); if (n.has(m.item.id)) n.delete(m.item.id); else n.add(m.item.id); return n; })} />
                <Thumb item={m.item} size={44} />
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-[var(--ink)]">{m.item.name}</span>
                  <span className="block truncate text-xs text-[var(--ink-3)]"><span className="num">{m.item.sku || m.item.barcode}</span> · {m.from} → <b className="text-[var(--brand-600)]">{m.to}</b></span></span>
              </label></li>
            ))}
          </ul>
        )}
      <p className="mt-2 text-xs text-[var(--ink-3)]">{num(items.length)} สินค้าในเว็บ · เทียบด้วยบาร์โค้ด/SKU · สินค้าที่ไม่มีในชีตจะไม่ถูกแตะ</p>
    </Modal>
  );
}
