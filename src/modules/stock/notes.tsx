import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Loader2, Palette, Power, StickyNote } from 'lucide-react';
import { Modal } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { qtyOf, type SItem } from './data';
import { num, Thumb, useStock } from './parts';
import { parseExp } from './noteDate';

/**
 * Hand-written card notes, like the cells staff type on the stock sheet's branch cards
 * (table stock_notes, migrations 20261123100000 + 20261123110000):
 *  per branch: หมายเหตุ (shown as "!") and the two bottom cells, any text (often a lot or an EXP written their own way);
 *  a date found in those cells is kept as `exp` for the expiring list.
 *  per product, web only: ขนาดกล่อง กว้าง / ยาว / สูง / ขนาด (free text each), stored as JSON in products.box_size.
 */
export interface Note { note: string; left: string; right: string; left2: string; right2: string; colors: string[]; exp: string | null }
const EMPTY: Note = { note: '', left: '', right: '', left2: '', right2: '', colors: ['', '', '', ''], exp: null };
/** The four bottom cells in order: top-left, top-right, bottom-left, bottom-right. */
export const cellsOf = (n: Note) => [n.left, n.right, n.left2, n.right2];
export const hasCells = (n: Note) => cellsOf(n).some((t) => t.trim());
/** Colours for a cell (first is "none"). Yellow first, then the others kept in reserve. */
export const PALETTE = ['', '#FDE047', '#FDBA74', '#FCA5A5', '#86EFAC', '#7DD3FC', '#C4B5FD', '#F9A8D4', '#CBD5E1'];
const readColors = (v: string | null): string[] => { try { const a = JSON.parse(v || '[]'); return [0, 1, 2, 3].map((k) => (typeof a[k] === 'string' ? a[k] : '')); } catch { return ['', '', '', '']; } };
const firstExp = (n: Note) => { for (const t of cellsOf(n)) { const d = parseExp(t); if (d) return d; } return null; };
export interface Box { w: string; l: string; h: string; size: string; /** สูตร: name of the formula group this product belongs to (e.g. Pro Plan UR) */ formula: string; /** place among the company's products (small first); null = by size */ ord: number | null; /** where the shop dragged it inside its company; wins over the sheet's order */ pos?: number | null }
const NO_BOX: Box = { w: '', l: '', h: '', size: '', formula: '', ord: null };
const readBox = (v: string | null): Box => {
  if (!v) return NO_BOX;
  try { const o = JSON.parse(v); if (o && typeof o === 'object') return { ...NO_BOX, ...o }; } catch { /* older plain text */ }
  return { ...NO_BOX, size: v };
};
/** "30×20×15 cm · 12 ชิ้น/ลัง" */
export const boxText = (b: Box) => [[b.w, b.l, b.h].filter(Boolean).join('×'), b.size].filter(Boolean).join(' · ');

/** A product switched off (kept, not deleted): shown grey in stock with the reason. */
export interface Off { reason: string; at: string; by: string }

export interface NotesApi {
  ready: boolean;
  /** The table or a column is not there yet (run the migrations). */
  missing: boolean;
  get: (productId: string, branchId: string) => Note;
  box: (productId: string) => Box;
  /** Branches of a product with a non-empty หมายเหตุ. */
  noted: (productId: string) => string[];
  save: (productId: string, branchId: string, n: Note) => Promise<void>;
  saveBox: (productId: string, v: Box) => Promise<void>;
  /** Switched-off info of a product, or null while it is in use. */
  off: (productId: string) => Off | null;
  offMissing: boolean;
  setOff: (productId: string, v: { reason: string; by: string } | null) => Promise<void>;
  /** Open the switch-off / switch-on dialog. */
  openOff: (item: SItem) => void;
  /** Open the editor for one product. */
  open: (item: SItem) => void;
  /** Block colour of a company header (`co:<company>`) or a formula header (`fm:<company>|<formula>`), or ''. */
  colorOf: (key: string) => string;
  setColor: (key: string, hex: string) => Promise<void>;
}
const NotesCtx = createContext<NotesApi | null>(null);
// eslint-disable-next-line react-refresh/only-export-components
export const useNotes = () => useContext(NotesCtx);

// eslint-disable-next-line react-refresh/only-export-components
export const SQL_HINT = 'ฐานข้อมูลยังไม่มีที่เก็บหมายเหตุ/ขนาดกล่อง: เปิด Supabase → SQL Editor → รันไฟล์ 20261123100000_stock_notes_box_size.sql และ 20261123110000_stock_notes_free_text.sql และ 20261125100000_stock_notes_cells.sql';

