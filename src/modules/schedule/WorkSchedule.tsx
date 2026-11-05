import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { RefreshCw, ExternalLink, Settings2, Copy, Check, AlertCircle, UserRound, Pencil } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Avatar, Button, Modal } from '@/components/ui';
import { MonthStepper } from '@/modules/salary/ui';
import { thisMonth } from '@/modules/salary/payData';
import { bangkokToday } from '@/lib/timezone';
import { EDIT_ROLES, SCHEDULE_SHEET_URL, SCRIPT_URL_KEY, codeColor, dayKind, getScriptUrl, sameName, writeCells, type Branch, type Person, type Schedule, type ShiftCode } from './scheduleSheet';
import appSettingsSql from '../../../supabase/migrations/20261103090000_create_app_settings.sql?raw';
import { useMe, useSchedule } from './useSchedule';
import { ClaimName } from './ClaimName';
import gsCode from './apps-script.gs?raw';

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
  const [scriptUrl, setScriptUrl] = useState<string | null>(null);
  const [setup, setSetup] = useState(false);
  const [edit, setEdit] = useState<{ b: Branch; p: Person; day: number } | null>(null);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const today = bangkokToday();
  const [people, setPeople] = useState<{ full_name: string; avatar_url: string | null; nickname?: string | null }[]>([]);
  useEffect(() => { supabase.from('profiles').select('full_name, avatar_url, nickname').eq('status', 'active').then(({ data: d }) => setPeople((d ?? []) as typeof people)); }, []);
  // Sheet row → profile: saved nickname first, then a loose name match. Staff may only read their own profile, so others show initials.
  const photoOf = (name: string) => (people.find((x) => x.nickname === name) ?? people.find((x) => !x.nickname && sameName(name, x.full_name)))?.avatar_url ?? null;
  const todayDay = today.startsWith(ym) ? Number(today.slice(8)) : 0;

  useEffect(() => { if (canEdit) getScriptUrl().then(setScriptUrl); }, [canEdit]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 3000); return () => clearTimeout(t); }, [toast]);

  const shown = useMemo(() => (data?.branches ?? []).filter((b) => branch === 'all' || b.name === branch), [data, branch]);

  const save = async (value: string) => {
    if (!edit || !data || !scriptUrl) return;
    const { p, day } = edit;
    const before = p.days[day - 1];
    const patch = (v: string) => setData((d) => d && { ...d, branches: d.branches.map((b) => ({ ...b, people: b.people.map((x) => x.row === p.row ? { ...x, days: x.days.map((y, i) => (i === day - 1 ? v : y)) } : x) })) });
    patch(value); setEdit(null);
    try {
      await writeCells(scriptUrl, data.tab, [{ row: p.row, col: data.dayCols[day - 1], value }]);
      setToast({ ok: true, text: `บันทึกลงชีตแล้ว · ${p.name} วันที่ ${day}` });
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
        {canEdit && <>
          <a href={SCHEDULE_SHEET_URL} target="_blank" rel="noreferrer" className="inline-flex min-h-[44px] items-center gap-2 rounded-full px-3 text-sm font-semibold text-[var(--link)] hover:underline"><ExternalLink size={16} />เปิดชีต</a>
          <button onClick={() => setSetup(true)} className="ml-auto inline-flex min-h-[44px] items-center gap-2 rounded-full px-3 text-sm font-semibold text-[var(--ink-2)] hover:text-[var(--brand)]">
            <Settings2 size={16} />{scriptUrl ? 'เชื่อมชีตแล้ว' : 'ตั้งค่าการเชื่อมชีต'}
          </button>
        </>}
      </div>

      {canEdit && !scriptUrl && (
        <p className="flex items-start gap-2 rounded-2xl bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-300">
          <AlertCircle size={16} className="mt-0.5 shrink-0" />ตอนนี้ดูได้อย่างเดียว ต้องเชื่อมสคริปต์ก่อนถึงจะแก้จากเว็บแล้วเขียนลงชีตได้ กด "ตั้งค่าการเชื่อมชีต"
        </p>
      )}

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
        : error ? <div className="m-card p-8 text-center"><p className="font-bold text-[var(--ink)]">{error}</p><p className="mt-1 text-sm text-[var(--ink-3)]">ชีตต้องมีแท็บชื่อเดือนนี้ และแชร์แบบทุกคนที่มีลิงก์ดูได้</p></div>
        : shown.map((b, bi) => (
          <motion.section key={b.name} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: bi * 0.08, ease }} className="m-card overflow-hidden">
            <header className="flex flex-wrap items-center justify-between gap-2 p-4 pb-2">
              <h3 className="text-[17px] font-bold text-[var(--ink)]">สาขา {b.name} <span className="text-sm font-normal text-[var(--ink-3)]">{b.people.length} คน</span></h3>
              <div className="flex flex-wrap gap-1.5">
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

      {edit && data && (
        <Modal open onClose={() => setEdit(null)} size="sm" icon={<Pencil size={18} />} title={`${edit.p.name} · วันที่ ${edit.day}`}
          subtitle={`${new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)) - 1, edit.day).toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long' })} · ตอนนี้ ${edit.p.days[edit.day - 1] || 'ว่าง'}`}>
          {!scriptUrl ? <p className="text-sm text-[var(--ink-2)]">ยังไม่ได้เชื่อมสคริปต์ แก้ในชีตได้เลย หรือกด "ตั้งค่าการเชื่อมชีต"</p> : (
            <CodePicker codes={edit.b.codes} current={edit.p.days[edit.day - 1]} onPick={save} />
          )}
        </Modal>
      )}

      {setup && <SetupModal url={scriptUrl} onClose={() => setSetup(false)} onSaved={(u) => { setScriptUrl(u); setSetup(false); }} />}

      {toast && (
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} role="status"
          className={`fixed bottom-24 left-1/2 z-[90] flex -translate-x-1/2 items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold text-white shadow-xl lg:bottom-8 ${toast.ok ? 'bg-[var(--success)]' : 'bg-[var(--danger)]'}`}>
          {toast.ok ? <Check size={16} /> : <AlertCircle size={16} />}{toast.text}
        </motion.div>
      )}
    </div>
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

function SetupModal({ url, onClose, onSaved }: { url: string | null; onClose: () => void; onSaved: (u: string) => void }) {
  const [v, setV] = useState(url ?? '');
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<'table' | 'perm' | null>(null);
  const saveUrl = async () => {
    if (!/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/.test(v.trim())) return setMsg('ลิงก์ต้องเป็น https://script.google.com/macros/s/…/exec');
    setBusy(true); setMsg('');
    const test = await fetch(v.trim()).then((r) => r.json()).catch(() => null);
    if (!test?.ok) { setBusy(false); return setMsg('เรียกสคริปต์ไม่ได้ ตรวจว่า Deploy แบบ Anyone แล้ว'); }
    const { data: row, error } = await supabase.from('app_settings').upsert({ key: SCRIPT_URL_KEY, value: v.trim(), updated_at: new Date().toISOString() }).select('key');
    setBusy(false);
    if (error?.code === '42P01' || error?.code === 'PGRST205') return setProblem('table');
    if (error || !row?.length) return setProblem('perm');
    onSaved(v.trim());
  };
  return (
    <Modal open onClose={onClose} size="lg" icon={<Settings2 size={18} />} title="เชื่อมเว็บกับชีตตารางงาน" subtitle={`ทำครั้งเดียว ใช้เวลาราว 3 นาที${url ? ' · เชื่อมแล้ว' : ''}`}
      footer={<><Button variant="tertiary" onClick={onClose}>ปิด</Button><Button onClick={saveUrl} loading={busy}>ทดสอบและบันทึก</Button></>}>
      <ol className="list-decimal space-y-2 pl-5 text-sm text-[var(--ink-2)]">
        <li>เปิดชีต แล้วไปที่ <b>ส่วนขยาย › Apps Script</b> ลบโค้ดเดิม วางโค้ดด้านล่าง แล้วกดบันทึก</li>
        <li><b>Project Settings › Script properties</b> เพิ่ม <code>SUPABASE_URL</code> และ <code>SUPABASE_KEY</code> (คีย์ publishable/anon เท่านั้น)</li>
        <li><b>Deploy › New deployment › Web app</b> เลือก Execute as: <b>Me</b> และ Who has access: <b>Anyone</b></li>
        <li>คัดลอกลิงก์ Web app มาวางด้านล่าง</li>
      </ol>
      <div className="relative mt-3">
        <pre className="max-h-40 overflow-auto rounded-2xl bg-[var(--bg)] p-3 text-[11px] leading-relaxed text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)]">{gsCode}</pre>
        <button onClick={() => { navigator.clipboard.writeText(gsCode); setCopied(true); }} className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-[var(--brand)] px-3 py-1 text-xs font-semibold text-white">
          {copied ? <Check size={12} /> : <Copy size={12} />}{copied ? 'คัดลอกแล้ว' : 'คัดลอกโค้ด'}
        </button>
      </div>
      <input value={v} onChange={(e) => setV(e.target.value)} placeholder="https://script.google.com/macros/s/…/exec" className="input-field mt-3" />
      {msg && <p className="mt-2 text-sm text-[var(--danger)]">{msg}</p>}
      {problem === 'table' && (
        <div className="mt-3 rounded-2xl bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">
          <b>ฐานข้อมูลยังไม่มีตาราง app_settings</b> เปิด Supabase › SQL Editor วางโค้ดนี้แล้วกด Run จากนั้นกด "ทดสอบและบันทึก" อีกครั้ง
          <button onClick={() => navigator.clipboard.writeText(appSettingsSql)} className="mt-2 flex items-center gap-1 rounded-full bg-[var(--brand)] px-3 py-1 text-xs font-semibold text-white"><Copy size={12} />คัดลอก SQL</button>
        </div>
      )}
      {problem === 'perm' && (
        <p className="mt-3 rounded-2xl bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">
          <b>บัญชีนี้ยังไม่มีสิทธิ์ "ตั้งค่าระบบ" แบบเต็ม</b> ให้ Owner เข้า จัดการผู้ใช้ › สิทธิ์ ตั้งโมดูล "ตั้งค่าระบบ" เป็นเต็มให้ตำแหน่งนี้ หรือให้ Owner เป็นคนกดบันทึกลิงก์นี้เอง หรือใส่ลิงก์ใน Vercel › Environment Variables ชื่อ <code>VITE_SCHEDULE_SCRIPT_URL</code> แล้ว Redeploy
        </p>
      )}
    </Modal>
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
