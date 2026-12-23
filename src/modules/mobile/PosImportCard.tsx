import { useEffect, useRef, useState } from 'react';
import { FileUp, Undo2, TriangleAlert, CheckCircle2, X, ChevronDown, CalendarRange, BookOpen } from 'lucide-react';
import { useNav } from '@/components/mobile/Layout';
import { useAuth } from '@/lib/auth';
import { readPosFile, type PosFile } from './posImport';
import { loose, recentPos, savePos, undoPos, type PosUndo } from './posSave';
import { baht } from './lib';
import { isBuddy } from '@/lib/branchKind';

type Item = { days: PosFile[]; branchId: string; date: string; guessed: boolean; open?: boolean; err?: string; done?: boolean };
const thDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });
const thRange = (a: string, b: string) => (a === b ? thDate(a) : `${Number(a.slice(8))}–${thDate(b)}`);
const tot = (it: Item) => ({ net: it.days.reduce((t, d) => t + d.summary.net, 0), bills: it.days.reduce((t, d) => t + d.summary.bills, 0), items: it.days.reduce((t, d) => t + d.rows.length, 0) });

/**
 * นำเข้าออเดอร์ขายหน้าร้าน: pick the POS day files (name = สาขา_วันเดือนปี), check branch and day, save.
 * Sends the day's orders to the coupon web's ยอดขายหน้าร้าน (the sales record is not touched); every import can be taken back (ย้อน).
 */
