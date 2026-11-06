import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { PackageOpen, Sparkles, Tag, Trash2 } from 'lucide-react';
import { Button, Modal } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import type { WithdrawType } from '@/lib/types';
import {
  CHANNELS, ZERO_ONLINE, latestLot, priceFor, lotLabel, lotsIn, planWithdraw, qtyOf, receiveTarget, suggestLotName, unitOf,
  type NewLot, type SItem,
} from './data';
import { Empty, FindProduct, PriceInputs, Stepper, toNum, toStr, SuccessBurst, Thumb, baht, ease, num, useStock } from './parts';
import { PdfImport, type PdfLine } from './PdfImport';

type Mode = 'receive' | 'withdraw';
interface Line { key: string; item: SItem; qty: number; lotId: string | null; newLot: NewLot | null }

let k = 0;
const freshLot = (item: SItem, branch: string): NewLot => {
  const l = latestLot(item, branch);
  return { name: '', cost: l?.cost ?? 0, store: l?.store ?? 0, online: l?.online ?? ZERO_ONLINE, expiry: null };
};

/**
 * Receive or withdraw desk: pick products (search or PDF), set quantities and lots, confirm once.
 * Receive: no lot picked = goes into the newest lot; "ล็อตใหม่" creates one (name required, prices start from the last lot).
 * Withdraw: no lot picked = soonest-expiring lot first.
 */