const COLOR_KEY = 'stock_block_colors';

export function NotesProvider({ on, children }: { on: boolean; children: React.ReactNode }) {
  const [notes, setNotes] = useState<Map<string, Map<string, Note>>>(new Map());
  const [boxes, setBoxes] = useState<Map<string, Box>>(new Map());
  const [ready, setReady] = useState(false);
  const [missing, setMissing] = useState(false);
  const [editing, setEditing] = useState<SItem | null>(null);
  const [offs, setOffs] = useState<Map<string, Off>>(new Map());
  const [offMissing, setOffMissing] = useState(false);
  const [offItem, setOffItem] = useState<SItem | null>(null);
  const [colors, setColors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!on) return;
    (async () => {
      const m = new Map<string, Map<string, Note>>();
      for (let k = 0; ; k += 1000) {
        let { data, error } = await supabase.from('stock_notes').select('product_id, branch_id, note, lot, right_text, left2, right2, colors, exp').range(k, k + 999);
        if (error) {
          // a newer column is not there yet (or the API has not seen it): show what the older columns hold, and say what to run
          setMissing(true);
          const old = await supabase.from('stock_notes').select('product_id, branch_id, note, lot, exp').range(k, k + 999);
          if (old.error) break;
          data = old.data as typeof data; error = null;
        }
        for (const r of (data ?? []) as { product_id: string; branch_id: string; note: string; lot: string; right_text: string; left2: string; right2: string; colors: string; exp: string | null }[]) {
          const b = m.get(r.product_id) ?? new Map<string, Note>();
          b.set(r.branch_id, { note: r.note ?? '', left: r.lot ?? '', right: r.right_text ?? '', left2: r.left2 ?? '', right2: r.right2 ?? '', colors: readColors(r.colors), exp: r.exp });
          m.set(r.product_id, b);
        }
        if (!data || data.length < 1000) break;
      }
      setNotes(m);
      const bx = new Map<string, Box>();
      for (let k = 0; ; k += 1000) {
        const { data, error } = await supabase.from('products').select('id, box_size').not('box_size', 'is', null).range(k, k + 999);
        if (error) { setMissing(true); break; }
        for (const r of (data ?? []) as { id: string; box_size: string | null }[]) if (r.box_size) bx.set(r.id, readBox(r.box_size));
        if (!data || data.length < 1000) break;
      }
      setBoxes(bx);
      const om = new Map<string, Off>();
      for (let k = 0; ; k += 1000) {
        const { data, error } = await supabase.from('products').select('id, disabled_at, disabled_reason, disabled_by').not('disabled_at', 'is', null).range(k, k + 999);
        if (error) { setOffMissing(true); break; }
        for (const r of (data ?? []) as { id: string; disabled_at: string; disabled_reason: string | null; disabled_by: string | null }[]) om.set(r.id, { reason: r.disabled_reason ?? '', at: r.disabled_at, by: r.disabled_by ?? '' });
        if (!data || data.length < 1000) break;
      }
      setOffs(om);
      const { data: cs } = await supabase.from('app_settings').select('value').eq('key', COLOR_KEY).maybeSingle();
      try { setColors(JSON.parse((cs as { value: string } | null)?.value || '{}')); } catch { /* none yet */ }
      setReady(true);
    })();
  }, [on]);

  const get = useCallback((p: string, b: string) => notes.get(p)?.get(b) ?? EMPTY, [notes]);
  const box = useCallback((p: string) => boxes.get(p) ?? NO_BOX, [boxes]);
  const noted = useCallback((p: string) => [...(notes.get(p)?.entries() ?? [])].filter(([, n]) => n.note.trim()).map(([b]) => b), [notes]);
  const save = useCallback(async (p: string, b: string, n: Note) => {
    const exp = firstExp(n);
    const { data: s } = await supabase.auth.getSession();
    const { error } = await supabase.from('stock_notes').upsert({
      product_id: p, branch_id: b, note: n.note.trim(), lot: n.left.trim(), right_text: n.right.trim(), left2: n.left2.trim(), right2: n.right2.trim(), colors: n.colors.some(Boolean) ? JSON.stringify(n.colors) : '', exp,
      updated_at: new Date().toISOString(), updated_by: s.session?.user.id ?? null,
    });
    if (error) throw new Error(/stock_notes|right_text|left2|right2|colors/.test(error.message) ? SQL_HINT : error.message);
    setNotes((m) => { const c = new Map(m); const x = new Map(c.get(p) ?? []); x.set(b, { ...n, exp }); c.set(p, x); return c; });
  }, []);
  const off = useCallback((p: string) => offs.get(p) ?? null, [offs]);
  const setOff = useCallback(async (p: string, v: { reason: string; by: string } | null) => {
    const at = new Date().toISOString();
    const { error } = await supabase.from('products').update(v ? { disabled_at: at, disabled_reason: v.reason.trim() || null, disabled_by: v.by } : { disabled_at: null, disabled_reason: null, disabled_by: null }).eq('id', p);
    if (error) throw new Error(/disabled_/.test(error.message) ? 'ฐานข้อมูลยังไม่มีคอลัมน์ปิดใช้งาน: เปิด Supabase → SQL Editor → รันไฟล์ 20261124100000_products_disabled.sql' : error.message);
    setOffs((m) => { const c = new Map(m); if (v) c.set(p, { reason: v.reason.trim(), at, by: v.by }); else c.delete(p); return c; });
  }, []);
  const colorOf = useCallback((k: string) => colors[k] ?? '', [colors]);
  // The colour shows at once; the save follows. Always built from the latest colours (a ref), so quick picks never overwrite each other,
  // and a failed save puts the old colour back and tells the person why.
  const colorsRef = useRef(colors); colorsRef.current = colors;
  const setColor = useCallback(async (k: string, hex: string) => {
    const before = colorsRef.current, next = { ...before }; if (hex) next[k] = hex; else delete next[k];
    colorsRef.current = next; setColors(next);
    const { error } = await supabase.from('app_settings').upsert({ key: COLOR_KEY, value: JSON.stringify(next), updated_at: new Date().toISOString() });
    if (error) { colorsRef.current = before; setColors(before); throw new Error(error.message); }
  }, []);
  const saveBox = useCallback(async (p: string, v: Box) => {
    const empty = !boxText(v) && !v.formula.trim() && v.ord == null && v.pos == null;
    const { error } = await supabase.from('products').update({ box_size: empty ? null : JSON.stringify(v) }).eq('id', p);
    if (error) throw new Error(/box_size/.test(error.message) ? SQL_HINT : error.message);
    setBoxes((m) => { const c = new Map(m); if (empty) c.delete(p); else c.set(p, v); return c; });
  }, []);

  return (
    <NotesCtx.Provider value={{ ready, missing, get, box, noted, save, saveBox, off, offMissing, setOff, openOff: setOffItem, open: setEditing, colorOf, setColor }}>
      {children}
      {editing && <NotesEditor item={editing} onClose={() => setEditing(null)} />}
      {offItem && <OffDialog item={offItem} onClose={() => setOffItem(null)} />}
    </NotesCtx.Provider>
  );
}

