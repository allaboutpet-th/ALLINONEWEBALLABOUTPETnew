import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Trash2, ArrowRight, CalendarDays, Clock, LogIn, LogOut, PenLine, Search, UserRound } from 'lucide-react';
import { Avatar, Button, Modal } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { toBangkokDate, formatDuration } from '@/lib/timezone';
import type { Branch, Profile, Shift } from '@/lib/types';

interface Rec { id: string; check_in_at: string | null; check_out_at: string | null; shift_id: string | null; branch_id: string | null; note: string | null }

export interface TimeCalc {
  late: (t: Date, s: Shift | null) => number;
  early: (t: Date, s: Shift | null) => number;
  ot: (t: Date, s: Shift | null) => number;
  hours: (a: Date, b: Date) => number;
}

const WD = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
const hm = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', hour12: false }) : '');
const thDate = (ymd: string) => new Date(`${ymd}T00:00:00`).toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const shiftDay = (ymd: string, n: number) => { const d = new Date(`${ymd}T00:00:00`); d.setDate(d.getDate() + n); return toBangkokDate(d); };

/**
 * Add or fix my own check-in/out for any past day. Pick a day, see what is recorded,
 * set new in/out times, and see lateness and hours before saving. Edits are marked in the record note.
 */
export function TimeFix({ userId, shifts, branches, defaultBranch, defaultShift, calc, onClose, onSaved }: {
  userId: string; shifts: Shift[]; branches: Branch[]; defaultBranch: string | null; defaultShift: string | null;
  calc: TimeCalc; onClose: () => void; onSaved: () => void;
}) {
  const { profile } = useAuth();
  const today = toBangkokDate(new Date());
  const [who, setWho] = useState(userId);
  const [people, setPeople] = useState<Profile[]>([]);
  const [q, setQ] = useState('');
  const [day, setDay] = useState(today);
  const [recs, setRecs] = useState<Rec[]>([]);
  const [tin, setTin] = useState('');
  const [tout, setTout] = useState('');
  // Phones cannot empty a time box, so "not checked out yet" is its own switch.
  const [noOut, setNoOut] = useState(true);
  const [branch, setBranch] = useState(defaultBranch ?? '');
  const [shift, setShift] = useState(defaultShift ?? '');
  const [reason, setReason] = useState('');
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  // Everyone counted for check-in; managers fix times for any of them.
  useEffect(() => {
    supabase.from('profiles').select('*').eq('status', 'active').order('full_name')
      .then(({ data }) => setPeople(((data ?? []) as Profile[]).filter((p) => p.track_attendance !== false || p.id === userId)));
  }, [userId]);

  useEffect(() => {
    setRecs([]);
    const since = shiftDay(today, -45);
    supabase.from('attendance').select('id, check_in_at, check_out_at, shift_id, branch_id, note').eq('user_id', who)
      .gte('check_in_at', `${since}T00:00:00+07:00`).order('check_in_at', { ascending: false })
      .then(({ data }) => setRecs((data ?? []) as Rec[]));
  }, [who, today]);
  const person = people.find((p) => p.id === who);
  const nameOf = (p?: Profile) => (p ? (p.nickname ? `${p.nickname} · ${p.full_name}` : p.full_name) : '');
  const shown = q.trim() ? people.filter((p) => `${p.full_name} ${p.nickname ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())) : people;

  const byDay = useMemo(() => {
    const m = new Map<string, Rec>();
    for (const r of recs) if (r.check_in_at) { const k = toBangkokDate(new Date(r.check_in_at)); if (!m.has(k)) m.set(k, r); }
    return m;
  }, [recs]);
  const rec = byDay.get(day) ?? null;
  /** Other rows of the same day (duplicates); the one shown above is the latest check-in. */
  const dups = recs.filter((r) => r.check_in_at && toBangkokDate(new Date(r.check_in_at)) === day && r.id !== rec?.id);
  const [delId, setDelId] = useState('');
  const removeDup = async (r: Rec) => {
    if (!window.confirm(`ลบรายการซ้ำ เข้า ${hm(r.check_in_at)} · ออก ${hm(r.check_out_at) || 'ยังไม่ออก'} ?`)) return;
    setDelId(r.id); setErr('');
    const { error } = await supabase.from('attendance').delete().eq('id', r.id);
    setDelId('');
    if (error) return setErr(error.message);
    setRecs((all) => all.filter((x) => x.id !== r.id));
    onSaved();
  };

  // Picking a day loads what is recorded for it (or sensible defaults for a new entry).
  useEffect(() => {
    const s = shifts.find((x) => x.id === (rec?.shift_id ?? defaultShift));
    setTin(rec ? hm(rec.check_in_at) : s?.start_time.slice(0, 5) ?? '09:00');
    // New entries start as check-in only; the out time is filled only when someone adds it.
    setTout(rec?.check_out_at ? hm(rec.check_out_at) : s?.end_time.slice(0, 5) ?? '18:00');
    setNoOut(!rec?.check_out_at);
    if (rec?.branch_id) setBranch(rec.branch_id);
    if (rec?.shift_id) setShift(rec.shift_id);
    setOk(false); setErr('');
  }, [day, rec, shifts, defaultShift, today]);

  const days = Array.from({ length: 14 }, (_, i) => shiftDay(today, -i));
  const sh = shifts.find((s) => s.id === shift) ?? null;
  const inAt = tin ? new Date(`${day}T${tin}:00+07:00`) : null;
  // A check-out earlier than check-in is taken as after midnight.
  const outAt = !noOut && tout && inAt ? (() => { const o = new Date(`${day}T${tout}:00+07:00`); if (o <= inAt) o.setDate(o.getDate() + 1); return o; })() : null;
  const future = (inAt && inAt > new Date()) || (outAt && outAt > new Date());
  const r = inAt ? {
    late: calc.late(inAt, sh),
    early: outAt ? calc.early(outAt, sh) : 0,
    ot: outAt ? calc.ot(outAt, sh) : 0,
    hours: outAt ? calc.hours(inAt, outAt) : null,
  } : null;
  const changed = !rec || hm(rec.check_in_at) !== tin || hm(rec.check_out_at) !== (noOut ? '' : tout) || (rec.shift_id ?? '') !== shift || (rec.branch_id ?? '') !== branch;

  const save = async () => {
    if (!inAt || !r) return setErr('ใส่เวลาเข้างาน');
    if (future) return setErr('ใส่เวลาในอนาคตไม่ได้');
    if (!branch) return setErr('เลือกสาขา');
    setBusy(true); setErr('');
    const stamp = `[แก้เวลาโดย ${profile?.nickname || profile?.full_name || 'ผู้ดูแล'} ${new Date().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', dateStyle: 'short', timeStyle: 'short' })}${rec ? ` เดิม ${hm(rec.check_in_at)}–${hm(rec.check_out_at) || '?'}` : ''}]${reason.trim() ? ` ${reason.trim()}` : ''}`;
    const row = {
      shift_id: shift || null, branch_id: branch, check_in_at: inAt.toISOString(), check_out_at: outAt?.toISOString() ?? null,
      is_late: r.late > 0, late_minutes: r.late, is_early_leave: r.early > 0, early_leave_minutes: r.early,
      work_hours: r.hours ?? 0, ot_minutes: r.ot, status: 'present',
      note: [rec?.note, stamp].filter(Boolean).join('\n'),
    };
    const { error } = rec
      ? await supabase.from('attendance').update(row).eq('id', rec.id)
      : await supabase.from('attendance').insert({ ...row, user_id: who, gps_lat_in: null, gps_lng_in: null });
    setBusy(false);
    if (error) return setErr(error.message);
    onSaved(); onClose();
  };

  return (
    <Modal open onClose={onClose} title="แก้ไข / เพิ่มเวลาย้อนหลัง" subtitle="เลือกคน เลือกวัน แล้วใส่เวลาเข้า-ออกที่ถูกต้อง" icon={<PenLine size={22} />} tone="warn" size="md"
      footer={<>
        <Button variant="tertiary" onClick={onClose}>ยกเลิก</Button>
        <Button onClick={save} loading={busy} disabled={!ok || !changed || !!future || !tin}>{rec ? 'บันทึกการแก้ไข' : 'เพิ่มเวลา'}</Button>
      </>}>
      <div className="space-y-4">
        {/* 1. Person */}
        <section>
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-sm font-bold text-[var(--ink)]"><UserRound size={16} className="text-[var(--brand)]" />1. เลือกคน</p>
            {people.length > 8 && (
              <label className="flex h-9 min-w-0 max-w-[11rem] items-center gap-1.5 rounded-full bg-[var(--bg)] px-3">
                <Search size={14} className="shrink-0 text-[var(--ink-3)]" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อ" aria-label="ค้นหาชื่อพนักงาน"
                  className="min-w-0 flex-1 border-0 bg-transparent p-0 text-sm text-[var(--ink)] !shadow-none !outline-none focus:ring-0" />
              </label>
            )}
          </div>
          <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {shown.map((p) => {
              const on = p.id === who;
              return (
                <button key={p.id} type="button" onClick={() => setWho(p.id)} aria-pressed={on} title={p.full_name}
                  className={`relative flex w-[68px] shrink-0 flex-col items-center gap-1 rounded-2xl px-1 py-2 transition ${on ? 'bg-[var(--brand-50)] ring-2 ring-[var(--brand)]' : 'hover:bg-[var(--bg)]'}`}>
                  <Avatar src={p.avatar_url} name={p.full_name} size={40} />
                  <span className={`w-full truncate text-center text-[11px] leading-tight ${on ? 'font-bold text-[var(--brand-600)]' : 'text-[var(--ink-2)]'}`}>{p.id === userId ? 'ฉัน' : p.nickname || p.full_name.split(' ')[0]}</span>
                </button>
              );
            })}
            {!shown.length && <p className="py-3 text-sm text-[var(--ink-3)]">ไม่พบชื่อ</p>}
          </div>
          {person && person.id !== userId && <p className="mt-1 text-sm font-semibold text-[var(--ink)]">กำลังแก้เวลาของ <span className="text-[var(--brand)]">{nameOf(person)}</span></p>}
        </section>

        {/* 2. Day */}
        <section>
          <p className="mb-2 flex items-center gap-1.5 text-sm font-bold text-[var(--ink)]"><CalendarDays size={16} className="text-[var(--brand)]" />2. เลือกวัน</p>
          <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {days.map((d) => {
              const on = d === day;
              const has = byDay.get(d);
              const date = new Date(`${d}T00:00:00`);
              return (
                <button key={d} type="button" onClick={() => setDay(d)} aria-pressed={on} aria-label={thDate(d)}
                  className={`relative flex min-w-[54px] shrink-0 flex-col items-center rounded-2xl py-2 transition ${on ? 'text-white shadow-[0_8px_18px_rgb(var(--brand-rgb)/.35)]' : 'bg-[var(--bg)] text-[var(--ink)]'}`}>
                  {on && <motion.span layoutId="fix-day" className="absolute inset-0 rounded-2xl" style={{ background: 'var(--brand-grad)' }} transition={{ type: 'spring', stiffness: 500, damping: 36 }} />}
                  <span className={`relative text-[11px] font-semibold ${on ? 'text-white/85' : date.getDay() === 0 ? 'text-[var(--danger)]' : 'text-[var(--ink-3)]'}`}>{d === today ? 'วันนี้' : WD[date.getDay()]}</span>
                  <span className="num relative text-lg font-extrabold leading-tight">{date.getDate()}</span>
                  <span className={`relative mt-0.5 h-1.5 w-1.5 rounded-full ${has ? (has.check_out_at ? (on ? 'bg-white' : 'bg-[var(--success)]') : 'bg-amber-400') : on ? 'bg-white/40' : 'bg-[var(--line)]'}`} />
                </button>
              );
            })}
          </div>
          <label className="mt-2 flex items-center gap-2 text-sm text-[var(--ink-2)]">
            <span className="shrink-0">หรือวันอื่น</span>
            <input type="date" value={day} max={today} onChange={(e) => e.target.value && setDay(e.target.value)} className="m-input num !min-h-[40px] !py-1" />
          </label>
          <p className="mt-1.5 text-xs text-[var(--ink-3)]"><span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-[var(--success)]" />มีเข้า-ออกครบ <span className="ml-2 mr-1 inline-block h-1.5 w-1.5 rounded-full bg-amber-400" />ยังไม่มีเวลาออก</p>
        </section>

        {/* 2. What is recorded now */}
        <AnimatePresence mode="wait">
          <motion.div key={day} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }}
            className={`rounded-2xl p-3 ${rec ? 'bg-[var(--bg)]' : 'bg-sky-500/10'}`}>
            <p className="text-xs font-semibold text-[var(--ink-3)]">{thDate(day)}</p>
            {rec
              ? <p className="num mt-0.5 font-bold text-[var(--ink)]">ที่บันทึกไว้: เข้า {hm(rec.check_in_at)} · ออก {hm(rec.check_out_at) || 'ยังไม่ออก'}</p>
              : <p className="mt-0.5 font-bold text-sky-700 dark:text-sky-300">วันนี้ยังไม่มีเวลา จะเพิ่มเป็นรายการใหม่</p>}
          </motion.div>
        </AnimatePresence>
        {dups.length > 0 && (
          <div className="rounded-2xl bg-amber-400/15 p-3 ring-1 ring-inset ring-amber-400/40">
            <p className="text-xs font-bold text-amber-800 dark:text-amber-200">วันนี้มีรายการซ้ำ {dups.length} รายการ (ถูกนับในชั่วโมงทำงานด้วย) ลบอันที่ผิดได้</p>
            {dups.map((r) => (
              <div key={r.id} className="mt-2 flex items-center gap-2">
                <span className="num min-w-0 flex-1 text-sm font-semibold text-[var(--ink)]">เข้า {hm(r.check_in_at)} · ออก {hm(r.check_out_at) || 'ยังไม่ออก'}</span>
                <button type="button" disabled={!!delId} onClick={() => void removeDup(r)} className="inline-flex h-9 items-center gap-1 rounded-lg bg-[var(--danger)] px-3 text-sm font-bold text-white disabled:opacity-50"><Trash2 size={14} />{delId === r.id ? '…' : 'ลบ'}</button>
              </div>
            ))}
          </div>
        )}

        {/* 3. New times */}
        <section>
          <p className="mb-2 flex items-center gap-1.5 text-sm font-bold text-[var(--ink)]"><Clock size={16} className="text-[var(--brand)]" />3. เวลาที่ถูกต้อง</p>
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1.5">
            <TimeBox icon={<LogIn size={14} />} label="เข้างาน" value={tin} onChange={setTin} old={rec ? hm(rec.check_in_at) : ''} tone="var(--success)" />
            <ArrowRight size={18} className="text-[var(--ink-3)]" />
            {noOut ? (
              <div className="flex h-full min-h-[92px] flex-col justify-center rounded-2xl bg-[var(--bg)] p-2.5 ring-1 ring-inset ring-dashed ring-[var(--line)]">
                <span className="flex items-center gap-1 text-xs font-bold text-[var(--ink-3)]"><LogOut size={14} />ออกงาน</span>
                <span className="mt-1 text-[15px] font-bold text-[var(--ink-2)]">ยังไม่ออก</span>
                {rec?.check_out_at && <span className="num block text-[11px] text-[var(--ink-3)] line-through">{hm(rec.check_out_at)}</span>}
              </div>
            ) : <TimeBox icon={<LogOut size={14} />} label="ออกงาน" value={tout} onChange={setTout} old={rec ? hm(rec.check_out_at) : ''} tone="var(--brand)" />}
          </div>
          <label className="mt-2 flex min-h-[48px] cursor-pointer items-center justify-between gap-3 rounded-2xl bg-[var(--bg)] px-3.5">
            <span className="text-sm font-semibold text-[var(--ink)]">ยังไม่ออกงาน <span className="font-normal text-[var(--ink-3)]">(ใส่แค่เวลาเข้า)</span></span>
            <input type="checkbox" role="switch" checked={noOut} onChange={(e) => setNoOut(e.target.checked)} className="peer sr-only" />
            <span aria-hidden className="relative h-7 w-12 shrink-0 rounded-full bg-[var(--line)] transition-colors peer-checked:bg-[var(--brand)] peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--brand)] after:absolute after:left-1 after:top-1 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5" />
          </label>
          {!noOut && tout && inAt && outAt && outAt.getDate() !== inAt.getDate() && <p className="mt-1.5 text-xs font-semibold text-[var(--ink-3)]">ออกงานหลังเที่ยงคืน (วันถัดไป)</p>}
        </section>

        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[var(--ink-2)]">สาขา</span>
            <select value={branch} onChange={(e) => setBranch(e.target.value)} className="m-input">
              <option value="">เลือกสาขา</option>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[var(--ink-2)]">กะ</span>
            <select value={shift} onChange={(e) => setShift(e.target.value)} className="m-input">
              <option value="">ไม่ระบุกะ</option>
              {shifts.filter((s) => !branch || !s.branch_id || s.branch_id === branch).map((s) => <option key={s.id} value={s.id}>{s.name} ({s.start_time.slice(0, 5)}-{s.end_time.slice(0, 5)})</option>)}
            </select>
          </label>
        </div>

        {/* 4. Result preview */}
        {r && (
          <div className="flex flex-wrap gap-1.5">
            <Pill tone={r.late ? 'var(--danger)' : 'var(--success)'}>{r.late ? `สาย ${formatDuration(r.late)}` : 'เข้าตรงเวลา'}</Pill>
            {r.hours != null && <Pill tone="var(--brand)">ทำงาน {r.hours.toLocaleString('th-TH', { maximumFractionDigits: 2 })} ชม.</Pill>}
            {r.early > 0 && <Pill tone="#D97706">ออกก่อน {formatDuration(r.early)}</Pill>}
            {r.ot > 0 && <Pill tone="#7C3AED">OT {formatDuration(r.ot)}</Pill>}
            {!sh && <Pill tone="var(--ink-3)">ไม่ได้เลือกกะ ไม่คิดสาย/OT</Pill>}
          </div>
        )}

        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-[var(--ink-2)]">เหตุผล (ไม่บังคับ)</span>
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="เช่น ลืมกดออก / เน็ตหลุด" className="m-input" />
        </label>

        <label className={`flex cursor-pointer items-start gap-3 rounded-2xl p-3.5 transition-colors ${ok ? 'bg-[var(--brand-50)] ring-2 ring-[var(--brand)]' : 'bg-[var(--bg)]'}`}>
          <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 rounded accent-[var(--brand)]" />
          <span className="text-sm leading-relaxed text-[var(--ink)]">ยืนยันว่าเป็นเวลาจริง ระบบจะบันทึกว่าใครแก้และเวลาเดิมไว้ในประวัติ</span>
        </label>
        {future && <p className="text-sm font-semibold text-[var(--danger)]">ใส่เวลาในอนาคตไม่ได้</p>}
        {rec && !changed && <p className="text-sm text-[var(--ink-3)]">ยังไม่ได้เปลี่ยนเวลา</p>}
        {err && <p className="rounded-2xl bg-red-500/10 p-3 text-sm text-[var(--danger)]">{err}</p>}
      </div>
    </Modal>
  );
}

function TimeBox({ icon, label, value, onChange, old, tone }: { icon: React.ReactNode; label: string; value: string; onChange: (v: string) => void; old: string; tone: string }) {
  return (
    <label className="block min-w-0 rounded-2xl bg-[var(--surface)] p-2.5 ring-1 ring-inset ring-[var(--line)] focus-within:ring-2" style={{ ['--tw-ring-color' as string]: tone }}>
      <span className="flex items-center justify-between gap-1 text-xs font-bold" style={{ color: tone }}>
        <span className="flex items-center gap-1">{icon}{label}</span>
      </span>
      <input type="time" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}
        className="num mt-1 w-full min-w-0 border-0 bg-transparent p-0 text-[22px] font-black text-[var(--ink)] focus:ring-0" />
      {old && old !== value ? <span className="num block text-[11px] text-[var(--ink-3)] line-through">{old}</span> : <span className="block text-[11px] text-transparent">.</span>}
    </label>
  );
}

function Pill({ tone, children }: { tone: string; children: React.ReactNode }) {
  return <span className="num inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold" style={{ color: tone, background: `color-mix(in srgb, ${tone} 12%, transparent)` }}>{children}</span>;
}
