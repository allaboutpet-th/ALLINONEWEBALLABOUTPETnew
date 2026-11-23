import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Loader2, StickyNote, X } from 'lucide-react';
import { Modal } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { qtyOf, type SItem } from './data';
import { num, Thumb, useStock } from './parts';

/**
 * Hand-written card notes (table stock_notes + products.box_size, migration 20261123100000):
 * per branch หมายเหตุ / ล็อต / EXP like the cells staff type on the stock sheet's cards, per product ขนาดกล่อง.
 * Lots here are only labels: stock is not split by them.
 */
export interface Note { note: string; lot: string; exp: string | null }
const EMPTY: Note = { note: '', lot: '', exp: null };

export interface NotesApi {
  ready: boolean;
  /** The table is not there yet (run the migration). */
  missing: boolean;
  get: (productId: string, branchId: string) => Note;
  box: (productId: string) => string;
  /** Branches of a product with a non-empty note. */
  noted: (productId: string) => string[];
  save: (productId: string, branchId: string, n: Note) => Promise<void>;
  saveBox: (productId: string, v: string) => Promise<void>;
  /** Open the editor for one product. */
  open: (item: SItem) => void;
}
const NotesCtx = createContext<NotesApi | null>(null);
// eslint-disable-next-line react-refresh/only-export-components
export const useNotes = () => useContext(NotesCtx);

export const SQL_HINT = 'ฐานข้อมูลยังไม่มีที่เก็บหมายเหตุ/ล็อต/EXP: เปิด Supabase → SQL Editor → รันไฟล์ supabase/migrations/20261123100000_stock_notes_box_size.sql';

export function NotesProvider({ on, children }: { on: boolean; children: React.ReactNode }) {
  const [notes, setNotes] = useState<Map<string, Map<string, Note>>>(new Map());
  const [boxes, setBoxes] = useState<Map<string, string>>(new Map());
  const [ready, setReady] = useState(false);
  const [missing, setMissing] = useState(false);
  const [editing, setEditing] = useState<SItem | null>(null);

  useEffect(() => {
    if (!on) return;
    (async () => {
      const m = new Map<string, Map<string, Note>>();
      for (let k = 0; ; k += 1000) {
        const { data, error } = await supabase.from('stock_notes').select('product_id, branch_id, note, lot, exp').range(k, k + 999);
        if (error) { setMissing(true); break; }
        for (const r of (data ?? []) as { product_id: string; branch_id: string; note: string; lot: string; exp: string | null }[]) {
          const b = m.get(r.product_id) ?? new Map<string, Note>();
          b.set(r.branch_id, { note: r.note ?? '', lot: r.lot ?? '', exp: r.exp });
          m.set(r.product_id, b);
        }
        if (!data || data.length < 1000) break;
      }
      setNotes(m);
      const bx = new Map<string, string>();
      for (let k = 0; ; k += 1000) {
        const { data, error } = await supabase.from('products').select('id, box_size').not('box_size', 'is', null).range(k, k + 999);
        if (error) { setMissing(true); break; }
        for (const r of (data ?? []) as { id: string; box_size: string | null }[]) if (r.box_size) bx.set(r.id, r.box_size);
        if (!data || data.length < 1000) break;
      }
      setBoxes(bx);
      setReady(true);
    })();
  }, [on]);

  const get = useCallback((p: string, b: string) => notes.get(p)?.get(b) ?? EMPTY, [notes]);
  const box = useCallback((p: string) => boxes.get(p) ?? '', [boxes]);
  const noted = useCallback((p: string) => [...(notes.get(p)?.entries() ?? [])].filter(([, n]) => n.note.trim()).map(([b]) => b), [notes]);
  const save = useCallback(async (p: string, b: string, n: Note) => {
    const { data: s } = await supabase.auth.getSession();
    const { error } = await supabase.from('stock_notes').upsert({ product_id: p, branch_id: b, note: n.note.trim(), lot: n.lot.trim(), exp: n.exp || null, updated_at: new Date().toISOString(), updated_by: s.session?.user.id ?? null });
    if (error) throw new Error(/stock_notes/.test(error.message) ? SQL_HINT : error.message);
    setNotes((m) => { const c = new Map(m); const x = new Map(c.get(p) ?? []); x.set(b, n); c.set(p, x); return c; });
  }, []);
  const saveBox = useCallback(async (p: string, v: string) => {
    const { error } = await supabase.from('products').update({ box_size: v.trim() || null }).eq('id', p);
    if (error) throw new Error(/box_size/.test(error.message) ? SQL_HINT : error.message);
    setBoxes((m) => { const c = new Map(m); if (v.trim()) c.set(p, v.trim()); else c.delete(p); return c; });
  }, []);

  return (
    <NotesCtx.Provider value={{ ready, missing, get, box, noted, save, saveBox, open: setEditing }}>
      {children}
      {editing && <NotesEditor item={editing} onClose={() => setEditing(null)} />}
    </NotesCtx.Provider>
  );
}

