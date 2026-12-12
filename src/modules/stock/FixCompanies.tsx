import { useEffect, useMemo, useState } from 'react';
import { Check, Loader2, Wand2 } from 'lucide-react';
import { Modal } from '@/components/ui';
import { Thumb, num, useStock } from './parts';
import { useNotes } from './notes';
import type { SItem } from './data';

/** The shop's stock workbook, read once: tab (= company) and formula header (e.g. "เพียวริน่าวัน สูตรลูกแมว ไก่") of every barcode, in sheet order. */
interface Layout { t: string[]; f: string[]; m: Record<string, [number, number, number]> }
interface Plan { item: SItem; from: string; to: string; formula: string; ord: number; move: boolean; form: boolean }
const NONE = 'ไม่ระบุบริษัท';
const brandOf = (i: SItem) => i.brand || NONE;

/**
 * Lay the stock out like the workbook: every product goes to the company of its sheet tab, gets the formula of the
 * header above it in the sheet, and the sheet's order (small → large). Products not in the sheet are left alone.
 * Nothing changes until the button is pressed.
 */
export function FixCompanies({ onClose }: { onClose: () => void }) {
  const { items, quickEdit } = useStock();
  const notes = useNotes();
  const [data, setData] = useState<Layout | null>(null);
  const [doMove, setDoMove] = useState(true);
  const [doForm, setDoForm] = useState(true);
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const [msg, setMsg] = useState('');
  const [done, setDone] = useState(0);
  useEffect(() => { import('./sheetLayout.json').then((m) => setData(m.default as unknown as Layout)); }, []);

  const plans = useMemo<Plan[]>(() => {
    if (!data) return [];
    const out: Plan[] = [];
    for (const i of items) {
      const hit = [i.barcode, i.sku].map((x) => (x ? data.m[x.trim()] : undefined)).find(Boolean);
      if (!hit) continue;
      const [ti, fi, ord] = hit, to = data.t[ti], formula = fi >= 0 ? data.f[fi] : '';
      const b = notes?.box(i.id);
      const move = brandOf(i) !== to, form = !!b && ((b.formula ?? '').trim() !== formula || b.ord !== ord);
      if (move || form) out.push({ item: i, from: brandOf(i), to, formula, ord, move, form });
    }
    return out.sort((a, b) => a.to.localeCompare(b.to, 'th') || a.ord - b.ord);
  }, [data, items, notes]);
  const moves = plans.filter((p) => p.move), forms = plans.filter((p) => p.form);
  const work = (doMove ? moves.length : 0) + (doForm && notes ? forms.length : 0);

  const apply = async () => {
    setState('busy'); setMsg(''); setDone(0);
    try {
      if (doMove) {
        const by = new Map<string, string[]>();
        for (const p of moves) by.set(p.to, [...(by.get(p.to) ?? []), p.item.id]);
        for (const [to, ids] of by) { await quickEdit(ids, { brand: to }); setDone((d) => d + ids.length); }
      }
      if (doForm && notes) {
        // a few at a time: one row per product
        const list = [...forms];
        await Promise.all(Array.from({ length: 4 }, async () => {
          for (let p = list.shift(); p; p = list.shift()) { await notes.saveBox(p.item.id, { ...notes.box(p.item.id), formula: p.formula, ord: p.ord }); setDone((d) => d + 1); }
        }));
      }
      setState('done'); setMsg('จัดตามชีตเรียบร้อย');
    } catch (e) { setState('error'); setMsg(e instanceof Error ? e.message : 'จัดไม่สำเร็จ'); }
  };

  return (
    <Modal open onClose={onClose} title="จัดสต๊อกตามชีต Excel" subtitle="บริษัท = แท็บในชีต · สูตร = หัวข้อเหนือสินค้าในชีต · เรียงตามชีต (น้อย → มาก)" icon={<Wand2 size={20} />} size="lg"
      footer={<div className="flex w-full flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-[var(--ink-3)]">{state === 'busy' ? `กำลังบันทึก ${num(done)} / ${num(work)}` : msg || `จะเปลี่ยน ${num(work)} รายการ`}</span>
        <div className="flex gap-2">
          <button onClick={onClose} className="h-11 rounded-xl px-4 text-sm font-semibold text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)]">{state === 'done' ? 'ปิด' : 'ยกเลิก'}</button>
          {state !== 'done' && <button disabled={!work || state === 'busy'} onClick={apply} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[var(--brand)] px-5 text-sm font-bold text-white disabled:opacity-50">{state === 'busy' ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}จัดตามชีต</button>}
        </div></div>}>
      {state === 'error' && <p className="mb-2 rounded-xl bg-red-500/10 p-3 text-sm text-[var(--danger)]">{msg}</p>}
      {!data ? <p className="py-10 text-center text-[var(--ink-3)]"><Loader2 className="mx-auto animate-spin" /></p> : (
        <>
          <div className="mb-3 grid gap-2 sm:grid-cols-2">
            <label className="flex items-start gap-2 rounded-xl bg-[var(--surface)] p-3 ring-1 ring-inset ring-[var(--line)]"><input type="checkbox" className="mt-1" checked={doMove} onChange={(e) => setDoMove(e.target.checked)} />
              <span><b className="text-[var(--ink)]">ย้ายเข้าบริษัทตามแท็บ</b><span className="block text-sm text-[var(--ink-3)]">{num(moves.length)} รายการอยู่ผิดบริษัท</span></span></label>
            <label className="flex items-start gap-2 rounded-xl bg-[var(--surface)] p-3 ring-1 ring-inset ring-[var(--line)]"><input type="checkbox" className="mt-1" checked={doForm} disabled={!notes} onChange={(e) => setDoForm(e.target.checked)} />
              <span><b className="text-[var(--ink)]">ตั้งสูตร + ลำดับตามชีต</b><span className="block text-sm text-[var(--ink-3)]">{num(forms.length)} รายการ</span></span></label>
          </div>
          {plans.length === 0 ? <p className="py-10 text-center text-[var(--ink-3)]">ทุกอย่างตรงกับชีตแล้ว</p> : (
            <ul className="max-h-[50vh] space-y-1 overflow-y-auto">
              {plans.slice(0, 400).map((p) => (
                <li key={p.item.id} className="flex items-center gap-3 rounded-xl bg-[var(--surface)] p-1.5 ring-1 ring-inset ring-[var(--line)]">
                  <Thumb item={p.item} size={36} />
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-[var(--ink)]">{p.item.name}</span>
                    <span className="block truncate text-xs text-[var(--ink-3)]">{p.move ? <>{p.from} → <b className="text-[var(--brand-600)]">{p.to}</b></> : p.to}{p.formula ? <> · สูตร <b className="text-[var(--ink-2)]">{p.formula}</b></> : ''} · ลำดับ {p.ord}</span></span>
                </li>
              ))}
              {plans.length > 400 && <li className="py-2 text-center text-xs text-[var(--ink-3)]">และอีก {num(plans.length - 400)} รายการ</li>}
            </ul>
          )}
          <p className="mt-2 text-xs text-[var(--ink-3)]">อ่านจากชีต "สต๊อก_สาขากม.9" {data.t.length} แท็บ · {num(Object.keys(data.m).length)} บาร์โค้ด · สินค้าที่ไม่มีในชีตจะไม่ถูกแตะ</p>
        </>
      )}
    </Modal>
  );
}