/** One product: ขนาดกล่อง, and per branch หมายเหตุ and the two bottom cells. Each field saves when it loses focus. */
function NotesEditor({ item, onClose }: { item: SItem; onClose: () => void }) {
  const api = useNotes()!;
  const { branchList, canEdit } = useStock();
  const [draft, setDraft] = useState(() => Object.fromEntries(branchList.map((b) => [b.id, { ...api.get(item.id, b.id) }])) as Record<string, Note>);
  const [box, setBox] = useState<Box>(api.box(item.id));
  const { items } = useStock();
  const formulasOf = (brand: string) => [...new Set(items.filter((i) => i.brand === brand).map((i) => api.box(i.id).formula).filter(Boolean))];
  const [busy, setBusy] = useState('');
  const [pal, setPal] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const put = async (b: string, n: Note) => {
    const old = api.get(item.id, b);
    if (JSON.stringify(old) === JSON.stringify({ ...n, exp: old.exp })) return;
    setBusy(b); setErr('');
    try { await api.save(item.id, b, n); } catch (e) { setErr(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'); } finally { setBusy(''); }
  };
  const putBox = async () => {
    if (JSON.stringify(box) === JSON.stringify(api.box(item.id))) return;
    setErr('');
    try { await api.saveBox(item.id, box); } catch (e) { setErr(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'); }
  };
  const inp = 'h-10 w-full rounded-lg border-0 bg-[var(--bg)] px-2 text-sm ring-1 ring-inset ring-[var(--line)] disabled:opacity-60';
  return (
    <Modal open onClose={onClose} size="lg" title={item.name} subtitle={`${item.sku || item.barcode} · หมายเหตุและช่องล่างของการ์ด แยกตามสาขา`} icon={<Thumb item={item} size={40} className="!rounded-xl" />}>
      <div className="space-y-3 text-sm">
        {api.missing && <p className="rounded-xl bg-amber-500/10 p-3 text-amber-800 dark:text-amber-200">{SQL_HINT}</p>}
        <div>
          <p className="mb-1 font-semibold text-[var(--ink-2)]">ขนาดกล่อง <span className="font-normal text-[var(--ink-3)]">(ใช้ทุกสาขา · ใส่ตัวเลขหรือข้อความก็ได้)</span></p>
          <label className="mb-2 block"><span className="mb-0.5 block text-xs text-[var(--ink-3)]">สูตร (จัดกลุ่มขนาดต่าง ๆ ของสูตรเดียวกัน เช่น Pro Plan UR)</span>
            <input list="formula-names" value={box.formula} disabled={!canEdit} onChange={(e) => setBox((b) => ({ ...b, formula: e.target.value }))} onBlur={putBox} placeholder="เช่น Pro Plan UR" className={inp} />
            <datalist id="formula-names">{formulasOf(item.brand).map((f) => <option key={f} value={f} />)}</datalist></label>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {([['w', 'กว้าง'], ['l', 'ยาว'], ['h', 'สูง'], ['size', 'ขนาด']] as const).map(([k, label]) => (
              <label key={k} className="block"><span className="mb-0.5 block text-xs text-[var(--ink-3)]">{label}</span>
                <input value={box[k]} disabled={!canEdit} onChange={(e) => setBox((b) => ({ ...b, [k]: e.target.value }))} onBlur={putBox} placeholder={k === 'size' ? 'เช่น 12 ชิ้น/ลัง' : 'เช่น 30 cm'} className={inp} /></label>
            ))}
          </div>
        </div>
        <div className="space-y-2">
          {branchList.map((b) => {
            const n = draft[b.id] ?? EMPTY, set = (p: Partial<Note>) => setDraft((d) => ({ ...d, [b.id]: { ...n, ...p } }));
            const exp = firstExp(n);
            return (
              <div key={b.id} className="rounded-xl p-2.5 ring-1 ring-inset ring-[var(--line)]">
                <p className="mb-1.5 flex items-center gap-2 font-bold text-[var(--ink)]">{b.name} <span className="num text-xs font-normal text-[var(--ink-3)]">คงเหลือ {num(qtyOf(item, b.id))}</span>{busy === b.id && <Loader2 size={14} className="animate-spin text-[var(--ink-3)]" />}</p>
                <input value={n.note} disabled={!canEdit} onChange={(e) => set({ note: e.target.value })} onBlur={() => put(b.id, draft[b.id])} placeholder="หมายเหตุ (ขึ้นเป็น ! บนการ์ด)" aria-label={`หมายเหตุ ${b.name}`} className={`${inp} mb-2`} />
                <div className="grid grid-cols-2 gap-2">
                  {([['left', 'ซ้ายบน (เช่น ล็อต)'], ['right', 'ขวาบน (เช่น EXP 12/27)'], ['left2', 'ซ้ายล่าง'], ['right2', 'ขวาล่าง']] as const).map(([k, ph], idx) => (
                    <div key={k} className="relative">
                      <input value={n[k]} disabled={!canEdit} onChange={(e) => set({ [k]: e.target.value })} onBlur={() => put(b.id, draft[b.id])} placeholder={ph} aria-label={`ช่อง${ph} ${b.name}`}
                        className={`${inp} pr-9`} style={n.colors[idx] ? { background: n.colors[idx], color: '#111827' } : undefined} />
                      {canEdit && <button type="button" onClick={() => setPal(pal === `${b.id}:${idx}` ? null : `${b.id}:${idx}`)} aria-label={`เลือกสีช่อง${ph}`} title="เลือกสี"
                        className="absolute right-1.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-full ring-1 ring-black/15" style={{ background: n.colors[idx] || 'conic-gradient(#FDE047,#FDBA74,#FCA5A5,#C4B5FD,#7DD3FC,#86EFAC,#FDE047)' }}><Palette size={12} className="text-black/60" /></button>}
                      {pal === `${b.id}:${idx}` && (
                        <div className="absolute right-0 z-10 mt-1 flex gap-1 rounded-xl bg-[var(--surface)] p-1.5 shadow-xl ring-1 ring-[var(--line)]">
                          {PALETTE.map((c) => (
                            <button key={c || 'none'} type="button" aria-label={c ? `สี ${c}` : 'ไม่มีสี'} onClick={() => { const colors = [...n.colors]; colors[idx] = c; const nn = { ...n, colors }; setDraft((d) => ({ ...d, [b.id]: nn })); setPal(null); put(b.id, nn); }}
                              className={`h-6 w-6 rounded-full ring-1 ring-black/15 ${n.colors[idx] === c ? 'ring-2 ring-[var(--ink)]' : ''}`} style={{ background: c || 'repeating-linear-gradient(45deg,#fff,#fff 3px,#e5e7eb 3px,#e5e7eb 6px)' }} />
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                {exp && <p className="num mt-1 text-xs text-[var(--ink-3)]">เจอวันหมดอายุ {new Date(exp).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })} · ใช้ในหน้า "ใกล้หมดอายุ"</p>}
              </div>
            );
          })}
        </div>
        {err && <p className="rounded-xl bg-red-500/10 p-3 text-[var(--danger)]">{err}</p>}
        <p className="flex items-center gap-1.5 text-xs text-[var(--ink-3)]"><StickyNote size={13} />บันทึกเองเมื่อกดออกจากช่อง · ช่องล่างพิมพ์อะไรก็ได้ ถ้ามีวันที่ (เช่น 12/27, 31/12/2569) ระบบจะใช้เป็นวันหมดอายุ</p>
      </div>
    </Modal>
  );
}

const REASONS = ['เลิกขาย', 'หมดถาวร / ไม่สั่งแล้ว', 'รอสินค้าล็อตใหม่', 'ซ้ำ / รหัสผิด', 'ผู้ผลิตเลิกผลิต'];

/** Switch a product off (grey in stock, with a reason) or back on. Nothing is deleted. */
function OffDialog({ item, onClose }: { item: SItem; onClose: () => void }) {
  const api = useNotes()!;
  const { userName } = useStock();
  const cur = api.off(item.id);
  const [reason, setReason] = useState(cur?.reason ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async (turnOff: boolean) => {
    setBusy(true); setErr('');
    try { await api.setOff(item.id, turnOff ? { reason, by: userName.replace(/^เว็บ:/, '') } : null); onClose(); }
    catch (e) { setErr(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'); setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} size="md" title={cur ? 'เปิดใช้งานสินค้า' : 'ปิดใช้งานสินค้า'} subtitle={`${item.name} · ${item.sku || item.barcode}`} icon={<Thumb item={item} size={40} className="!rounded-xl" />}>
      <div className="space-y-3 text-sm">
        {cur ? (
          <p className="rounded-xl bg-[var(--bg)] p-3 text-[var(--ink-2)]">ปิดไว้เมื่อ {new Date(cur.at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })}{cur.by ? ` โดย ${cur.by}` : ''}<br />เหตุผล: <b>{cur.reason || 'ไม่ได้ระบุ'}</b></p>
        ) : (
          <p className="text-[var(--ink-3)]">สินค้ายังอยู่ในระบบและยอดสต๊อกไม่เปลี่ยน แต่จะเป็นสีเทาในหน้าสต๊อก และมีเตือนตอนยิง เปิดกลับมาใช้ได้ทุกเมื่อ</p>
        )}
        {!cur && (
          <>
            <label className="block"><span className="mb-1 block font-semibold text-[var(--ink-2)]">เหตุผล <span className="font-normal text-[var(--ink-3)]">(ไม่บังคับ)</span></span>
              <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} placeholder="เช่น เลิกขาย / ซัพไม่ผลิตแล้ว" className="w-full rounded-xl border-0 bg-[var(--bg)] p-2.5 ring-1 ring-inset ring-[var(--line)]" /></label>
            <div className="flex flex-wrap gap-1.5">{REASONS.map((r) => <button key={r} type="button" onClick={() => setReason(r)} className="rounded-full bg-[var(--bg)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)] hover:text-[var(--ink)]">{r}</button>)}</div>
          </>
        )}
        {err && <p className="rounded-xl bg-red-500/10 p-3 text-[var(--danger)]">{err}</p>}
        <button onClick={() => go(!cur)} disabled={busy} className={`flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl text-sm font-bold text-white disabled:opacity-60 ${cur ? 'bg-[#16A34A]' : 'bg-[#475569]'}`}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Power size={16} />}{cur ? 'เปิดใช้งานอีกครั้ง' : 'ปิดใช้งานสินค้านี้'}
        </button>
      </div>
    </Modal>
  );
}