/** One product: ขนาดกล่อง, and per branch หมายเหตุ / ล็อต / EXP. Saves each field when it loses focus. */
function NotesEditor({ item, onClose }: { item: SItem; onClose: () => void }) {
  const api = useNotes()!;
  const { branchList, canEdit } = useStock();
  const [draft, setDraft] = useState(() => Object.fromEntries(branchList.map((b) => [b.id, { ...api.get(item.id, b.id) }])) as Record<string, Note>);
  const [box, setBox] = useState(api.box(item.id));
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const put = async (b: string, n: Note) => {
    const old = api.get(item.id, b);
    if (old.note === n.note && old.lot === n.lot && (old.exp ?? '') === (n.exp ?? '')) return;
    setBusy(b); setErr('');
    try { await api.save(item.id, b, n); } catch (e) { setErr(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'); } finally { setBusy(''); }
  };
  const inp = 'h-10 w-full rounded-lg border-0 bg-[var(--bg)] px-2 text-sm ring-1 ring-inset ring-[var(--line)] disabled:opacity-60';
  return (
    <Modal open onClose={onClose} size="lg" title={item.name} subtitle={`${item.sku || item.barcode} · หมายเหตุ / ล็อต / EXP แยกตามสาขา`} icon={<Thumb item={item} size={40} className="!rounded-xl" />}>
      <div className="space-y-3 text-sm">
        {api.missing && <p className="rounded-xl bg-amber-500/10 p-3 text-amber-800 dark:text-amber-200">{SQL_HINT}</p>}
        <label className="block">
          <span className="mb-1 block font-semibold text-[var(--ink-2)]">ขนาดกล่อง (ใช้ทุกสาขา)</span>
          <input value={box} disabled={!canEdit} onChange={(e) => setBox(e.target.value)} placeholder="เช่น 12 ชิ้น/ลัง"
            onBlur={async () => { if (box === api.box(item.id)) return; setErr(''); try { await api.saveBox(item.id, box); } catch (e) { setErr(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'); } }} className={inp} />
        </label>
        <div className="space-y-2">
          {branchList.map((b) => {
            const n = draft[b.id] ?? EMPTY, set = (p: Partial<Note>) => setDraft((d) => ({ ...d, [b.id]: { ...n, ...p } }));
            return (
              <div key={b.id} className="rounded-xl p-2.5 ring-1 ring-inset ring-[var(--line)]">
                <p className="mb-1.5 flex items-center gap-2 font-bold text-[var(--ink)]">{b.name} <span className="num text-xs font-normal text-[var(--ink-3)]">คงเหลือ {num(qtyOf(item, b.id))}</span>{busy === b.id && <Loader2 size={14} className="animate-spin text-[var(--ink-3)]" />}</p>
                <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_140px_150px]">
                  <input value={n.note} disabled={!canEdit} onChange={(e) => set({ note: e.target.value })} onBlur={() => put(b.id, draft[b.id])} placeholder="หมายเหตุ" aria-label={`หมายเหตุ ${b.name}`} className={inp} />
                  <input value={n.lot} disabled={!canEdit} onChange={(e) => set({ lot: e.target.value })} onBlur={() => put(b.id, draft[b.id])} placeholder="ล็อต" aria-label={`ล็อต ${b.name}`} className={inp} />
                  <span className="relative">
                    <input type="date" value={n.exp ?? ''} disabled={!canEdit} onChange={(e) => { const v = { ...n, exp: e.target.value || null }; setDraft((d) => ({ ...d, [b.id]: v })); put(b.id, v); }} aria-label={`EXP ${b.name}`} className={inp} />
                    {n.exp && canEdit && <button onClick={() => { const v = { ...n, exp: null }; setDraft((d) => ({ ...d, [b.id]: v })); put(b.id, v); }} aria-label="ล้าง EXP" className="absolute right-8 top-1/2 -translate-y-1/2 text-[var(--ink-3)]"><X size={14} /></button>}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
        {err && <p className="rounded-xl bg-red-500/10 p-3 text-[var(--danger)]">{err}</p>}
        <p className="flex items-center gap-1.5 text-xs text-[var(--ink-3)]"><StickyNote size={13} />บันทึกเองทุกช่องเมื่อกดออกจากช่อง · ล็อตเป็นแค่ป้าย ไม่ได้แยกหักสต๊อก</p>
      </div>
    </Modal>
  );
}
