import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { RefreshCw, Check, AlertCircle, UserRound, Pencil, Plus, FileUp, Clock, X } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Avatar, Button, Modal } from '@/components/ui';
import { MonthStepper } from '@/modules/salary/ui';
import { thisMonth } from '@/modules/salary/payData';
import { bangkokToday } from '@/lib/timezone';
import { EDIT_ROLES, codeColor, dayKind, parseLegend, sameName, writeCell, writeCells, tabOf, type Branch, type Person, type Schedule, type ShiftCode } from './scheduleSheet';
import { useMe, useSchedule } from './useSchedule';
import { ClaimName } from './ClaimName';
import { LeaveBook } from './LeaveBook';
import { createMonth, createNextMonth, importWorkbook, listMonths } from './workbookOps';

const WD = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
const ease = [0.22, 1, 0.36, 1] as const;

/** One code as a coloured chip. Used by the grid and the check-in card. */
export function CodeChip({ value, codes, big = false }: { value: string; codes: ShiftCode[]; big?: boolean }) {
  const kind = dayKind(value);
  if (kind === 'blank') return <span className="text-[var(--ink-3)]">·</span>;
  if (kind === 'off') return <span className={`inline-grid place-items-center rounded-lg bg-slate-500/10 font-semibold text-[var(--ink-3)] ${big ? 'h-10 min-w-[3rem] px-2 text-sm' : 'h-8 w-full text-[11px]'}`}>หยุด</span>;
  const col = codeColor(value, codes);
  return (
    <span className={`inline-grid place-items-center truncate rounded-lg font-extrabold ${big ? 'h-10 min-w-[3rem] px-2 text-base' : 'h-8 w-full px-0.5 text-[12px]'}`}
      style={{ background: `${col}1f`, color: col, boxShadow: `inset 0 0 0 1px ${col}40` }}>{value}</span>
  );
}

