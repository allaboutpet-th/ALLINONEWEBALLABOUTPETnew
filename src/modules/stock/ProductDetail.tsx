import { useEffect, useMemo, useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, History, Loader2, Pencil, SlidersHorizontal, Undo2 } from 'lucide-react';
import { Modal } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { lotLabel, lotsIn, priceOf, qtyOf, type SItem } from './data';
import { Thumb, baht, num, useStock } from './parts';
import { IN_CHANNELS, OUT_CHANNELS } from './scan/channels';
import { parseReason } from './scan/reason';
import { setLotExpiry, withExpiry } from './scan/scanDb';

interface Move {
  id: string; created_at: string; movement_type: string; quantity: number; unit_price: number | null; unit_cost: number | null;
  withdraw_type: string | null; reason: string | null; branch_id: string | null;
  creator: { full_name: string | null; nickname?: string | null } | null;
}

const PAGE = 100;
const fee = (name: string) => OUT_CHANNELS.find((c) => c.name === name)?.fee ?? 0;

/**
 * Everything about one product: prices per platform with fee, profit and margin,
 * stock per branch and lot, and every scan in/out (when, who, which branch, which channel).
 */
export function ProductDetail({ item, onClose, onEdit }: { item: SItem; onClose: () => void; onEdit?: () => void }) {
  const { branchList, demo, canEdit, mutate } = useStock();
  const p = priceOf(item);
  const [expErr, setExpErr] = useState('');
  const saveExpiry = async (lotId: string, d: string) => {
    setExpErr('');
    try { if (!demo) await setLotExpiry(lotId, d || null); mutate((it) => withExpiry(it, item.id, lotId, d || null)); }
    catch (e) { setExpErr(e instanceof Error ? e.message : 'บันทึกวันหมดอายุไม่สำเร็จ'); }
  };
  const [moves, setMoves] = useState<Move[]>([]);
  const [loading, setLoading] = useState(!demo);
  const [more, setMore] = useState(false);
  const [err, setErr] = useState('');
  const [fb, setFb] = useState('');                                   // branch filter
  const [ft, setFt] = useState<'' | 'withdraw' | 'receive' | 'adjust'>(''); // type filter

  const load = async (from: number) => {
    setLoading(true); setErr('');
    const q = (who: string) => supabase.from('stock_movements')
      .select(`id, created_at, movement_type, quantity, unit_price, unit_cost, withdraw_type, reason, branch_id, creator:profiles!stock_movements_created_by_fkey(${who})`)
      .eq('product_id', item.id).order('created_at', { ascending: false }).range(from, from + PAGE - 1);
    let { data, error } = await q('full_name, nickname');
    if (error && /nickname/.test(error.message)) ({ data, error } = await q('full_name')); // older database without nicknames
    if (error) setErr(error.message);
    const rows = (data ?? []) as unknown as Move[];
    setMoves((m) => (from ? [...m, ...rows] : rows));
    setMore(rows.length === PAGE);
    setLoading(false);
  };
  useEffect(() => { if (!demo) load(0); }, [item.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const bname = (id: string | null) => branchList.find((b) => b.id === id)?.name ?? '—';
  const shown = moves.filter((m) => (!fb || m.branch_id === fb) && (!ft || m.movement_type === ft));
  // Totals of what was loaded: out / in per branch.
  const perBranch = useMemo(() => branchList.map((b) => {
    const mine = moves.filter((m) => m.branch_id === b.id);
    return { ...b, out: mine.filter((m) => m.movement_type === 'withdraw').reduce((s, m) => s + m.quantity, 0), in: mine.filter((m) => m.movement_type === 'receive').reduce((s, m) => s + m.quantity, 0) };
  }), [moves, branchList]);

  const rows = [
    { name: 'หน้าร้าน', color: '#F97316', price: p.store, fee: 0 },
    { name: 'Shopee', color: '#EE4D2D', price: p.online.shopee, fee: fee('Shopee') },
    { name: 'Lazada', color: '#1A3DD8', price: p.online.lazada, fee: fee('Lazada') },
    { name: 'TikTok', color: '#111111', price: p.online.tiktok, fee: fee('Tiktok') },
    { name: 'LINE', color: '#06C755', price: p.online.line, fee: 0 },
  ];
  const total = qtyOf(item, null);

  return (
    <Modal open onClose={onClose} size="xl" title={item.name} subtitle={`${item.sku || item.barcode} · บริษัท ${item.brand || '—'}`}
      icon={<Thumb item={item} size={40} className="!rounded-xl" />}
      footer={onEdit ? <button onClick={onEdit} className="inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 font-semibold text-[var(--brand-600)] hover:bg-[var(--brand-50)]"><Pencil size={16} />แก้ไขข้อมูลสินค้า</button> : undefined}>
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-[180px_minmax(0,1fr)]">
          <div className="hidden aspect-square place-items-center rounded-2xl bg-white p-2 ring-1 ring-inset ring-[var(--line)] sm:grid"><Thumb item={item} size={170} className="!h-full !w-full !ring-0" /></div>

          {/* Prices, fee, profit, margin */}
          <section>
            <h3 className="mb-2 text-sm font-bold text-[var(--ink)]">ราคาแต่ละช่องทาง · ทุน <span className="num text-[var(--brand-600)]">{baht(p.cost, p.cost % 1 ? 2 : 0)}</span></h3>
            <div className="overflow-x-auto rounded-xl ring-1 ring-inset ring-[var(--line)]">
              <table className="w-full min-w-[420px] text-sm">
                <thead className="bg-[var(--bg)] text-xs text-[var(--ink-3)]">
                  <tr><th className="px-3 py-2 text-left">ช่องทาง</th><th className="px-2 text-right">ราคา</th><th className="px-2 text-right">ค่าธรรมเนียม</th><th className="px-2 text-right">รับสุทธิ</th><th className="px-2 text-right">กำไร</th><th className="px-3 text-right">มาจิ้น</th></tr>
                </thead>
                <tbody className="num">
                  {rows.map((r) => {
                    const f = (r.price * r.fee) / 100, net = r.price - f, profit = net - p.cost, mg = r.price ? (profit / r.price) * 100 : 0;
                    return (
                      <tr key={r.name} className="border-t border-[var(--line)]">
                        <td className="px-3 py-2 font-semibold text-[var(--ink)]"><span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: r.color }} />{r.name}</td>
                        <td className="px-2 text-right font-bold text-[var(--ink)]">{r.price ? baht(r.price) : '—'}</td>
                        <td className="px-2 text-right text-[var(--ink-3)]">{r.price ? `${r.fee}% · ${baht(Math.round(f))}` : '—'}</td>
                        <td className="px-2 text-right">{r.price ? baht(Math.round(net)) : '—'}</td>
                        <td className={`px-2 text-right font-bold ${profit < 0 ? 'text-[var(--danger)]' : 'text-emerald-600'}`}>{r.price ? baht(Math.round(profit)) : '—'}</td>
                        <td className={`px-3 text-right font-black ${mg < 0 ? 'text-[var(--danger)]' : mg < 15 ? 'text-amber-600' : 'text-emerald-600'}`}>{r.price ? `${mg.toFixed(1)}%` : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-1.5 text-xs text-[var(--ink-3)]">มาจิ้น = (ราคา − ค่าธรรมเนียม − ทุน) ÷ ราคา · ค่าธรรมเนียมตามช่องทางในหน้ายิง</p>
          </section>
        </div>

        {/* Stock per branch and lot */}
        <section>
          {expErr && <p className="mb-2 rounded-lg bg-red-500/10 p-2 text-xs text-[var(--danger)]">{expErr}</p>}
          <h3 className="mb-2 text-sm font-bold text-[var(--ink)]">คงเหลือแต่ละสาขา · รวม <span className={`num ${total < 0 ? 'text-[var(--danger)]' : ''}`}>{num(total)}</span> ชิ้น</h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {branchList.map((b) => {
              const q = qtyOf(item, b.id), lots = lotsIn(item, b.id).filter((l) => l.qty !== 0);
              const pb = perBranch.find((x) => x.id === b.id);
              return (
                <div key={b.id} className="rounded-xl bg-[var(--bg)] p-2.5 ring-1 ring-inset ring-[var(--line)]">
                  <p className="text-xs font-bold text-[var(--ink-3)]">{b.name}</p>
                  <p className={`num text-2xl font-black ${q < 0 ? 'text-[var(--danger)]' : q === 0 ? 'text-[var(--ink-3)]' : 'text-[var(--ink)]'}`}>{num(q)}</p>
                  {lots.map((l) => (
                    <div key={l.id} className="mt-1 text-[11px] text-[var(--ink-3)]">
                      <p className="num truncate">{lotLabel(l)} · {num(l.qty)} ชิ้น</p>
                      {canEdit
                        ? <label className="flex items-center gap-1">EXP <input type="date" defaultValue={l.expiry ?? ''} onChange={(e) => saveExpiry(l.id, e.target.value)} aria-label={`วันหมดอายุ ${lotLabel(l)}`}
                            className="h-7 min-w-0 flex-1 rounded-md border-0 bg-[var(--surface)] px-1 text-[11px] ring-1 ring-inset ring-[var(--line)]" /></label>
                        : l.expiry && <p className="num">EXP {new Date(l.expiry).toLocaleDateString('th-TH', { day: '2-digit', month: '2-digit', year: '2-digit' })}</p>}
                    </div>
                  ))}
                  {pb && (pb.out > 0 || pb.in > 0) && <p className="num mt-1 text-[11px] font-semibold text-[var(--ink-2)]"><span className="text-red-600">ออก {num(pb.out)}</span> · <span className="text-emerald-600">เข้า {num(pb.in)}</span></p>}
                </div>
              );
            })}
          </div>
        </section>

        {/* History */}
        <section>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-[var(--ink)]"><History size={16} />ประวัติการยิงเข้า-ออก</h3>
            <select value={fb} onChange={(e) => setFb(e.target.value)} aria-label="กรองสาขา" className="ml-auto h-9 rounded-lg border-0 bg-[var(--bg)] text-sm ring-1 ring-inset ring-[var(--line)]">
              <option value="">ทุกสาขา</option>{branchList.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <select value={ft} onChange={(e) => setFt(e.target.value as typeof ft)} aria-label="กรองประเภท" className="h-9 rounded-lg border-0 bg-[var(--bg)] text-sm ring-1 ring-inset ring-[var(--line)]">
              <option value="">ทุกประเภท</option><option value="withdraw">เบิกออก</option><option value="receive">รับเข้า</option><option value="adjust">ออดิต</option>
            </select>
          </div>
          {demo ? <p className="rounded-xl bg-[var(--bg)] p-4 text-center text-sm text-[var(--ink-3)]">ข้อมูลตัวอย่าง ไม่มีประวัติ</p> : err ? <p className="rounded-xl bg-red-500/10 p-3 text-sm text-[var(--danger)]">โหลดประวัติไม่สำเร็จ: {err}</p> : (
            <div className="overflow-x-auto rounded-xl ring-1 ring-inset ring-[var(--line)]">
              <table className="w-full min-w-[620px] text-sm">
                <thead className="bg-[var(--bg)] text-xs text-[var(--ink-3)]">
                  <tr><th className="px-3 py-2 text-left">วันที่-เวลา</th><th className="px-2 text-left">ประเภท</th><th className="px-2 text-left">สาขา</th><th className="px-2 text-left">ช่องทาง / รายละเอียด</th><th className="px-2 text-right">จำนวน</th><th className="px-2 text-right">ราคา/ชิ้น</th><th className="px-3 text-left">ผู้ยิง</th></tr>
                </thead>
                <tbody>
                  {shown.map((m) => {
                    const t = m.movement_type, r = parseReason(m.reason), off = r.cancelled > 0;
                    const ui = r.back ? { label: r.reason === 'หักจากยกเลิก' ? 'หักคืนจากยกเลิก' : 'คืนจากยกเลิก', icon: Undo2, color: '#059669', sign: r.reason === 'หักจากยกเลิก' ? '−' : '+' }
                      : t === 'withdraw' ? { label: 'เบิกออก', icon: ArrowUpFromLine, color: '#DC2626', sign: '−' } : t === 'receive' ? { label: 'รับเข้า', icon: ArrowDownToLine, color: '#16A34A', sign: '+' } : { label: 'ออดิต', icon: SlidersHorizontal, color: '#7C3AED', sign: '±' };
                    const who = r.backBy || r.who || m.creator?.nickname || m.creator?.full_name || '—';
                    const c = [...OUT_CHANNELS, ...IN_CHANNELS].find((x) => x.name === r.ch);
                    const detail = r.scan || r.back
                      ? <span className="inline-flex flex-wrap items-center gap-1">{r.ch && <span className="rounded px-1.5 py-px text-[11px] font-bold" style={c ? { background: c.bg, color: c.fg } : undefined}>{r.ch}</span>}{r.lot && <span>ล็อต{r.lot}</span>}{r.counter && <span>· {r.counter}</span>}{r.viaSheet && <span className="text-emerald-600">· ยิงในชีต</span>}{r.file && <span className="text-sky-600">· นำเข้า</span>}{off && <span className="font-bold text-[var(--danger)] [text-decoration:none]">ยกเลิกแล้ว{r.cancelledBy ? ` โดย ${r.cancelledBy}` : ''}</span>}</span>
                      : (m.reason ?? '—');
                    return (
                      <tr key={m.id} className={`border-t border-[var(--line)] ${off ? 'opacity-55 [&>td]:line-through' : r.back ? 'bg-emerald-500/5' : ''}`}>
                        <td className="num whitespace-nowrap px-3 py-2 text-[var(--ink-2)]">{new Date(m.created_at).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' })}</td>
                        <td className="px-2"><span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-bold" style={{ color: ui.color, background: `${ui.color}14` }}><ui.icon size={12} />{ui.label}</span></td>
                        <td className="whitespace-nowrap px-2 font-semibold text-[var(--ink)]">{bname(m.branch_id)}</td>
                        <td className="max-w-[300px] px-2 text-[var(--ink-2)]" title={m.reason ?? ''}>{detail}</td>
                        <td className="num px-2 text-right font-black" style={{ color: ui.color }}>{ui.sign}{num(off ? r.cancelled : m.quantity)}</td>
                        <td className="num px-2 text-right text-[var(--ink-2)]">{t === 'withdraw' ? (m.unit_price ? baht(m.unit_price) : '—') : m.unit_cost ? baht(m.unit_cost) : '—'}</td>
                        <td className="whitespace-nowrap px-3 font-semibold text-[var(--ink)]">{who}</td>
                      </tr>
                    );
                  })}
                  {!loading && shown.length === 0 && <tr><td colSpan={7} className="px-3 py-8 text-center text-[var(--ink-3)]">ยังไม่มีประวัติ{fb || ft ? 'ตามตัวกรองนี้' : ''}</td></tr>}
                </tbody>
              </table>
              {(loading || more) && (
                <div className="flex justify-center border-t border-[var(--line)] p-2">
                  {loading ? <Loader2 size={18} className="animate-spin text-[var(--ink-3)]" /> : <button onClick={() => load(moves.length)} className="min-h-[40px] rounded-lg px-4 text-sm font-semibold text-[var(--brand-600)] hover:bg-[var(--brand-50)]">โหลดเพิ่ม</button>}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </Modal>
  );
}