export function PosImportCard({ fallbackBranch, onSaved }: { fallbackBranch: string | null; onSaved: () => void }) {
  const { branches, user, profile } = useAuth();
  const { go } = useNav();
  const active = branches.filter((b) => b.is_active && !isBuddy(b));
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [recent, setRecent] = useState<PosUndo[]>([]);
  const [undoing, setUndoing] = useState('');
  const input = useRef<HTMLInputElement>(null);

  const loadRecent = () => recentPos().then(setRecent).catch(() => setRecent([]));
  useEffect(() => { void loadRecent(); }, []);

  const matchBranch = (name: string) => {
    const k = loose(name);
    return active.find((b) => loose(b.name) === k) ?? active.find((b) => k && (loose(b.name).includes(k) || k.includes(loose(b.name))));
  };

  const pick = async (files: FileList | null) => {
    if (!files?.length) return;
    setMsg(null);
    const out: Item[] = [];
    for (const f of [...files]) {
      try {
        const days = await readPosFile(f);
        const b = matchBranch(days[0].branch);
        out.push({ days, branchId: b?.id ?? fallbackBranch ?? '', date: days[0].date ?? '', guessed: !b });
      } catch (e) {
        setMsg({ ok: false, text: `${f.name}: ${e instanceof Error ? e.message : 'อ่านไฟล์ไม่ได้'}` });
      }
    }
    setItems((x) => [...x, ...out]);
    if (input.current) input.current.value = '';
  };

  const saveAll = async () => {
    if (!user || busy) return;
    setBusy(true); setMsg(null);
    let ok = 0;
    const next = [...items];
    for (const [i, it] of next.entries()) {
      if (it.done) continue;
      const b = active.find((x) => x.id === it.branchId);
      if (!b || !it.date) { next[i] = { ...it, err: 'เลือกสาขาและวันที่ก่อน' }; continue; }
      try {
        const auto = matchBranch(it.days[0].branch);
        // one-day file: the day picked on screen · several days: each day as in the file
        const days = it.days.length === 1 ? [{ p: it.days[0], date: it.date }] : it.days.map((p) => ({ p, date: p.date! }));
        await savePos(days, { branchId: b.id, branchName: b.name, couponName: auto?.id === b.id ? it.days[0].branch : b.name, userId: user.id, userName: profile?.full_name ?? '' });
        next[i] = { ...it, done: true, err: undefined }; ok++;
      } catch (e) {
        next[i] = { ...it, err: e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ' };
      }
      setItems([...next]);
    }
    setItems(next.filter((x) => !x.done));
    setBusy(false);
    if (ok) { setMsg({ ok: true, text: `นำเข้าแล้ว ${ok} ไฟล์ · ออเดอร์เข้าเว็บคุมคูปอง (ยอดขายหน้าร้าน) แล้ว` }); onSaved(); void loadRecent(); }
  };

  const undo = async (u: PosUndo) => {
    if (!window.confirm(`ย้อนการนำเข้า ${u.fileName}?\nออเดอร์ของสาขา ${u.branchName} ${u.days.length > 1 ? `${u.days.length} วัน (${thRange(u.from, u.to)})` : `วันที่ ${thDate(u.from)}`} ในเว็บคุมคูปองจะกลับเป็นเหมือนก่อนนำเข้า`)) return;
    setUndoing(u.id); setMsg(null);
    try { await undoPos(u, user?.id ?? null); setMsg({ ok: true, text: `ย้อนแล้ว: ${u.fileName}` }); onSaved(); await loadRecent(); }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'ย้อนไม่สำเร็จ' }); }
    setUndoing('');
  };
  // only the newest import of a branch+day can be taken back (an older one would undo the newer file)
  const latest = new Set<string>();
  const seen = new Set<string>();
  for (const u of recent) {
    const ks = u.days.map((d) => `${u.branchId}|${d.date}`);
    if (!ks.some((k) => seen.has(k))) latest.add(u.id);
    ks.forEach((k) => seen.add(k));
  }

  return (
    <section className="m-card mt-5 space-y-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-[19px] font-semibold">นำเข้าออเดอร์ขายหน้าร้าน</h2>
          <p className="text-sm text-[var(--ink-3)]">ออเดอร์จากไฟล์เครื่องขาย ส่งเข้าเว็บคุมคูปอง (ไม่แทนการบันทึกยอดด้านบน) · ชื่อไฟล์บอกสาขาและวัน เช่น จุฬา_111269.XLS · แฟชั่น_141269.xlsx · หลายวัน: เอกมัย_01-141269.xlsx</p>
          <button type="button" onClick={() => go('sales-import-guide')} className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--link)]">
            <BookOpen size={16} />คู่มือ วิธีนำเข้าไฟล์
          </button>
        </div>
        <button type="button" onClick={() => input.current?.click()} className="m-btn inline-flex h-11 shrink-0 items-center gap-2 px-4 text-[15px]">
          <FileUp size={18} />เลือกไฟล์
        </button>
        <input ref={input} type="file" accept=".xls,.xlsx" multiple hidden onChange={(e) => void pick(e.target.files)} />
      </div>

      {items.length > 0 && (
        <div className="space-y-2">
          {items.map((it, i) => (
            <div key={`${it.days[0].fileName}-${i}`} className="rounded-2xl bg-[var(--bg)] p-3">
              <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 flex-1 truncate text-sm font-semibold">{it.days[0].fileName}</p>
                {it.days.length > 1 && <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--brand-50)] px-2 py-0.5 text-xs font-bold text-[var(--brand-600)]"><CalendarRange size={13} />นำเข้าหลายวัน · {it.days.length} วัน</span>}
                <button type="button" onClick={() => setItems((x) => x.filter((_, k) => k !== i))} aria-label="เอาไฟล์นี้ออก" className="text-[var(--ink-3)]"><X size={18} /></button>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <select value={it.branchId} onChange={(e) => setItems((x) => x.map((y, k) => (k === i ? { ...y, branchId: e.target.value, guessed: false } : y)))}
                  className={`m-input !h-10 !py-0 text-sm ${it.guessed ? 'ring-2 ring-amber-400' : ''}`} aria-label="สาขา">
                  <option value="">เลือกสาขา</option>
                  {active.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
                {it.days.length === 1
                  ? <input type="date" value={it.date} onChange={(e) => setItems((x) => x.map((y, k) => (k === i ? { ...y, date: e.target.value } : y)))} className="m-input !h-10 !py-0 text-sm" aria-label="วันที่ขาย" />
                  : <span className="m-input !flex !h-10 items-center !py-0 text-sm">{thRange(it.days[0].date!, it.days[it.days.length - 1].date!)}</span>}
              </div>
              <p className="mt-2 text-sm text-[var(--ink-2)]">
                <b className="num text-[var(--ink)]">{baht(tot(it).net)}</b> · {tot(it).bills} บิล · {tot(it).items} สินค้า
                {it.days.length === 1 && Object.keys(it.days[0].summary.payments).length > 0 && <> · {Object.entries(it.days[0].summary.payments).map(([k, v]) => `${k} ${baht(v)}`).join(' · ')}</>}
              </p>
              {it.days.length > 1 && (
                <>
                  <button type="button" onClick={() => setItems((x) => x.map((y, k) => (k === i ? { ...y, open: !y.open } : y)))} className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-[var(--link)]">
                    ยอดรายวัน <ChevronDown size={16} className={it.open ? 'rotate-180' : ''} />
                  </button>
                  {it.open && (
                    <table className="mt-1 w-full text-sm">
                      <tbody>
                        {it.days.map((d) => (
                          <tr key={d.date} className="border-b border-[var(--line)] last:border-0">
                            <td className="py-1">{thDate(d.date!)}</td>
                            <td className="num py-1 text-right">{d.summary.bills} บิล</td>
                            <td className="num py-1 text-right font-semibold">{baht(d.summary.net)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </>
              )}
              {it.guessed && <p className="mt-1 text-xs text-amber-700">หาสาขา “{it.days[0].branch}” จากชื่อไฟล์ไม่เจอ เช็คสาขาก่อนบันทึก</p>}
              {it.days.flatMap((d) => d.warnings).map((w) => <p key={w} className="mt-1 flex items-start gap-1 text-xs text-amber-700"><TriangleAlert size={14} className="mt-px shrink-0" />{w}</p>)}
              {it.err && <p className="mt-1 text-xs text-[var(--danger)]">{it.err}</p>}
            </div>
          ))}
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => void saveAll()} className="m-btn h-11 flex-1 text-[15px]">{busy ? 'กำลังนำเข้า…' : `บันทึก ${items.length} ไฟล์ (${items.reduce((t, x) => t + x.days.length, 0)} วัน)`}</button>
            <button type="button" disabled={busy} onClick={() => setItems([])} className="h-11 rounded-full px-4 text-[15px] font-semibold text-[var(--ink-2)] ring-1 ring-[var(--line)]">ยกเลิก</button>
          </div>
          <p className="text-xs text-[var(--ink-3)]">ออเดอร์ส่งเข้าเว็บคุมคูปองหัวข้อยอดขายหน้าร้าน · ไม่ใช่การบันทึกยอดขาย (ยอดประจำวันยังต้องบันทึกด้านบนเหมือนเดิม) · ไฟล์วันเดิมซ้ำจะแทนของเดิม · ไฟล์หลายวันแยกลงทีละวันตามวันที่ในบิล</p>
        </div>
      )}

      {msg && (
        <p role="status" className={`flex items-center gap-2 rounded-2xl px-4 py-3 text-sm ${msg.ok ? 'bg-green-50 text-[var(--success)]' : 'bg-red-50 text-[var(--danger)]'}`}>
          {msg.ok && <CheckCircle2 size={18} />} {msg.text}
        </p>
      )}

      {recent.length > 0 && (
        <div>
          <p className="mb-1 text-sm font-semibold text-[var(--ink-2)]">นำเข้าล่าสุด</p>
          {recent.slice(0, 10).map((u) => (
            <div key={u.id} className="flex items-center gap-2 border-b border-[var(--line)] py-2 text-sm last:border-0">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{u.branchName} · {thRange(u.from, u.to)}{u.days.length > 1 ? ` (${u.days.length} วัน)` : ''} · <span className="num">{baht(u.amount)}</span></span>
                <span className="block truncate text-xs text-[var(--ink-3)]">{u.fileName} · {new Date(u.at).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{u.by ? ` · ${u.by}` : ''}</span>
              </span>
              {latest.has(u.id) && (
                <button type="button" disabled={!!undoing} onClick={() => void undo(u)} className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full px-3 text-[13px] font-semibold text-[var(--danger)] ring-1 ring-[var(--line)]">
                  <Undo2 size={15} />{undoing === u.id ? 'กำลังย้อน…' : 'ย้อน'}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