export function WorkSchedule() {
  const { hasRole } = useAuth();
  const canEdit = hasRole([...EDIT_ROLES]);
  const [ym, setYm] = useState(thisMonth);
  const { data, setData, error, loading, at, reload } = useSchedule(ym);
  const { me, claim, all, locked } = useMe(data);
  const [branch, setBranch] = useState('all');
  const [edit, setEdit] = useState<{ b: Branch; p: Person; day: number } | null>(null);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const [shiftOf, setShiftOf] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const [noSheets, setNoSheets] = useState(false);
  const { user } = useAuth();
  useEffect(() => { if (data || !error || !canEdit) return; void listMonths().then((m) => setNoSheets(m.sheets.length === 0)).catch(() => undefined); }, [data, error, canEdit]);
  const today = bangkokToday();
  const [people, setPeople] = useState<{ full_name: string; avatar_url: string | null; nickname?: string | null }[]>([]);
  useEffect(() => { supabase.from('profiles').select('full_name, avatar_url, nickname').eq('status', 'active').then(({ data: d }) => setPeople((d ?? []) as typeof people)); }, []);
  // Sheet row → profile: saved nickname first, then a loose name match. Staff may only read their own profile, so others show initials.
  const photoOf = (name: string) => (people.find((x) => x.nickname === name) ?? people.find((x) => !x.nickname && sameName(name, x.full_name)))?.avatar_url ?? null;
  const todayDay = today.startsWith(ym) ? Number(today.slice(8)) : 0;

  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 3000); return () => clearTimeout(t); }, [toast]);

  const shown = useMemo(() => (data?.branches ?? []).filter((b) => branch === 'all' || b.name === branch), [data, branch]);

  const ok = (text: string) => { setToast({ ok: true, text }); void reload(true); };
  const bad = (text: string) => setToast({ ok: false, text });
  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    try { await fn(); } catch (e) { bad(e instanceof Error ? e.message : 'ทำไม่สำเร็จ'); }
    setBusy('');
  };
  const addNextMonth = () => run('กำลังสร้างเดือนถัดไป…', async () => { const next = await createNextMonth(user?.id ?? null); setYm(next); setToast({ ok: true, text: `สร้างตารางงาน ${tabOf(next)} แล้ว` }); });
  const makeThisMonth = () => run('กำลังสร้างตารางงาน…', async () => { await createMonth(ym, user?.id ?? null); setToast({ ok: true, text: `สร้างตารางงาน ${tabOf(ym)} แล้ว` }); await reload(); });
  const importAll = () => { if (!window.confirm('นำเข้าตารางงาน 2569 จากไฟล์ Excel (13 เดือน)?')) return; void run('กำลังนำเข้า…', async () => { await importWorkbook(user?.id ?? null, setBusy); setNoSheets(false); await reload(); }); };
  const fmtT = (t: string) => t.replace(':', '.');
  const addShift = (b: Branch, code: string, from: string, to: string) => run('กำลังบันทึกกะ…', async () => {
    const c = code.trim();
    if (!c || !from || !to) throw new Error('ใส่รหัสกะ เวลาเข้า และเวลาเลิกให้ครบ');
    if (!b.legend) throw new Error('สาขานี้ยังไม่มีแถว "เวลาเข้างาน" ในตาราง');
    if (b.codes.some((x) => x.code.toLowerCase() === c.toLowerCase())) throw new Error(`มีกะ ${c} อยู่แล้ว`);
    const first = b.legend.cells[0] ?? { col: 3, text: '' };
    await writeCells(data!.tab, [{ row: b.legend.row, col: first.col, value: `${first.text.replace(/[\s/]+$/, '')}${first.text.trim() ? ' / ' : ''}${c} = ${fmtT(from)} - ${fmtT(to)}` }]);
    ok(`เพิ่มกะ ${c} แล้ว`);
  });
  const removeShift = (b: Branch, code: string) => { if (!b.legend || !window.confirm(`ลบกะ "${code}" ออกจากสาขา ${b.name}?`)) return; void run('กำลังลบกะ…', async () => {
    const edits = b.legend!.cells.flatMap((cell) => {
      const parts = cell.text.split('/');
      const keep = parts.filter((x) => !(parseLegend(x)[0]?.code === code));
      return keep.length === parts.length ? [] : [{ row: b.legend!.row, col: cell.col, value: keep.map((x) => x.trim()).filter(Boolean).join(' / ') }];
    });
    if (edits.length) await writeCells(data!.tab, edits);
    ok(`ลบกะ ${code} แล้ว`);
  }); };

  const save = async (value: string) => {
    if (!edit || !data) return;
    const { p, day } = edit;
    const before = p.days[day - 1];
    const patch = (v: string) => setData((d) => d && { ...d, branches: d.branches.map((b) => ({ ...b, people: b.people.map((x) => x.row === p.row ? { ...x, days: x.days.map((y, i) => (i === day - 1 ? v : y)) } : x) })) });
    patch(value); setEdit(null);
    try {
      await writeCell(data.tab, p.row, data.dayCols[day - 1], value);
      setToast({ ok: true, text: `บันทึกแล้ว · ${p.name} วันที่ ${day}` });
    } catch (e) {
      patch(before);
      setToast({ ok: false, text: e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ' });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <MonthStepper value={ym} onChange={setYm} />
        <button onClick={() => reload()} className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--surface)] px-4 text-sm font-semibold text-[var(--ink-2)] shadow-[inset_0_0_0_1px_var(--line)] hover:text-[var(--brand)]">
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />{at ? `อัปเดต ${at.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}` : 'โหลด'}
        </button>
        {canEdit && <button onClick={() => void addNextMonth()} disabled={!!busy} className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--brand)] px-4 text-sm font-bold text-white shadow-[0_6px_14px_rgb(var(--brand-rgb)/.3)] disabled:opacity-60"><Plus size={16} />เพิ่มเดือนถัดไป</button>}
        {busy && <span className="text-sm font-semibold text-[var(--ink-3)]">{busy}</span>}
      </div>

      {data && (
        <div className="no-scrollbar flex gap-2 overflow-x-auto">
          {['all', ...data.branches.map((b) => b.name)].map((n) => (
            <button key={n} onClick={() => setBranch(n)} className={`min-h-[40px] shrink-0 rounded-full px-4 text-sm font-semibold transition ${branch === n ? 'bg-[var(--brand)] text-white shadow-[0_6px_14px_rgb(var(--brand-rgb)/.3)]' : 'bg-[var(--surface)] text-[var(--ink-2)] shadow-[inset_0_0_0_1px_var(--line)]'}`}>
              {n === 'all' ? 'ทุกสาขา' : n}
            </button>
          ))}
        </div>
      )}

      {data && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--ink-2)]">
          <UserRound size={16} className="text-[var(--brand)]" />
          {me ? <>แถวของคุณ <b className="text-[var(--ink)]">{me.person.name}</b> · {me.branch.name}</> : 'ยังไม่รู้ว่าแถวไหนคือคุณ'}
          {!locked && <ClaimName all={all} claim={claim} label={me ? 'ไม่ใช่ฉัน เลือกใหม่…' : 'เลือกชื่อฉัน…'}
            className="rounded-full border-0 bg-[var(--brand-50)] py-1 pl-3 pr-8 text-sm font-semibold text-[var(--brand-600)] focus:ring-0" />}
        </div>
      )}

      {loading && !data ? <div className="space-y-3"><div className="sal-skel h-12" /><div className="sal-skel h-72" /></div>
        : error ? (
          <div className="m-card space-y-3 p-8 text-center">
            <p className="font-bold text-[var(--ink)]">{error}</p>
            {canEdit && !/ตาราง.*SQL|SQL/.test(error) && (noSheets
              ? <Button onClick={importAll} loading={!!busy}><FileUp size={16} />นำเข้าตารางงานจากไฟล์ Excel</Button>
              : <Button onClick={() => void makeThisMonth()} loading={!!busy}><Plus size={16} />สร้างตารางงานเดือนนี้ (คัดลอกจากเดือนก่อน)</Button>)}
          </div>
        )
        : shown.map((b, bi) => (
          <motion.section key={b.name} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: bi * 0.08, ease }} className="m-card overflow-hidden">
            <header className="flex flex-wrap items-center justify-between gap-2 p-4 pb-2">
              <h3 className="text-[17px] font-bold text-[var(--ink)]">สาขา {b.name} <span className="text-sm font-normal text-[var(--ink-3)]">{b.people.length} คน</span></h3>
              <div className="flex flex-wrap gap-1.5">
                {canEdit && <button onClick={() => setShiftOf(b.name)} className="inline-flex items-center gap-1 rounded-full bg-[var(--brand-50)] px-2.5 py-0.5 text-xs font-bold text-[var(--brand)] hover:brightness-95"><Clock size={12} />จัดการกะ</button>}
                {b.codes.map((c) => (
                  <span key={c.code} className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs" style={{ background: `${codeColor(c.code, b.codes)}14` }}>
                    <b style={{ color: codeColor(c.code, b.codes) }}>{c.code}</b><span className="num text-[var(--ink-2)]">{c.start ? `${c.start}–${c.end}` : c.note}</span>
                  </span>
                ))}
              </div>
            </header>
            <div className="overflow-x-auto pb-3">
              <table className="border-separate border-spacing-x-0.5 border-spacing-y-1 px-2 text-sm">
                <thead>
                  <tr>
                    <th className="sticky left-0 z-10 min-w-[9rem] bg-[var(--surface)] px-2 text-left text-xs font-semibold text-[var(--ink-3)]">พนักงาน</th>
                    {Array.from({ length: data!.days }, (_, i) => {
                      const d = i + 1, wd = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)) - 1, d).getDay();
                      return (
                        <th key={d} className={`min-w-[2.6rem] rounded-lg py-1 text-center ${d === todayDay ? 'bg-[var(--brand)] text-white' : wd === 0 ? 'text-[var(--danger)]' : 'text-[var(--ink-3)]'}`}>
                          <span className="block text-[10px] font-semibold">{WD[wd]}</span><span className="num block text-sm font-bold">{d}</span>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {b.people.map((p, pi) => {
                    const mine = me?.person.row === p.row;
                    return (
                      <motion.tr key={p.row} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: bi * 0.08 + pi * 0.03, ease }}>
                        <td className={`sticky left-0 z-10 px-2 ${mine ? 'bg-[var(--brand-50)]' : 'bg-[var(--surface)]'} rounded-l-lg`}>
                          <span className="flex items-center gap-2">
                            <Avatar src={photoOf(p.name)} name={p.name} size={30} />
                            <span>
                              <span className={`block whitespace-nowrap font-semibold ${mine ? 'text-[var(--brand)]' : 'text-[var(--ink)]'}`}>{p.name}{mine && ' (ฉัน)'}</span>
                              <span className="block whitespace-nowrap text-[11px] text-[var(--ink-3)]">ทำงาน {p.days.filter((v) => dayKind(v) === 'work').length} วัน</span>
                            </span>
                          </span>
                        </td>
                        {p.days.map((v, i) => (
                          <td key={i} className={`p-0 ${i + 1 === todayDay ? 'bg-[rgb(var(--brand-rgb)/.08)]' : ''} ${mine ? 'bg-[var(--brand-50)]' : ''}`}>
                            <button disabled={!canEdit} onClick={() => setEdit({ b, p, day: i + 1 })} aria-label={`${p.name} วันที่ ${i + 1}: ${v || 'ว่าง'}`}
                              className="block w-full rounded-lg p-0.5 transition enabled:hover:scale-110 enabled:hover:shadow-md disabled:cursor-default">
                              <CodeChip value={v} codes={b.codes} />
                            </button>
                          </td>
                        ))}
                      </motion.tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </motion.section>
        ))}

      {data && <LeaveBook data={data} canEdit={canEdit} onSaved={ok} onError={bad} />}

      {shiftOf && data && (() => {
        const b = data.branches.find((x) => x.name === shiftOf);
        return b ? <ShiftModal b={b} busy={!!busy} onClose={() => setShiftOf(null)} onAdd={(c, f, t) => addShift(b, c, f, t)} onRemove={(c) => removeShift(b, c)} /> : null;
      })()}

      {edit && data && (
        <Modal open onClose={() => setEdit(null)} size="sm" icon={<Pencil size={18} />} title={`${edit.p.name} · วันที่ ${edit.day}`}
          subtitle={`${new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)) - 1, edit.day).toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long' })} · ตอนนี้ ${edit.p.days[edit.day - 1] || 'ว่าง'}`}>
          <CodePicker codes={edit.b.codes} current={edit.p.days[edit.day - 1]} onPick={save} />
        </Modal>
      )}

      {toast && (
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} role="status"
          className={`fixed bottom-24 left-1/2 z-[90] flex -translate-x-1/2 items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold text-white shadow-xl lg:bottom-8 ${toast.ok ? 'bg-[var(--success)]' : 'bg-[var(--danger)]'}`}>
          {toast.ok ? <Check size={16} /> : <AlertCircle size={16} />}{toast.text}
        </motion.div>
      )}
    </div>
  );
}