export function Desk({ mode, seed, onSeedUsed }: { mode: Mode; seed: SItem | null; onSeedUsed: () => void }) {
  const { items, branchList, receive, withdraw, demo } = useStock();
  const { activeBranch } = useAuth();
  const [branch, setBranch] = useState<string>(() => activeBranch?.id ?? branchList[0]?.id ?? '');
  const [channel, setChannel] = useState<WithdrawType>('storefront');
  const [lines, setLines] = useState<Line[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [askNames, setAskNames] = useState(false);
  const [done, setDone] = useState('');
  const R = mode === 'receive';

  useEffect(() => { if (!branch && branchList[0]) setBranch(branchList[0].id); }, [branch, branchList]);
  // Keep lines pointing at fresh item data after each save/reload.
  useEffect(() => setLines((ls) => ls.map((l) => ({ ...l, item: items.find((i) => i.id === l.item.id) ?? l.item }))), [items]);

  const add = (item: SItem, qty = 1) => setLines((ls) => {
    const at = ls.findIndex((l) => l.item.id === item.id && !l.newLot);
    if (at >= 0) return ls.map((l, n) => (n === at ? { ...l, qty: l.qty + qty } : l));
    // A product with no lot in this branch can only be received into a new lot.
    const needsNew = R && !receiveTarget(item, branch);
    return [{ key: `l${++k}`, item, qty, lotId: null, newLot: needsNew ? freshLot(item, branch) : null }, ...ls];
  });
  useEffect(() => { if (seed) { add(seed); onSeedUsed(); } }, [seed]); // eslint-disable-line react-hooks/exhaustive-deps

  const patch = (key: string, p: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)));
  const remove = (key: string) => setLines((ls) => ls.filter((l) => l.key !== key));

  const plans = lines.map((l) => { try { return R ? null : planWithdraw(l.item, branch, l.qty, l.lotId); } catch (e) { return e instanceof Error ? e.message : 'ของไม่พอ'; } });
  const blocked = plans.some((p) => typeof p === 'string');
  const units = lines.reduce((t, l) => t + l.qty, 0);
  const money = lines.reduce((t, l, n) => {
    if (R) return t + l.qty * (l.newLot?.cost ?? (l.lotId ? l.item.lots.find((x) => x.id === l.lotId)?.cost : receiveTarget(l.item, branch)?.cost) ?? 0);
    const p = plans[n];
    return t + (Array.isArray(p) ? p.reduce((s, x) => s + x.take * priceFor(x.lot, channel), 0) : 0);
  }, 0);

  const submit = async (ls = lines) => {
    if (!branch) return setErr('เลือกสาขาก่อน');
    if (R && ls.some((l) => l.newLot && !l.newLot.name.trim())) return setAskNames(true);
    setBusy(true); setErr('');
    try {
      if (R) await receive(branch, ls.map((l) => ({ item: l.item, qty: l.qty, lotId: l.lotId, newLot: l.newLot ? { ...l.newLot, name: l.newLot.name.trim() } : null })));
      else await withdraw(branch, channel, ls.map((l) => ({ item: l.item, qty: l.qty, lotId: l.lotId })));
      setDone(`${R ? 'รับเข้า' : 'เบิกออก'} ${num(ls.reduce((t, l) => t + l.qty, 0))} ชิ้นแล้ว${demo ? ' (ตัวอย่าง)' : ''}`);
      setLines([]);
    } catch (e) { setErr(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'); } finally { setBusy(false); }
  };

  const fromPdf = async (pl: PdfLine[], ch: WithdrawType | null) => {
    if (ch) setChannel(ch);
    if (R) {
      // Straight from a document: each product goes into its newest lot, or a new lot named for this month.
      await receive(branch, pl.map((l) => ({ item: l.item, qty: l.qty, lotId: null, newLot: receiveTarget(l.item, branch) ? null : { ...freshLot(l.item, branch), name: suggestLotName() } })));
    } else await withdraw(branch, ch ?? channel, pl.map((l) => ({ item: l.item, qty: l.qty, lotId: null })));
    setDone(`${R ? 'รับเข้า' : 'เบิกออก'} ${num(pl.reduce((t, l) => t + l.qty, 0))} ชิ้นแล้ว${demo ? ' (ตัวอย่าง)' : ''}`);
  };

  const sel = 'h-11 w-full rounded-xl border-0 bg-[var(--bg)] py-0 pl-3 pr-8 text-[15px] font-medium text-[var(--ink)] ring-1 ring-inset ring-[var(--line)] focus:ring-2 focus:ring-[var(--brand)]';

  return (
    <div className="space-y-3 pb-28">
      <section className="space-y-3 rounded-2xl bg-[var(--surface)] p-3 ring-1 ring-inset ring-[var(--line)] sm:p-4">
        <div className={`grid gap-2 ${R ? '' : 'sm:grid-cols-2'}`}>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[var(--ink-3)]">{R ? 'รับเข้าสาขา' : 'เบิกจากสาขา'}</span>
            <select value={branch} onChange={(e) => setBranch(e.target.value)} className={sel}>
              {branchList.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
          {!R && (
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[var(--ink-3)]">ช่องทาง</span>
              <select value={channel} onChange={(e) => setChannel(e.target.value as WithdrawType)} className={sel}>
                <optgroup label="ขาย">{CHANNELS.filter((c) => c.group === 'sell').map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</optgroup>
                <optgroup label="อื่นๆ">{CHANNELS.filter((c) => c.group === 'other').map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</optgroup>
              </select>
            </label>
          )}
        </div>
        <div className="flex gap-2">
          <div className="min-w-0 flex-1"><FindProduct branch={branch} onPick={(i) => add(i)} placeholder="ค้นหาหรือยิงบาร์โค้ด" /></div>
          <PdfImport mode={mode} branch={branch} onConfirm={fromPdf} onToList={(pl, ch) => { if (ch) setChannel(ch); pl.forEach((l) => add(l.item, l.qty)); }} />
        </div>
        <p className="text-xs text-[var(--ink-3)]">{R ? 'ไม่เลือกล็อต = เข้าล็อตล่าสุด · ของมาใหม่กด "ล็อตใหม่"' : 'ไม่เลือกล็อต = ตัดล็อตที่หมดอายุก่อน'}</p>
      </section>

      {lines.length === 0 ? (
        <div className="rounded-2xl bg-[var(--surface)] ring-1 ring-inset ring-[var(--line)]"><Empty icon={<PackageOpen size={28} />} title={items.length ? 'ยังไม่มีรายการ' : 'ยังไม่มีสินค้าในระบบ'} note={items.length ? 'ค้นหาสินค้าหรือสแกน PDF เพื่อเริ่ม' : 'สร้างสินค้าหรือรอเชื่อมชีตก่อน'} /></div>
      ) : (
        <ul className="divide-y divide-[var(--line)] overflow-hidden rounded-2xl bg-[var(--surface)] ring-1 ring-inset ring-[var(--line)]">
          <AnimatePresence initial={false}>
            {lines.map((l, n) => (
              <motion.li key={l.key} layout initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 40 }} transition={{ ease, duration: 0.3 }}
                className="p-3 sm:p-4">
                <LineCard line={l} mode={mode} branch={branch} plan={plans[n]} onPatch={(p) => patch(l.key, p)} onRemove={() => remove(l.key)} />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}

      {/* Sticky confirm bar */}
      <AnimatePresence>
        {lines.length > 0 && (
          <motion.div initial={{ y: 100 }} animate={{ y: 0 }} exit={{ y: 100 }} transition={{ type: 'spring', stiffness: 360, damping: 34 }}
            className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+72px)] z-40 px-3 lg:bottom-4 lg:left-[var(--sidenav-w,0px)]">
            <div className="mx-auto flex max-w-3xl items-center gap-3 rounded-2xl bg-[var(--surface)] p-2.5 pl-4 shadow-[0_16px_40px_-12px_rgb(0_0_0/.3)] ring-1 ring-[var(--line)]">
              <div className="min-w-0 flex-1">
                <p className="num font-semibold text-[var(--ink)]">{lines.length} รายการ · {num(units)} ชิ้น</p>
                <p className="num truncate text-xs text-[var(--ink-3)]">{R ? `ทุนรวม ${baht(Math.round(money))}` : `${CHANNELS.find((c) => c.key === channel)?.label} · มูลค่า ${baht(Math.round(money))}`}</p>
                {err && <p className="text-xs font-semibold text-[var(--danger)]">{err}</p>}
              </div>
              <Button onClick={() => submit()} loading={busy} disabled={blocked} className="min-h-[48px] shrink-0 !rounded-xl px-5">ยืนยัน{R ? 'รับเข้า' : 'เบิกออก'}</Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {askNames && <NameLots lines={lines.filter((l) => l.newLot && !l.newLot.name.trim())} onClose={() => setAskNames(false)}
        onApply={(names) => {
          const next = lines.map((l) => (names[l.key] != null && l.newLot ? { ...l, newLot: { ...l.newLot, name: names[l.key] } } : l));
          setLines(next); setAskNames(false); submit(next);
        }} />}
      <AnimatePresence>{done && <SuccessBurst text={done} onDone={() => setDone('')} />}</AnimatePresence>
    </div>
  );
}

function LineCard({ line: l, mode, branch, plan, onPatch, onRemove }: {
  line: Line; mode: Mode; branch: string; plan: ReturnType<typeof planWithdraw> | string | null; onPatch: (p: Partial<Line>) => void; onRemove: () => void;
}) {
  const R = mode === 'receive';
  const lots = lotsIn(l.item, branch).filter((x) => R || x.qty > 0).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const have = qtyOf(l.item, branch);
  const auto = R ? receiveTarget(l.item, branch) : null;
  const max = R ? undefined : l.lotId ? l.item.lots.find((x) => x.id === l.lotId)?.qty : have;
  const base = latestLot(l.item, branch);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-1 basis-56 items-center gap-3">
          <Thumb item={l.item} size={44} className="!rounded-xl" />
          <div className="min-w-0">
            <p className="line-clamp-2 text-[15px] font-semibold leading-snug text-[var(--ink)]">{l.item.name}</p>
            <p className="num text-xs text-[var(--ink-3)]">{l.item.sku || 'ไม่มี SKU'} · มี {num(have)} → {R ? num(have + l.qty) : num(Math.max(0, have - l.qty))} {unitOf(l.item)}</p>
          </div>
        </div>
        <div className="ml-auto flex items-center gap-1">
          <Stepper value={l.qty} onChange={(qty) => onPatch({ qty })} max={max} />
          <button onClick={onRemove} aria-label="ลบรายการ" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[var(--ink-3)] hover:bg-red-500/10 hover:text-[var(--danger)]"><Trash2 size={17} /></button>
        </div>
      </div>

      {/* Lot choice */}
      <div className="flex items-center gap-2">
        <span className="flex shrink-0 items-center gap-1 text-xs text-[var(--ink-3)]"><Tag size={12} />ล็อต</span>
        <div className="no-scrollbar flex min-w-0 gap-1.5 overflow-x-auto">
          {(R ? !!auto : true) && (
            <Chip on={!l.lotId && !l.newLot} onClick={() => onPatch({ lotId: null, newLot: null })}>
              อัตโนมัติ <span className="font-normal opacity-80">{R ? `· ${lotLabel(auto!)}` : '· หมดอายุก่อนออกก่อน'}</span>
            </Chip>
          )}
          {lots.map((x) => (
            <Chip key={x.id} on={l.lotId === x.id} onClick={() => onPatch({ lotId: x.id, newLot: null })}>
              {lotLabel(x)} <span className="num font-normal opacity-80">· {num(x.qty)}</span>
            </Chip>
          ))}
          {R && <Chip on={!!l.newLot} onClick={() => onPatch({ lotId: null, newLot: l.newLot ?? freshLot(l.item, branch) })} accent><Sparkles size={14} />ล็อตใหม่</Chip>}
        </div>
      </div>

      {/* Where a withdrawal will come from */}
      {!R && (typeof plan === 'string'
        ? <p className="rounded-xl bg-red-500/10 px-3 py-2 text-sm font-medium text-[var(--danger)]">{plan}</p>
        : plan && plan.length > 0 && <p className="num text-xs text-[var(--ink-3)]">ตัดจาก {plan.map((p) => `${lotLabel(p.lot)} ${p.take}`).join(' + ')}</p>)}

      {/* New lot details */}
      <AnimatePresence>
        {R && l.newLot && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="grid gap-2 rounded-2xl bg-emerald-500/5 p-3 ring-1 ring-inset ring-emerald-500/25 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-bold text-[var(--ink-2)]">ชื่อล็อตใหม่ *</span>
                <input value={l.newLot.name} onChange={(e) => onPatch({ newLot: { ...l.newLot!, name: e.target.value } })} placeholder={`เช่น ${suggestLotName()}`} className="input-field" />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-bold text-[var(--ink-2)]">วันหมดอายุ</span>
                <input type="date" value={l.newLot.expiry ?? ''} onChange={(e) => onPatch({ newLot: { ...l.newLot!, expiry: e.target.value || null } })} className="input-field" />
              </label>
              <label className="block min-w-0 rounded-2xl bg-[var(--surface)] p-2.5 ring-1 ring-inset ring-[var(--line)] sm:col-span-2">
                <span className="block text-[11px] font-bold text-[var(--ink-2)]">ทุน</span>
                <span className="flex items-baseline gap-0.5"><span className="text-sm font-bold text-[var(--ink-3)]">฿</span>
                  <input type="number" inputMode="decimal" min={0} value={l.newLot.cost || ''} onChange={(e) => onPatch({ newLot: { ...l.newLot!, cost: Number(e.target.value) || 0 } })}
                    className="num w-full min-w-0 border-0 bg-transparent p-0 text-lg font-black text-[var(--ink)] focus:ring-0" /></span>
                {base && l.newLot.cost !== base.cost && <span className="num block text-[11px] font-semibold" style={{ color: l.newLot.cost > base.cost ? 'var(--danger)' : 'var(--success)' }}>เดิม {baht(base.cost, base.cost % 1 ? 2 : 0)}</span>}
              </label>
              <div className="sm:col-span-2">
                <PriceInputs store={l.newLot.store ? String(l.newLot.store) : ''} online={toStr(l.newLot.online)} old={base ?? undefined}
                  onStore={(v) => onPatch({ newLot: { ...l.newLot!, store: Number(v) || 0 } })} onOnline={(v) => onPatch({ newLot: { ...l.newLot!, online: toNum(v) } })} />
              </div>
              <p className="text-xs text-[var(--ink-3)] sm:col-span-2">ราคาตั้งต้นดึงจากล็อตล่าสุด ถ้าเปลี่ยนก็แก้ตรงนี้ได้เลย</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Chip({ on, onClick, children, accent }: { on: boolean; onClick: () => void; children: React.ReactNode; accent?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className={`inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg px-3 text-sm transition ring-1 ring-inset ${on ? (accent ? 'bg-emerald-500/10 font-semibold text-emerald-700 ring-emerald-500/50 dark:text-emerald-300' : 'bg-[var(--brand-50)] font-semibold text-[var(--brand-600)] ring-[var(--brand)]') : accent ? 'font-medium text-emerald-700 ring-emerald-500/30 dark:text-emerald-300' : 'text-[var(--ink-2)] ring-[var(--line)]'}`}>{children}</button>
  );
}

/** Asked on confirm when a new lot has no name yet. */
function NameLots({ lines, onClose, onApply }: { lines: Line[]; onClose: () => void; onApply: (names: Record<string, string>) => void }) {
  const [names, setNames] = useState<Record<string, string>>(() => Object.fromEntries(lines.map((l) => [l.key, ''])));
  const [all, setAll] = useState(suggestLotName());
  const ready = lines.every((l) => (names[l.key] || all).trim());
  return (
    <Modal open onClose={onClose} title="ตั้งชื่อล็อตใหม่ก่อน" subtitle="ล็อตใหม่ต้องมีชื่อ เช่น เดือน/ปี" icon={<Sparkles size={20} />} tone="warn" size="md"
      footer={<><Button variant="tertiary" onClick={onClose}>กลับไปแก้</Button><Button disabled={!ready} onClick={() => onApply(Object.fromEntries(lines.map((l) => [l.key, (names[l.key] || all).trim()])))}>ใช้ชื่อนี้แล้วยืนยัน</Button></>}>
      <label className="block">
        <span className="mb-1 block text-sm font-semibold text-[var(--ink-2)]">ชื่อเดียวกันทุกตัว</span>
        <input value={all} onChange={(e) => setAll(e.target.value)} className="input-field" />
      </label>
      <ul className="mt-3 space-y-2">
        {lines.map((l) => (
          <li key={l.key} className="flex items-center gap-2">
            <Thumb item={l.item} size={36} />
            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--ink)]">{l.item.name}</span>
            <input value={names[l.key]} onChange={(e) => setNames({ ...names, [l.key]: e.target.value })} placeholder={all || 'ชื่อล็อต'} aria-label={`ชื่อล็อต ${l.item.name}`} className="input-field w-32" />
          </li>
        ))}
      </ul>
    </Modal>
  );
}
