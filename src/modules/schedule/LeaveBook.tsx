import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { CalendarPlus, Pencil, Plus, Trash2 } from 'lucide-react';
import { Button, Modal } from '@/components/ui';
import { sameName, writeCells, type Leave, type Schedule } from './scheduleSheet';

const TYPES = ['ใช้วันหยุดสลับ', 'ลากิจเต็มวัน', 'ลาป่วยเต็มวัน', 'ลาพักร้อน', 'ลาครึ่งวัน', 'OT นอกเวลา', 'โอที'];
const TONE: [RegExp, string][] = [[/OT|โอที/i, '#12A150'], [/สลับ/, '#64748B'], [/ป่วย/, '#D97706'], [/กิจ/, '#E11D74'], [/พักร้อน|พักผ่อน/, '#2F7CF6']];
export const leaveTone = (t: string) => TONE.find(([re]) => re.test(t))?.[1] ?? '#8B5CF6';
const isOt = (t: string) => /OT|โอที/i.test(t);
const ease = [0.22, 1, 0.36, 1] as const;

type Draft = { row: number | null; date: string; days: string; name: string; type: string; note: string };

/** วันที่ typed as d/m/yyyy (or a list "5,12,19/1/2026"); the picker fills one date. */
const fromIso = (iso: string) => { const [y, m, d] = iso.split('-'); return iso ? `${Number(d)}/${Number(m)}/${y}` : ''; };

/**
 * บันทึกการลา / OT of the month + leave statistics per person. Editors add, edit and delete entries; they are written into the month's sheet
 * (the "บันทึกการลางานประจำเดือน" block), so nothing is kept twice.
 */