function ShiftModal({ b, busy, onClose, onAdd, onRemove }: { b: Branch; busy: boolean; onClose: () => void; onAdd: (code: string, from: string, to: string) => void; onRemove: (code: string) => void }) {
  const [code, setCode] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  return (
    <Modal open onClose={onClose} size="sm" icon={<Clock size={18} />} title={`กะของสาขา ${b.name}`} subtitle="เพิ่มกะใหม่ หรือลบกะที่ไม่ใช้">
      <div className="space-y-3">
        <ul className="space-y-1.5">
          {b.codes.map((c) => (
            <li key={c.code} className="flex items-center gap-3 rounded-2xl bg-[var(--bg)] px-3 py-2 ring-1 ring-inset ring-[var(--line)]">
              <span className="grid h-8 min-w-[2.5rem] place-items-center rounded-lg px-2 text-sm font-extrabold" style={{ background: `${codeColor(c.code, b.codes)}1f`, color: codeColor(c.code, b.codes) }}>{c.code}</span>
              <span className="num flex-1 text-sm text-[var(--ink-2)]">{c.start ? `${c.start} – ${c.end}` : c.note}</span>
              <button aria-label={`ลบกะ ${c.code}`} disabled={busy} onClick={() => onRemove(c.code)} className="grid h-8 w-8 place-items-center rounded-full text-[var(--ink-3)] hover:text-[var(--danger)]"><X size={16} /></button>
            </li>
          ))}
          {b.codes.length === 0 && <li className="py-2 text-center text-sm text-[var(--ink-3)]">ยังไม่มีกะ</li>}
        </ul>
        <form className="space-y-2 rounded-2xl bg-[var(--brand-50)] p-3" onSubmit={(e) => { e.preventDefault(); onAdd(code, from, to); setCode(''); setFrom(''); setTo(''); }}>
          <p className="text-sm font-bold text-[var(--brand-600)]">เพิ่มกะใหม่</p>
          <div className="grid grid-cols-3 gap-2">
            <label className="text-xs font-semibold text-[var(--ink-2)]">รหัสกะ<input value={code} onChange={(e) => setCode(e.target.value)} placeholder="เช่น D" className="input-field mt-1" /></label>
            <label className="text-xs font-semibold text-[var(--ink-2)]">เข้างาน<input type="time" value={from} onChange={(e) => setFrom(e.target.value)} className="input-field mt-1" /></label>
            <label className="text-xs font-semibold text-[var(--ink-2)]">เลิกงาน<input type="time" value={to} onChange={(e) => setTo(e.target.value)} className="input-field mt-1" /></label>
          </div>
          <Button type="submit" loading={busy} disabled={!code.trim() || !from || !to}><Plus size={16} />เพิ่มกะ</Button>
        </form>
      </div>
    </Modal>
  );
}

