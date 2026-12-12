import { useEffect, useMemo, useState } from 'react';
import { Check, Loader2, Wand2 } from 'lucide-react';
import { Modal } from '@/components/ui';
import { Thumb, num, useStock } from './parts';
import { ZERO_ONLINE, saveProductDb, type SItem } from './data';
import { supabase } from '@/lib/supabase';
import SHEET_IMAGES from './sheetImages.json';
import { sheetCodes, sheetFormulaOf, sheetKeyOf, sheetOrdOf, sheetTabOf, tabResolver } from './sheetColors';

interface Move { item: SItem; from: string; to: string }
interface New { code: string; name: string; price: number; tab: string; formula: string; ord: number }
const NONE = 'ไม่ระบุบริษัท';

/**
 * Make the web match the stock workbook:
 *  1. save every product's company as its sheet tab (products not in the sheet follow the tab their old company went to);
 *  2. add the products the sheet has but the web does not (name, barcode, store price from the sheet).
 * Nothing changes until the button is pressed. The page already shows sheet companies / formulas / order without this.
 */
export function FixCompanies({ onClose }: { onClose: () => void }) {
  const { items, quickEdit, reload } = useStock();
  const [names, setNames] = useState<Record<string, [string, number]> | null>(null);
  const [doMove, setDoMove] = useState(true);
  const [doAdd, setDoAdd] = useState(true);
  const [doImg, setDoImg] = useState(true);
  const [replaceImg, setReplaceImg] = useState(false);
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const [msg, setMsg] = useState('');
  const [done, setDone] = useState(0);
  useEffect(() => { import('./sheetNames.json').then((m) => setNames(m.default as unknown as Record<string, [string, number]>)); }, []);

  const moves = useMemo<Move[]>(() => {
    const tab = tabResolver(items);
    return items.map((i) => ({ item: i, from: i.brand || NONE, to: tab(i) })).filter((m) => m.to && m.to !== m.from)
      .sort((a, b) => a.to.localeCompare(b.to, 'th') || a.item.name.localeCompare(b.item.name, 'th'));
  }, [items]);
  const adds = useMemo<New[]>(() => {
    if (!names) return [];
    const have = new Set(items.map((i) => sheetKeyOf([i.barcode, i.sku])).filter(Boolean));
    return sheetCodes().filter((c) => !have.has(c)).map((c) => ({
      code: c, name: names[c]?.[0] || c, price: names[c]?.[1] || 0, tab: sheetTabOf([c]), formula: sheetFormulaOf([c]), ord: sheetOrdOf([c]) ?? 0,
    })).sort((a, b) => a.tab.localeCompare(b.tab, 'th') || a.ord - b.ord);
  }, [names, items]);
  // pictures cut out of the sheet, served by the website itself (public/sheet-img/<barcode>.webp)
  const imgs = useMemo(() => {
    const have = new Set(SHEET_IMAGES as string[]);
    return items.map((i) => ({ item: i, code: sheetKeyOf([i.barcode, i.sku]) })).filter((x) => x.code && have.has(x.code) && (replaceImg || !x.item.image)
      && x.item.image !== `${location.origin}/sheet-img/${x.code}.webp`);
  }, [items, replaceImg]);
  const work = (doMove ? moves.length : 0) + (doAdd ? adds.length : 0) + (doImg ? imgs.length : 0);

  const apply = async () => {
    setState('busy'); setMsg(''); setDone(0);
    let made = 0, failed: string[] = [];
    try {
      if (doMove) {
        const by = new Map<string, string[]>();
        for (const p of moves) by.set(p.to, [...(by.get(p.to) ?? []), p.item.id]);
        for (const [to, ids] of by) { await quickEdit(ids, { brand: to }); setDone((d) => d + ids.length); }
      }
      if (doAdd) {
        for (const a of adds) {
          try {
            await saveProductDb(null, { name: a.name, brand: a.tab, category: '', sku: a.code, barcode: a.code, image: '', unit: 'piece', min: 0, cost: 0, store: a.price, online: ZERO_ONLINE });
            made++;
          } catch (e) { failed = [...failed, `${a.name}: ${e instanceof Error ? e.message : e}`]; }
          setDone((d) => d + 1);
        }
      }
      let pics = 0;
      if (doImg) {
        // over a thousand saves in a row: the network drops some ("Failed to fetch"), so each one is retried with a pause
        const put = async (x: (typeof imgs)[number]) => {
          let last = '';
          for (let t = 0; t < 5; t++) {
            if (t) await new Promise((r) => setTimeout(r, 800 * t));
            try {
              const { error } = await supabase.from('products').update({ image_url: `${location.origin}/sheet-img/${x.code}.webp` }).eq('id', x.item.id);
              if (!error) return '';
              last = error.message;
              if (!/fetch|network|timeout|5\d\d|rate/i.test(last)) break;
            } catch (e) { last = e instanceof Error ? e.message : String(e); }
          }
          return last;
        };
        for (let k = 0; k < imgs.length; k += 4) {
          const part = imgs.slice(k, k + 4);
          const res = await Promise.all(part.map(put));
          res.forEach((m, j) => { if (m) failed = [...failed, `${part[j].item.name}: ${m}`]; else pics++; });
          setDone((d) => d + part.length);
        }
      }
      if (made || pics) await reload();
      setState(failed.length ? 'error' : 'done');
      setMsg(`เรียบร้อย${doAdd ? ` · เพิ่มสินค้าใหม่ ${num(made)} รายการ` : ''}${doImg ? ` · ใส่รูป ${num(pics)} รายการ` : ''}${failed.length ? ` · ไม่สำเร็จ ${failed.length}: ${failed.slice(0, 3).join(' / ')}` : ''}`);
    } catch (e) { setState('error'); setMsg(e instanceof Error ? e.message : 'จัดไม่สำเร็จ'); }
  };

  const box = 'flex items-start gap-2 rounded-xl bg-[var(--surface)] p-3 ring-1 ring-inset ring-[var(--line)]';
  return (
    <Modal open onClose={onClose} title="ทำเว็บให้ตรงกับชีต" subtitle="บริษัท = ชื่อแท็บในชีต · เพิ่มสินค้าที่ชีตมีแต่เว็บยังไม่มี" icon={<Wand2 size={20} />} size="lg"
      footer={<div className="flex w-full flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-[var(--ink-3)]">{state === 'busy' ? `กำลังบันทึก ${num(done)} / ${num(work)}` : msg || `จะเปลี่ยน ${num(work)} รายการ`}</span>
        <div className="flex gap-2">
          <button onClick={onClose} className="h-11 rounded-xl px-4 text-sm font-semibold text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)]">{state === 'done' ? 'ปิด' : 'ยกเลิก'}</button>
          {state !== 'done' && <button disabled={!work || state === 'busy'} onClick={apply} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[var(--brand)] px-5 text-sm font-bold text-white disabled:opacity-50">{state === 'busy' ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}ทำให้ตรงชีต</button>}
        </div></div>}>
      {state === 'error' && <p className="mb-2 rounded-xl bg-red-500/10 p-3 text-sm text-[var(--danger)]">{msg}</p>}
      {!names ? <p className="py-10 text-center text-[var(--ink-3)]"><Loader2 className="mx-auto animate-spin" /></p> : (
        <>
          <div className="mb-3 grid gap-2 sm:grid-cols-3">
            <label className={box}><input type="checkbox" className="mt-1" checked={doMove} onChange={(e) => setDoMove(e.target.checked)} />
              <span><b className="text-[var(--ink)]">บันทึกบริษัทเป็นชื่อแท็บ</b><span className="block text-sm text-[var(--ink-3)]">{num(moves.length)} รายการชื่อบริษัทยังไม่ตรงแท็บ</span></span></label>
            <label className={box}><input type="checkbox" className="mt-1" checked={doAdd} onChange={(e) => setDoAdd(e.target.checked)} />
              <span><b className="text-[var(--ink)]">เพิ่มสินค้าที่มีในชีตแต่ไม่มีในเว็บ</b><span className="block text-sm text-[var(--ink-3)]">{num(adds.length)} รายการ (ชื่อ · บาร์โค้ด · ราคาหน้าร้านจากชีต, สต๊อก 0)</span></span></label>
            <label className={box}><input type="checkbox" className="mt-1" checked={doImg} onChange={(e) => setDoImg(e.target.checked)} />
              <span><b className="text-[var(--ink)]">ใส่รูปจากชีต</b><span className="block text-sm text-[var(--ink-3)]">{num(imgs.length)} รายการ{replaceImg ? '' : ' (เฉพาะที่ยังไม่มีรูป)'}</span>
                <span className="mt-1 flex items-center gap-1.5 text-xs text-[var(--ink-2)]"><input type="checkbox" checked={replaceImg} onChange={(e) => setReplaceImg(e.target.checked)} />แทนรูปเดิมด้วย</span></span></label>
          </div>
          {adds.length > 0 && (
            <>
              <p className="mb-1 text-sm font-bold text-[var(--ink)]">สินค้าใหม่จากชีต</p>
              <ul className="mb-3 max-h-[30vh] space-y-1 overflow-y-auto">
                {adds.map((a) => (
                  <li key={a.code} className="rounded-xl bg-[var(--surface)] px-3 py-1.5 text-sm ring-1 ring-inset ring-[var(--line)]">
                    <span className="block truncate font-bold text-[var(--ink)]">{a.name} <span className="font-semibold text-[var(--ink-3)]">· {a.price ? `${num(a.price)}.-` : 'ไม่มีราคา'}</span></span>
                    <span className="block truncate text-xs text-[var(--ink-3)]">{a.code} · {a.tab}{a.formula ? ` · สูตร ${a.formula}` : ''}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {moves.length > 0 && (
            <>
              <p className="mb-1 text-sm font-bold text-[var(--ink)]">ย้ายบริษัท</p>
              <ul className="max-h-[30vh] space-y-1 overflow-y-auto">
                {moves.slice(0, 300).map((p) => (
                  <li key={p.item.id} className="flex items-center gap-3 rounded-xl bg-[var(--surface)] p-1.5 ring-1 ring-inset ring-[var(--line)]">
                    <Thumb item={p.item} size={32} />
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-[var(--ink)]">{p.item.name}</span>
                      <span className="block truncate text-xs text-[var(--ink-3)]">{p.from} → <b className="text-[var(--brand-600)]">{p.to}</b></span></span>
                  </li>
                ))}
                {moves.length > 300 && <li className="py-2 text-center text-xs text-[var(--ink-3)]">และอีก {num(moves.length - 300)} รายการ</li>}
              </ul>
            </>
          )}
          {!moves.length && !adds.length && <p className="py-10 text-center text-[var(--ink-3)]">เว็บตรงกับชีตแล้ว</p>}
        </>
      )}
    </Modal>
  );
}
