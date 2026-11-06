import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowDownToLine, ArrowUpFromLine, Copy, History, ImageIcon, Layers, Pencil } from 'lucide-react';
import { Modal } from '@/components/ui';
import { PLATS, imageSearchUrl, lotLabel, lotsIn, qtyOf, receiveHistory, statusOf, unitOf, valueOf, type SItem } from './data';
import { ExpiryChip, PlatPrice, Prices, StatusDot, Thumb, baht, ease, num, useStock } from './parts';

type Hist = Awaited<ReturnType<typeof receiveHistory>>;

/** Everything about one product: photo, prices, stock per branch, every lot and its receive history. */
export function ProductSheet({ item, onClose, onMove }: { item: SItem; onClose: () => void; onMove: (mode: 'receive' | 'withdraw', item: SItem) => void }) {
  const { branch, branchName, branchList, edit, canEdit, demo } = useStock();
  const [hist, setHist] = useState<Hist | null>(null);
  const [copied, setCopied] = useState('');
  useEffect(() => { if (!demo) receiveHistory(item.id).then(setHist); else setHist([]); }, [item.id, demo]);

  const lots = [...lotsIn(item, branch)].sort((a, b) => (b.qty > 0 ? 1 : 0) - (a.qty > 0 ? 1 : 0) || (a.expiry ?? '9999').localeCompare(b.expiry ?? '9999'));
  const copy = (v: string) => { navigator.clipboard?.writeText(v); setCopied(v); setTimeout(() => setCopied(''), 1200); };
  const perBranch = branchList.map((b) => ({ ...b, q: qtyOf(item, b.id) })).filter((b) => item.lots.some((l) => l.branch_id === b.id));

  return (
    <Modal open onClose={onClose} title={item.name} subtitle={item.brand || undefined} size="xl">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,20rem)_1fr]">
        {/* Photo + identity */}
        <div className="space-y-3">
          <motion.div initial={{ opacity: 0, scale: 0.94, rotateY: -12 }} animate={{ opacity: 1, scale: 1, rotateY: 0 }} transition={{ ease, duration: 0.6 }}
            className="relative grid aspect-square place-items-center overflow-hidden rounded-[28px] bg-[var(--bg)] ring-1 ring-inset ring-[var(--line)]" style={{ perspective: 800 }}>
            <Thumb item={item} size={300} className="!h-full !w-full !rounded-none !ring-0" />
            <span className="absolute left-3 top-3"><StatusDot item={item} branch={branch} /></span>
          </motion.div>
          <div className="grid grid-cols-2 gap-2">
            <a href={imageSearchUrl(item)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl bg-[var(--bg)] text-sm font-semibold text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)] hover:text-[var(--brand)]">
              <ImageIcon size={16} />หารูป (ไทย)
            </a>
            <a href={imageSearchUrl(item, true)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl bg-[var(--bg)] text-sm font-semibold text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)] hover:text-[var(--brand)]">
              <ImageIcon size={16} />หารูป (ต่างประเทศ)
            </a>
          </div>
          <dl className="space-y-1.5 rounded-2xl bg-[var(--bg)] p-3 text-sm">
            {[['SKU', item.sku], ['บาร์โค้ด', item.barcode], ['หมวดหมู่', item.category], ['หน่วย', unitOf(item)], ['แจ้งเตือนเมื่อเหลือ', item.min ? `${item.min} ${unitOf(item)}` : '—']].map(([k, v]) => (
              <div key={k} className="flex items-center justify-between gap-2">
                <dt className="text-[var(--ink-3)]">{k}</dt>
                <dd className="num flex items-center gap-1 font-semibold text-[var(--ink)]">
                  {v || '—'}
                  {(k === 'SKU' || k === 'บาร์โค้ด') && v && <button onClick={() => copy(v)} aria-label={`คัดลอก${k}`} className="grid h-8 w-8 place-items-center rounded-full text-[var(--ink-3)] hover:bg-[var(--surface)]">{copied === v ? '✓' : <Copy size={14} />}</button>}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="min-w-0 space-y-4">
          <Prices item={item} size="lg" />

          <div className="grid grid-cols-3 gap-2">
            <Stat label="คงเหลือ" value={`${num(qtyOf(item, branch))}`} unit={unitOf(item)} tone={statusOf(item, branch)} />
            <Stat label="ทุนค้าง" value={baht(Math.round(valueOf(item, branch)))} />
            <Stat label="ล็อตที่มีของ" value={String(lots.filter((l) => l.qty > 0).length)} unit="ล็อต" />
          </div>

          {perBranch.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {perBranch.map((b) => <span key={b.id} className="num rounded-full bg-[var(--bg)] px-3 py-1 text-sm"><span className="text-[var(--ink-3)]">{b.name}</span> <b className="text-[var(--ink)]">{num(b.q)}</b></span>)}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <button onClick={() => onMove('receive', item)} className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-emerald-500/10 font-bold text-emerald-700 dark:text-emerald-300"><ArrowDownToLine size={18} />รับเข้า</button>
            <button onClick={() => onMove('withdraw', item)} className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[var(--brand-50)] font-bold text-[var(--brand-600)]"><ArrowUpFromLine size={18} />เบิกออก</button>
            {canEdit && <button onClick={() => edit(item)} className="col-span-2 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[var(--bg)] font-bold text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)] sm:col-span-1"><Pencil size={16} />แก้ไขสินค้า</button>}
          </div>

          {/* Lots */}
          <section>
            <h3 className="mb-2 flex items-center gap-2 font-bold text-[var(--ink)]"><Layers size={18} className="text-[var(--brand)]" />ล็อต ({lots.length})</h3>
            {lots.length === 0 ? <p className="rounded-2xl bg-[var(--bg)] p-4 text-sm text-[var(--ink-3)]">ยังไม่มีล็อต{branch ? 'ในสาขานี้' : ''} กดรับเข้าเพื่อสร้าง</p> : (
              <div className="grid gap-2 sm:grid-cols-2">
                {lots.map((l, n) => {
                  const h = (hist ?? []).filter((x) => x.lot_id === l.id);
                  return (
                    <motion.div key={l.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 * n, ease }}
                      className={`rounded-2xl p-3 ring-1 ring-inset ${l.qty > 0 ? 'bg-[var(--surface)] ring-[var(--line)]' : 'bg-[var(--bg)] opacity-70 ring-transparent'}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-[var(--ink)]">{lotLabel(l)}</p>
                          {!branch && <p className="text-xs text-[var(--ink-3)]">{branchName(l.branch_id)}</p>}
                        </div>
                        <p className="num text-right text-2xl font-black text-[var(--ink)]">{num(l.qty)}<span className="ml-1 text-xs font-semibold text-[var(--ink-3)]">{unitOf(item)}</span></p>
                      </div>
                      <div className="num mt-2 grid grid-cols-2 gap-1 text-center text-xs">
                        <span className="rounded-lg bg-[var(--bg)] py-1"><span className="block text-[var(--ink-3)]">ทุน</span><b className="text-[var(--ink)]">{baht(l.cost, l.cost % 1 ? 2 : 0)}</b></span>
                        <span className="rounded-lg bg-[var(--brand-50)] py-1"><span className="block text-[var(--brand-600)]">หน้าร้าน</span><b className="text-[var(--ink)]">{baht(l.store)}</b></span>
                      </div>
                      <div className="mt-1 grid grid-cols-2 gap-1 sm:grid-cols-4">
                        {PLATS.map((x) => <PlatPrice key={x.key} label={x.label} color={x.color} value={l.online[x.key]} small />)}
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-[var(--ink-3)]">
                        {l.expiry ? <><span>หมดอายุ {new Date(`${l.expiry}T00:00:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' })}</span>{l.qty > 0 && <ExpiryChip date={l.expiry} />}</> : <span>ไม่ระบุวันหมดอายุ</span>}
                      </div>
                      {h.length > 0 && (
                        <details className="mt-2 text-xs">
                          <summary className="flex min-h-[32px] cursor-pointer list-none items-center gap-1 font-semibold text-[var(--brand)]"><History size={13} />ประวัติรับเข้า {h.length} ครั้ง</summary>
                          <ul className="mt-1 space-y-1">
                            {h.map((x) => (
                              <li key={x.id} className="num flex justify-between gap-2 rounded-lg bg-[var(--bg)] px-2 py-1.5">
                                <span>{new Date(x.created_at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {x.creator?.full_name ?? '—'}</span>
                                <b className="text-emerald-600">+{num(x.quantity)}</b>
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </motion.div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </Modal>
  );
}

function Stat({ label, value, unit, tone }: { label: string; value: string; unit?: string; tone?: 'ok' | 'low' | 'out' }) {
  const col = tone === 'out' ? 'var(--danger)' : tone === 'low' ? '#D97706' : 'var(--ink)';
  return (
    <div className="rounded-2xl bg-[var(--bg)] p-3">
      <p className="text-xs text-[var(--ink-3)]">{label}</p>
      <p className="num truncate text-xl font-black" style={{ color: col }}>{value}{unit && <span className="ml-1 text-xs font-semibold text-[var(--ink-3)]">{unit}</span>}</p>
    </div>
  );
}