function CodePicker({ codes, current, onPick }: { codes: ShiftCode[]; current: string; onPick: (v: string) => void }) {
  const [custom, setCustom] = useState('');
  const opts = [...codes, { code: 'off', note: 'วันหยุด' }];
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        {opts.map((c, i) => (
          <motion.button key={c.code} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: i * 0.03 }} whileTap={{ scale: 0.93 }}
            onClick={() => onPick(c.code)}
            className={`flex min-h-[64px] flex-col items-center justify-center gap-1 rounded-2xl p-2 ring-1 ring-inset transition hover:bg-[var(--bg)] ${current === c.code ? 'ring-2 ring-[var(--brand)]' : 'ring-[var(--line)]'}`}>
            <CodeChip value={c.code} codes={codes} big />
            <span className="num text-[11px] text-[var(--ink-3)]">{'start' in c && c.start ? `${c.start}–${c.end}` : c.note}</span>
          </motion.button>
        ))}
      </div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (custom.trim()) onPick(custom.trim()); }}>
        <input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="พิมพ์เอง เช่น กม9." className="input-field flex-1" />
        <Button type="submit" disabled={!custom.trim()}>ใส่</Button>
      </form>
      <button onClick={() => onPick('')} className="w-full rounded-full py-2 text-sm font-semibold text-[var(--ink-3)] hover:text-[var(--danger)]">ล้างช่องนี้</button>
    </div>
  );
}