export function LeaveBook({ data, canEdit, onSaved, onError }: { data: Schedule; canEdit: boolean; onSaved: (text: string) => void; onError: (text: string) => void }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const block = data.leaveBlock;
  const names = useMemo(() => data.branches.flatMap((b) => b.people.map((p) => p.name)), [data]);
  const stats = useMemo(() => {
    const by = new Map<string, { name: string; total: number; ot: number; types: Map<string, number> }>();
    for (const l of data.leaves) {
      const key = names.find((n) => sameName(n, l.name)) ?? l.name;
      const s = by.get(key) ?? { name: key, total: 0, ot: 0, types: new Map() };
      if (isOt(l.type)) s.ot += 1; else s.total += l.days;
      s.types.set(l.type || 'ลา', (s.types.get(l.type || 'ลา') ?? 0) + (isOt(l.type) ? 1 : l.days));
      by.set(key, s);
    }
    return [...by.values()].sort((a, b) => b.total - a.total || b.ot - a.ot);
  }, [data.leaves, names]);
  const totalDays = stats.reduce((s, x) => s + x.total, 0), totalOt = stats.reduce((s, x) => s + x.ot, 0);

  const save = async () => {
    if (!draft || !block) return;
    if (!draft.name.trim() || !draft.date.trim()) { onError('ใส่วันที่และชื่อพนักงานก่อน'); return; }
    const row = draft.row ?? block.nextRow;
    setBusy(true);
    try {
      await writeCells(data.tab, [draft.date, draft.days, draft.name, draft.type, draft.note].map((value, i) => ({ row, col: block.col + i, value: value.trim() })));
      onSaved(draft.row ? 'แก้ไขบันทึกแล้ว' : 'เพิ่มบันทึกแล้ว'); setDraft(null);
    } catch (e) { onError(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'); }
    setBusy(false);
  };
  const remove = async (l: Leave) => {
    if (!block || !window.confirm(`ลบ ${l.name} · ${l.type} · ${l.date}?`)) return;
    try { await writeCells(data.tab, [0, 1, 2, 3, 4].map((i) => ({ row: l.row, col: block.col + i, value: '' }))); onSaved('ลบบันทึกแล้ว'); } catch (e) { onError(e instanceof Error ? e.message : 'ลบไม่สำเร็จ'); }
  };
  const open = (l?: Leave) => setDraft(l ? { row: l.row, date: l.date, days: l.days ? String(l.days) : '', name: l.name, type: l.type, note: l.note } : { row: null, date: '', days: '1', name: '', type: TYPES[0], note: '' });

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <section className="m-card p-4">
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h3 className="text-[17px] font-bold text-[var(--ink)]">สถิติการลา</h3>
          <span className="num text-sm text-[var(--ink-3)]">ลารวม <b className="text-lg text-[var(--brand)]">{totalDays}</b> วัน · OT <b className="text-lg text-[#12A150]">{totalOt}</b> ครั้ง</span>
        </div>
        {stats.length === 0 ? <p className="py-6 text-center text-sm text-[var(--ink-3)]">เดือนนี้ยังไม่มีวันลา 👍</p> : (
          <ul className="space-y-2">
            {stats.map((s, i) => (
              <motion.li key={s.name} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i * 0.03, 0.3), ease }}
                className="flex items-center gap-3 rounded-2xl bg-[var(--bg)] p-3 ring-1 ring-inset ring-[var(--line)]">
                <span className="num grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[var(--brand-50)] text-xl font-extrabold text-[var(--brand)]">{s.total}</span>
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-[var(--ink)]">{s.name}</b>
                  <span className="mt-0.5 flex flex-wrap gap-1">
                    {[...s.types].map(([t, n]) => <span key={t} className="rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ background: `${leaveTone(t)}1a`, color: leaveTone(t) }}>{t} {n}{isOt(t) ? ' ครั้ง' : ' วัน'}</span>)}
                  </span>
                </span>
              </motion.li>
            ))}
          </ul>
        )}
      </section>

      <section className="m-card p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-[17px] font-bold text-[var(--ink)]">บันทึกการลา / OT <span className="num text-sm font-normal text-[var(--ink-3)]">{data.leaves.length} รายการ</span></h3>
          {canEdit && block && <Button onClick={() => open()}><Plus size={16} />เพิ่ม</Button>}
        </div>
        {data.leaves.length === 0 ? <p className="py-6 text-center text-sm text-[var(--ink-3)]">ยังไม่มีบันทึกของเดือนนี้</p> : (
          <ul className="space-y-2">
            {data.leaves.map((l, i) => {
              const col = leaveTone(l.type);
              return (
                <motion.li key={l.row} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i * 0.03, 0.3), ease }}
                  className="flex items-center gap-3 rounded-2xl bg-[var(--bg)] p-3 ring-1 ring-inset ring-[var(--line)]">
                  <span className="num grid h-12 w-12 shrink-0 place-items-center rounded-xl text-center text-lg font-extrabold leading-none" style={{ background: `${col}1a`, color: col }}>
                    {isOt(l.type) ? 'OT' : l.days || '–'}{!isOt(l.type) && <span className="block text-[10px] font-semibold">วัน</span>}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <b className="text-[var(--ink)]">{l.name}</b>
                      <span className="rounded-full px-2 py-0.5 text-xs font-bold" style={{ background: `${col}1a`, color: col }}>{l.type || 'ลา'}</span>
                      <span className="num text-sm text-[var(--ink-2)]">{l.date}</span>
                    </span>
                    {l.note && <span className="mt-0.5 block text-sm text-[var(--ink-3)]">{l.note}</span>}
                  </span>
                  {canEdit && (
                    <span className="flex shrink-0">
                      <button aria-label="แก้ไข" onClick={() => open(l)} className="grid h-9 w-9 place-items-center rounded-full text-[var(--ink-3)] hover:bg-[var(--surface)] hover:text-[var(--brand)]"><Pencil size={16} /></button>
                      <button aria-label="ลบ" onClick={() => void remove(l)} className="grid h-9 w-9 place-items-center rounded-full text-[var(--ink-3)] hover:bg-[var(--surface)] hover:text-[var(--danger)]"><Trash2 size={16} /></button>
                    </span>
                  )}
                </motion.li>
              );
            })}
          </ul>
        )}
      </section>

      {draft && (
        <Modal open onClose={() => setDraft(null)} size="sm" icon={<CalendarPlus size={18} />} title={draft.row ? 'แก้ไขบันทึก' : 'เพิ่มบันทึกการลา / OT'} subtitle={data.tab}
          footer={<><Button variant="tertiary" onClick={() => setDraft(null)}>ยกเลิก</Button><Button onClick={() => void save()} loading={busy}>บันทึก</Button></>}>
          <div className="space-y-3">
            <label className="block text-sm font-semibold text-[var(--ink-2)]">พนักงาน
              <input list="leave-people" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="เลือกหรือพิมพ์ชื่อ" className="input-field mt-1" />
              <datalist id="leave-people">{names.map((n) => <option key={n} value={n} />)}</datalist>
            </label>
            <div>
              <span className="text-sm font-semibold text-[var(--ink-2)]">ประเภท</span>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {TYPES.map((t) => (
                  <button key={t} type="button" onClick={() => setDraft({ ...draft, type: t, days: isOt(t) ? '' : draft.days || '1' })} aria-pressed={draft.type === t}
                    className="rounded-full px-3 py-1.5 text-sm font-bold ring-1 ring-inset" style={draft.type === t ? { background: leaveTone(t), color: '#fff', boxShadow: 'none' } : { color: leaveTone(t), background: `${leaveTone(t)}12` }}>{t}</button>
                ))}
              </div>
              <input value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value })} placeholder="หรือพิมพ์ประเภทเอง" className="input-field mt-2" />
            </div>
            <div className="grid grid-cols-[1fr_6rem] gap-2">
              <label className="block text-sm font-semibold text-[var(--ink-2)]">วันที่
                <input value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} placeholder="เช่น 13/12/2026 หรือ 5,12,19/12/2026" className="input-field mt-1" />
                <input type="date" aria-label="เลือกวันที่จากปฏิทิน" onChange={(e) => e.target.value && setDraft({ ...draft, date: fromIso(e.target.value) })} className="input-field mt-1 text-[var(--ink-3)]" />
              </label>
              <label className="block text-sm font-semibold text-[var(--ink-2)]">จำนวนวัน
                <input inputMode="decimal" value={draft.days} onChange={(e) => setDraft({ ...draft, days: e.target.value })} placeholder={isOt(draft.type) ? '–' : '1'} className="input-field mt-1" />
              </label>
            </div>
            <label className="block text-sm font-semibold text-[var(--ink-2)]">หมายเหตุ
              <input value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} placeholder={isOt(draft.type) ? 'เช่น 4วัน*2ชม=8 ชม.' : 'เช่น วันที่ 11 ไม่หยุด'} className="input-field mt-1" />
            </label>
          </div>
        </Modal>
      )}
    </div>
  );
}
