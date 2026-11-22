import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, RefreshCw } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { baht, num, useStock } from './parts';
import { OUT_CHANNELS } from './scan/channels';
import { parseReason } from './scan/reason';

interface Move { id: string; created_at: string; created_by: string | null; branch_id: string; product_id: string; movement_type: string; quantity: number; unit_price: number | null; total_amount: number | null; reason: string | null }

/** Midnight-to-midnight of a day in local (Thai) time, as ISO strings. */
const dayRange = (d: string) => { const from = new Date(`${d}T00:00:00`); const to = new Date(from); to.setDate(to.getDate() + 1); return [from.toISOString(), to.toISOString()] as const; };
const today = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
const shift = (d: string, n: number) => { const t = new Date(`${d}T12:00:00`); t.setDate(t.getDate() + n); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };

interface Agg { out: number; outBaht: number; in: number; cancel: number; cancelPcs: number }
const blank = (): Agg => ({ out: 0, outBaht: 0, in: 0, cancel: 0, cancelPcs: 0 });

/**
 * One day of scanning: pieces out (and baht), pieces in, and cancels, by person, by counter and by channel.
 * Counts scans made on the web and in the sheets; imported history is left out.
 */
export function DailySummary() {
  const { branchList, demo } = useStock();
  const [day, setDay] = useState(today());
  const [branch, setBranch] = useState('');
  const [rows, setRows] = useState<Move[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    if (demo) return;
    setBusy(true); setErr('');
    try {
      const [from, to] = dayRange(day);
      const out: Move[] = [];
      for (let k = 0; ; k += 1000) {
        let q = supabase.from('stock_movements').select('id, created_at, created_by, branch_id, product_id, movement_type, quantity, unit_price, total_amount, reason')
          .in('movement_type', ['withdraw', 'receive']).gte('created_at', from).lt('created_at', to).order('created_at').range(k, k + 999);
        if (branch) q = q.eq('branch_id', branch);
        const { data, error } = await q;
        if (error) throw new Error(error.message);
        out.push(...((data ?? []) as Move[]));
        if (!data || data.length < 1000) break;
      }
      const scans = out.filter((m) => !(m.reason ?? '').includes('นำเข้า['));
      setRows(scans);
      const ids = [...new Set(scans.map((m) => m.created_by).filter((x): x is string => !!x))];
      if (ids.length) {
        const { data: ps } = await supabase.from('profiles').select('id, full_name, nickname').in('id', ids);
        setNames(Object.fromEntries(((ps ?? []) as { id: string; full_name: string | null; nickname: string | null }[]).map((p) => [p.id, p.nickname || p.full_name || ''])));
      }
    } catch (e) { setErr(e instanceof Error ? e.message : 'โหลดไม่สำเร็จ'); } finally { setBusy(false); }
  }, [day, branch, demo]);
  useEffect(() => { load(); }, [load]);

  const sum = useMemo(() => {
    const total = blank(), people = new Map<string, Agg>(), counters = new Map<string, Agg>(), chans = new Map<string, Agg>();
    const add = (map: Map<string, Agg>, k: string, f: (a: Agg) => void) => { const a = map.get(k) ?? blank(); f(a); map.set(k, a); };
    for (const m of rows) {
      const p = parseReason(m.reason), isOut = m.movement_type === 'withdraw';
      const who = p.who || (m.created_by && names[m.created_by]) || 'ไม่ทราบ';
      const counter = `${branchList.find((b) => b.id === m.branch_id)?.name ?? ''} · ${p.counter || (p.viaSheet ? 'ชีต' : 'หน้าร้าน')}`;
      const ch = p.ch || '(ไม่ระบุ)';
      const f = (a: Agg) => {
        if (p.cancelled) { a.cancel++; a.cancelPcs += p.cancelled; return; }
        if (isOut) { a.out += m.quantity; a.outBaht += Number(m.total_amount ?? 0); } else a.in += m.quantity;
      };
      f(total); add(people, who, f); add(counters, counter, f); add(chans, `${isOut ? 'out' : 'in'}|${ch}`, f);
    }
    const sort = (m: Map<string, Agg>) => [...m.entries()].sort((a, b) => b[1].out + b[1].in - (a[1].out + a[1].in));
    return { total, people: sort(people), counters: sort(counters), chans: sort(chans) };
  }, [rows, names, branchList]);

  const th = 'px-3 py-2 text-left text-xs font-bold text-[var(--ink-3)]', td = 'px-3 py-2 border-t border-[var(--line)]';
  const Table = ({ title, list, label }: { title: string; list: [string, Agg][]; label: (k: string) => React.ReactNode }) => (
    <section className="overflow-hidden rounded-2xl bg-[var(--surface)] ring-1 ring-inset ring-[var(--line)]">
      <p className="border-b border-[var(--line)] px-4 py-2.5 text-sm font-bold text-[var(--ink)]">{title}</p>
      {list.length === 0 ? <p className="px-4 py-6 text-center text-sm text-[var(--ink-3)]">ยังไม่มีรายการ</p> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-sm">
            <thead><tr><th className={th}></th><th className={`${th} text-right`}>เบิกออก (ชิ้น)</th><th className={`${th} text-right`}>ยอดขาย</th><th className={`${th} text-right`}>รับเข้า (ชิ้น)</th><th className={`${th} text-right`}>ยกเลิก</th></tr></thead>
            <tbody>
              {list.map(([k, a]) => (
                <tr key={k}>
                  <td className={`${td} font-semibold text-[var(--ink)]`}>{label(k)}</td>
                  <td className={`${td} num text-right font-bold text-[#DC2626]`}>{a.out ? num(a.out) : '—'}</td>
                  <td className={`${td} num text-right`}>{a.outBaht ? baht(a.outBaht) : '—'}</td>
                  <td className={`${td} num text-right font-bold text-[#16A34A]`}>{a.in ? num(a.in) : '—'}</td>
                  <td className={`${td} num text-right text-[var(--ink-3)]`}>{a.cancel ? `${num(a.cancel)} (${num(a.cancelPcs)} ชิ้น)` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );

  const nice = new Date(`${day}T12:00:00`).toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <div className="space-y-3 pb-8">
      <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-[var(--surface)] p-3 ring-1 ring-inset ring-[var(--line)]">
        <button onClick={() => setDay(shift(day, -1))} aria-label="วันก่อน" className="grid h-10 w-10 place-items-center rounded-xl hover:bg-[var(--bg)]"><ChevronLeft size={18} /></button>
        <input type="date" value={day} max={today()} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label="วันที่" className="h-10 rounded-xl border-0 bg-[var(--bg)] text-sm font-semibold ring-1 ring-inset ring-[var(--line)]" />
        <button onClick={() => setDay(shift(day, 1))} disabled={day >= today()} aria-label="วันถัดไป" className="grid h-10 w-10 place-items-center rounded-xl hover:bg-[var(--bg)] disabled:opacity-40"><ChevronRight size={18} /></button>
        {day !== today() && <button onClick={() => setDay(today())} className="min-h-[40px] rounded-xl px-3 text-sm font-semibold text-[var(--brand-600)] hover:bg-[var(--bg)]">วันนี้</button>}
        <select value={branch} onChange={(e) => setBranch(e.target.value)} aria-label="สาขา" className="h-10 rounded-xl border-0 bg-[var(--bg)] text-sm font-semibold ring-1 ring-inset ring-[var(--line)]">
          <option value="">ทุกสาขา</option>
          {branchList.map((b) => <option key={b.id} value={b.id}>สาขา {b.name}</option>)}
        </select>
        <p className="ml-auto text-sm text-[var(--ink-3)]">{nice}</p>
        <button onClick={load} aria-label="โหลดใหม่" className="grid h-10 w-10 place-items-center rounded-xl text-[var(--ink-3)] hover:bg-[var(--bg)]">{busy ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}</button>
      </div>
      {demo && <p className="rounded-xl bg-[var(--bg)] p-3 text-sm text-[var(--ink-3)]">โหมดตัวอย่างไม่มีสรุป</p>}
      {err && <p className="rounded-xl bg-red-500/10 p-3 text-sm text-[var(--danger)]">{err}</p>}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ['เบิกออก', `${num(sum.total.out)} ชิ้น`, '#DC2626'],
          ['ยอดขาย (เบิกออก)', baht(sum.total.outBaht), 'var(--ink)'],
          ['รับเข้า', `${num(sum.total.in)} ชิ้น`, '#16A34A'],
          ['ยกเลิก', `${num(sum.total.cancel)} รายการ · ${num(sum.total.cancelPcs)} ชิ้น`, 'var(--ink-3)'],
        ].map(([k, v, c]) => (
          <div key={k} className="rounded-2xl bg-[var(--surface)] p-3 ring-1 ring-inset ring-[var(--line)]">
            <p className="text-xs text-[var(--ink-3)]">{k}</p>
            <p className="num mt-0.5 text-xl font-bold" style={{ color: c }}>{v}</p>
          </div>
        ))}
      </div>

      <Table title="แยกตามคนยิง" list={sum.people} label={(k) => k} />
      <Table title="แยกตามเคาต์เตอร์" list={sum.counters} label={(k) => k} />
      <Table title="แยกตามช่องทาง" list={sum.chans} label={(k) => {
        const [t, name] = k.split('|'); const c = OUT_CHANNELS.find((x) => x.name === name);
        return <span className="inline-flex items-center gap-1.5"><span className={`text-[11px] font-bold ${t === 'out' ? 'text-[#DC2626]' : 'text-[#16A34A]'}`}>{t === 'out' ? 'ออก' : 'เข้า'}</span><span className="rounded px-1.5 py-px text-xs font-bold" style={c ? { background: c.bg, color: c.fg } : undefined}>{name}</span></span>;
      }} />
      <p className="px-1 text-xs text-[var(--ink-3)]">นับรายการที่ยิงในเว็บและที่ดึงมาจากชีต (ไม่นับประวัติที่นำเข้าจากไฟล์) · เคาต์เตอร์ของรายการเก่าที่ยังไม่ได้เก็บชื่อเคาต์เตอร์จะนับเป็น "หน้าร้าน"</p>
    </div>
  );
}