const LEAVE_TONE: [RegExp, string][] = [[/สลับ|โอที/, '#12A150'], [/ป่วย/, '#D97706'], [/กิจ/, '#E11D74'], [/พักร้อน|พักผ่อน/, '#2F7CF6']];
const leaveColor = (t: string) => LEAVE_TONE.find(([re]) => re.test(t))?.[1] ?? '#64748B';

/** Leave log from the sheet. Pass `only` to show one person's entries (staff see only their own). */
export function LeaveList({ data, only }: { data: Schedule; only?: string }) {
  const rows = data.leaves.filter((l) => !only || sameName(l.name, only));
  const total = rows.reduce((s, l) => s + l.days, 0);
  return (
    <div>
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h3 className="text-[17px] font-bold text-[var(--ink)]">{only ? 'การลาของฉัน' : 'บันทึกการลาประจำเดือน'}</h3>
        <span className="num text-sm text-[var(--ink-3)]">รวม <b className="text-lg text-[var(--brand)]">{total}</b> วัน</span>
      </div>
      {rows.length === 0 ? <p className="py-4 text-center text-sm text-[var(--ink-3)]">{only ? 'เดือนนี้ยังไม่มีวันลา 👍' : 'ยังไม่มีบันทึกการลา'}</p> : (
        <ul className="space-y-2">
          {rows.map((l, i) => {
            const col = leaveColor(l.type);
            return (
              <motion.li key={i} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i * 0.04, 0.4), ease }}
                className="flex items-center gap-3 rounded-2xl bg-[var(--bg)] p-3 ring-1 ring-inset ring-[var(--line)]">
                <span className="num grid h-12 w-12 shrink-0 place-items-center rounded-xl text-lg font-extrabold" style={{ background: `${col}1a`, color: col }}>{l.days}<span className="-mt-2 text-[10px] font-semibold">วัน</span></span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    {!only && <b className="text-[var(--ink)]">{l.name}</b>}
                    <span className="rounded-full px-2 py-0.5 text-xs font-bold" style={{ background: `${col}1a`, color: col }}>{l.type || 'ลา'}</span>
                    <span className="num text-sm text-[var(--ink-2)]">{l.date}</span>
                  </span>
                  {l.note && <span className="mt-0.5 block text-sm text-[var(--ink-3)]">{l.note}</span>}
                </span>
              </motion.li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** History tab: leave log of the month from the sheet. Editors see everyone, staff only themselves. */
export function MyLeaves() {
  const { hasRole } = useAuth();
  const canEdit = hasRole([...EDIT_ROLES]);
  const [ym, setYm] = useState(thisMonth);
  const { data, error, loading } = useSchedule(ym);
  const { me, claim, all } = useMe(data);
  return (
    <div className="space-y-4">
      <MonthStepper value={ym} onChange={setYm} />
      {loading && !data ? <div className="sal-skel h-48" />
        : error || !data ? <div className="m-card p-8 text-center text-sm text-[var(--ink-3)]">{error || 'ไม่มีข้อมูล'}</div>
        : !canEdit && !me ? (
          <div className="m-card p-6 text-center">
            <p className="font-bold text-[var(--ink)]">เลือกชื่อของคุณในตารางก่อน</p>
            <ClaimName all={all} claim={claim} label="เลือกชื่อ…" className="input-field mx-auto mt-3 max-w-xs" />
          </div>
        ) : <section className="m-card p-4"><LeaveList data={data} only={canEdit ? undefined : me!.person.name} /></section>}
    </div>
  );
}
