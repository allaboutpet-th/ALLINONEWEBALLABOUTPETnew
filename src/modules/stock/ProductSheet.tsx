import { useEffect, useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, Check, Copy, History, ImageIcon, Pencil } from 'lucide-react';
import { Modal } from '@/components/ui';
import { PLATS, daysTo, imageSearchUrl, lotLabel, lotsIn, qtyOf, receiveHistory, statusOf, unitOf, valueOf, type SItem } from './data';
import { Prices, Thumb, baht, num, useStock } from './parts';

type Hist = Awaited<ReturnType<typeof receiveHistory>>;
const QTY_COLOR = { ok: 'var(--ink)', low: '#B45309', out: 'var(--danger)' } as const;
const thDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });

/** One product: prices, stock, every lot (with its receive history), and the details. Plain sections, one accent. */
export function ProductSheet({ item, onClose, onMove }: { item: SItem; onClose: () => void; onMove: (mode: 'receive' | 'withdraw', item: SItem) => void }) {
  const { branch, branchName, branchList, edit, canEdit, demo } = useStock();
  const [hist, setHist] = useState<Hist>([]);
  const [copied, setCopied] = useState('');
  useEffect(() => { if (!demo) receiveHistory(item.id).then(setHist); }, [item.id, demo]);

  const lots = [...lotsIn(item, branch)].sort((a, b) => (b.qty > 0 ? 1 : 0) - (a.qty > 0 ? 1 : 0) || (a.expiry ?? '9999').localeCompare(b.expiry ?? '9999'));
  const copy = (v: string) => { navigator.clipboard?.writeText(v); setCopied(v); setTimeout(() => setCopied(''), 1200); };
  const perBranch = branchList.map((b) => ({ ...b, q: qtyOf(item, b.id) })).filter((b) => item.lots.some((l) => l.branch_id === b.id));
  const q = qtyOf(item, branch);
  const btn = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors';

  return (
    <Modal open onClose={onClose} title={item.name} subtitle={[item.brand, item.sku].filter(Boolean).join(' · ') || undefined} size="xl">
      <div className="space-y-5">
        {/* Top: photo + key numbers + actions */}
        <div className="flex flex-col gap-4 sm:flex-row">
          <div className="grid h-40 shrink-0 place-items-center overflow-hidden rounded-2xl bg-[var(--bg)] ring-1 ring-inset ring-[var(--line)] sm:h-44 sm:w-44">
            <Thumb item={item} size={176} className="!h-full !w-full !rounded-none !ring-0" />
          </div>
          <div className="min-w-0 flex-1 space-y-3">
            <div className="grid grid-cols-3 divide-x divide-[var(--line)] rounded-2xl bg-[var(--bg)] py-3">
              <Num label="คงเหลือ" value={num(q)} unit={unitOf(item)} color={QTY_COLOR[statusOf(item, branch)]} />
              <Num label="ทุนค้าง" value={baht(Math.round(valueOf(item, branch)))} />
              <Num label="ล็อตที่มีของ" value={String(lots.filter((l) => l.qty > 0).length)} unit="ล็อต" />
            </div>
            {perBranch.length > 1 && (
              <p className="num text-sm text-[var(--ink-3)]">{perBranch.map((b) => `${b.name} ${num(b.q)}`).join(' · ')}</p>
            )}
            <div className="flex flex-wrap gap-2">
              <button onClick={() => onMove('receive', item)} className={`${btn} bg-[var(--brand)] text-white hover:brightness-105`}><ArrowDownToLine size={17} />รับเข้า</button>
              <button onClick={() => onMove('withdraw', item)} className={`${btn} bg-[var(--brand-50)] text-[var(--brand-600)] hover:brightness-95`}><ArrowUpFromLine size={17} />เบิกออก</button>
              {canEdit && <button onClick={() => edit(item)} className={`${btn} text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)] hover:bg-[var(--bg)]`}><Pencil size={15} />แก้ไข</button>}
            </div>
          </div>
        </div>

        {/* Prices */}
        <section>
          <h3 className="mb-2 text-sm font-semibold text-[var(--ink-2)]">ราคาขาย</h3>
          <Prices item={item} size="lg" />
        </section>

        {/* Lots as rows */}
        <section>
          <h3 className="mb-2 text-sm font-semibold text-[var(--ink-2)]">ล็อต <span className="num font-normal text-[var(--ink-3)]">{lots.length}</span></h3>
          {lots.length === 0 ? <p className="rounded-xl bg-[var(--bg)] p-4 text-sm text-[var(--ink-3)]">ยังไม่มีล็อต{branch ? 'ในสาขานี้' : ''} กดรับเข้าเพื่อสร้าง</p> : (
            <div className="overflow-hidden rounded-2xl ring-1 ring-inset ring-[var(--line)]">
              <div className="hidden grid-cols-[minmax(0,1fr)_5rem_5.5rem_5.5rem_7rem] gap-3 border-b border-[var(--line)] bg-[var(--bg)] px-4 py-2 text-xs text-[var(--ink-3)] sm:grid">
                <span>ล็อต</span><span className="text-right">คงเหลือ</span><span className="text-right">ทุน</span><span className="text-right">หน้าร้าน</span><span className="text-right">หมดอายุ</span>
              </div>
              <ul className="divide-y divide-[var(--line)]">
                {lots.map((l) => {
                  const h = hist.filter((x) => x.lot_id === l.id);
                  const d = l.expiry ? daysTo(l.expiry) : null;
                  const expColor = d == null || l.qty <= 0 ? 'var(--ink-3)' : d <= 30 ? 'var(--danger)' : d <= 90 ? '#B45309' : 'var(--ink-2)';
                  return (
                    <li key={l.id} className={`px-4 py-3 ${l.qty > 0 ? '' : 'opacity-60'}`}>
                      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 sm:grid-cols-[minmax(0,1fr)_5rem_5.5rem_5.5rem_7rem] sm:items-center">
                        <span className="min-w-0">
                          <span className="block font-semibold text-[var(--ink)]">{lotLabel(l)}</span>
                          {!branch && <span className="block text-xs text-[var(--ink-3)]">{branchName(l.branch_id)}</span>}
                        </span>
                        <span className="num text-right font-bold text-[var(--ink)]">{num(l.qty)} <span className="text-xs font-normal text-[var(--ink-3)]">{unitOf(item)}</span></span>
                        <span className="num text-sm text-[var(--ink-2)] sm:text-right"><span className="sm:hidden">ทุน </span>{baht(l.cost, l.cost % 1 ? 2 : 0)}</span>
                        <span className="num text-right text-sm text-[var(--ink)] sm:text-right"><span className="sm:hidden text-[var(--ink-3)]">หน้าร้าน </span>{baht(l.store)}</span>
                        <span className="num col-span-2 text-sm sm:col-span-1 sm:text-right" style={{ color: expColor }}>
                          {l.expiry ? <>{thDate(l.expiry)}{d != null && l.qty > 0 && d <= 90 && <span className="ml-1 text-xs">({d < 0 ? 'หมดแล้ว' : `${d} วัน`})</span>}</> : 'ไม่ระบุวันหมดอายุ'}
                        </span>
                      </div>
                      <p className="num mt-1 text-xs text-[var(--ink-3)]">{PLATS.map((x) => `${x.label} ${l.online[x.key] ? baht(l.online[x.key]) : '—'}`).join(' · ')}</p>
                      {h.length > 0 && (
                        <details className="mt-1 text-xs">
                          <summary className="inline-flex min-h-[32px] cursor-pointer list-none items-center gap-1 font-medium text-[var(--brand)]"><History size={13} />รับเข้า {h.length} ครั้ง</summary>
                          <ul className="mt-1 space-y-0.5 text-[var(--ink-2)]">
                            {h.map((x) => (
                              <li key={x.id} className="num flex justify-between gap-2">
                                <span>{new Date(x.created_at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {x.creator?.full_name ?? '—'}</span>
                                <span className="font-semibold text-[var(--success)]">+{num(x.quantity)}</span>
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>

        {/* Details */}
        <section className="grid gap-4 sm:grid-cols-[1fr_auto]">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
            {[['SKU', item.sku], ['บาร์โค้ด', item.barcode], ['หมวดหมู่', item.category], ['หน่วย', unitOf(item)], ['แจ้งเตือนเมื่อเหลือ', item.min ? `${item.min} ${unitOf(item)}` : 'ไม่ตั้ง']].map(([k, v]) => (
              <div key={k} className="min-w-0">
                <dt className="text-xs text-[var(--ink-3)]">{k}</dt>
                <dd className="num flex items-center gap-1 font-medium text-[var(--ink)]">
                  <span className="truncate">{v || '—'}</span>
                  {(k === 'SKU' || k === 'บาร์โค้ด') && v && (
                    <button onClick={() => copy(v)} aria-label={`คัดลอก${k}`} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[var(--ink-3)] hover:bg-[var(--bg)]">
                      {copied === v ? <Check size={14} /> : <Copy size={14} />}
                    </button>
                  )}
                </dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap items-start gap-2 text-sm">
            <a href={imageSearchUrl(item)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)] hover:text-[var(--brand)]"><ImageIcon size={15} />หารูป (ไทย)</a>
            <a href={imageSearchUrl(item, true)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)] hover:text-[var(--brand)]"><ImageIcon size={15} />ต่างประเทศ</a>
          </div>
        </section>
      </div>
    </Modal>
  );
}

function Num({ label, value, unit, color }: { label: string; value: string; unit?: string; color?: string }) {
  return (
    <div className="min-w-0 px-3 text-center">
      <p className="text-xs text-[var(--ink-3)]">{label}</p>
      <p className="num truncate text-lg font-bold" style={{ color: color ?? 'var(--ink)' }}>{value}{unit && <span className="ml-1 text-xs font-normal text-[var(--ink-3)]">{unit}</span>}</p>
    </div>
  );
}
