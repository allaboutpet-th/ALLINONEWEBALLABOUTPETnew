import { useState, useEffect, useCallback } from 'react';
import { CalendarPlus, Trash2, Edit2, CalendarHeart } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Button, Modal } from '@/components/ui';
import { Section, PrimaryBtn, DateTile, Empty, Loading, Item, Tag, IconBtn, thaiDate } from './kit';
import type { Holiday, HolidayType } from '@/lib/types';
import { bangkokToday } from '@/lib/timezone';

const TYPE_LABELS: Record<HolidayType, string> = {
  national: 'วันหยุดนักขัตฤกษ์',
  religious: 'วันหยุดทางศาสนา',
  company: 'วันหยุดบริษัท',
};

const TYPE_TONES: Record<HolidayType, 'danger' | 'info' | 'brand'> = {
  national: 'danger',
  religious: 'info',
  company: 'brand',
};

export function HolidayManagement() {
  const { activeBranch, branches, hasRole } = useAuth();
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editHoliday, setEditHoliday] = useState<Holiday | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [name, setName] = useState('');
  const [date, setDate] = useState(bangkokToday());
  const [type, setType] = useState<HolidayType>('national');
  const [branchId, setBranchId] = useState<string | null>(null);
  const [note, setNote] = useState('');

  const isPrivileged = hasRole(['owner', 'super_admin', 'admin']);

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase.from('holidays').select('*').order('date', { ascending: true });
    if (activeBranch) {
      q = q.or(`branch_id.is.null,branch_id.eq.${activeBranch.id}`);
    }
    const { data } = await q;
    if (data) setHolidays(data as Holiday[]);
    setLoading(false);
  }, [activeBranch]);

  useEffect(() => { load(); }, [load]);

  const openCreate = () => {
    setEditHoliday(null);
    setName('');
    setDate(bangkokToday());
    setType('national');
    setBranchId(activeBranch?.id ?? null);
    setNote('');
    setError('');
    setShowForm(true);
  };

  const openEdit = (h: Holiday) => {
    setEditHoliday(h);
    setName(h.name);
    setDate(h.date);
    setType(h.type);
    setBranchId(h.branch_id);
    setNote(h.note ?? '');
    setError('');
    setShowForm(true);
  };

  const save = async () => {
    if (!name) { setError('กรุณากรอกชื่อวันหยุด'); return; }
    setSaving(true);
    setError('');
    try {
      const payload = {
        name,
        date,
        type,
        branch_id: branchId,
        note: note || null,
        is_active: true,
      };
      if (editHoliday) {
        const { error: updErr } = await supabase.from('holidays').update(payload).eq('id', editHoliday.id);
        if (updErr) throw updErr;
      } else {
        const { error: insErr } = await supabase.from('holidays').insert(payload);
        if (insErr) throw insErr;
      }
      setShowForm(false);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'เกิดข้อผิดพลาด');
    }
    setSaving(false);
  };

  const remove = async (id: string) => {
    if (!confirm('ลบวันหยุดนี้?')) return;
    await supabase.from('holidays').delete().eq('id', id);
    load();
  };

  const branchList = branches;

  const today = bangkokToday();
  const upcoming = holidays.filter((h) => h.date >= today);
  const past = holidays.filter((h) => h.date < today);

  const row = (h: Holiday, i: number, faded = false) => {
    const hBranch = h.branch_id ? branchList.find((b) => b.id === h.branch_id) : null;
    return (
      <Item key={h.id} i={i}>
        <span className={faded ? 'opacity-50' : ''}><DateTile date={h.date} tone="danger" /></span>
        <div className="min-w-0 flex-1">
          <p className={`truncate font-semibold ${faded ? 'text-[var(--ink-3)]' : 'text-[var(--ink)]'}`}>{h.name}</p>
          <p className="truncate text-sm text-[var(--ink-3)]">{thaiDate(h.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <Tag tone={TYPE_TONES[h.type]}>{TYPE_LABELS[h.type]}</Tag>
            <Tag>{hBranch?.name ?? 'ทุกสาขา'}</Tag>
          </div>
          {h.note && <p className="mt-1 truncate text-sm text-[var(--ink-3)]">{h.note}</p>}
        </div>
        {isPrivileged && (
          <div className="flex shrink-0 flex-col sm:flex-row">
            <IconBtn label="แก้ไขวันหยุด" onClick={() => openEdit(h)}><Edit2 size={18} /></IconBtn>
            <IconBtn label="ลบวันหยุด" danger onClick={() => remove(h.id)}><Trash2 size={18} /></IconBtn>
          </div>
        )}
      </Item>
    );
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <Section
        icon={<CalendarHeart size={22} />}
        title="จัดการวันหยุด"
        sub="นักขัตฤกษ์ วันหยุดศาสนา และวันหยุดบริษัท"
        action={isPrivileged ? <PrimaryBtn onClick={openCreate} icon={<CalendarPlus size={16} />}>เพิ่มวันหยุด</PrimaryBtn> : undefined}
      >
        {loading ? <Loading /> : holidays.length === 0 ? (
          <Empty icon={<CalendarHeart size={28} />} title="ยังไม่มีวันหยุด" sub="เพิ่มวันหยุดเพื่อแสดงในปฏิทินเข้า-ออกงาน" />
        ) : (
          <>
            {upcoming.length > 0 && <p className="px-4 pt-3 text-sm font-semibold text-[var(--ink-2)]">กำลังจะมาถึง · {upcoming.length}</p>}
            <ul className="divide-y divide-[var(--line)]">{upcoming.map((h, i) => row(h, i))}</ul>
            {past.length > 0 && (
              <details className="group border-t border-[var(--line)]">
                <summary className="flex min-h-[48px] cursor-pointer list-none items-center px-4 text-sm font-semibold text-[var(--ink-3)] hover:text-[var(--ink)]">ผ่านไปแล้ว · {past.length} <span className="ml-1 transition group-open:rotate-90">›</span></summary>
                <ul className="divide-y divide-[var(--line)]">{past.map((h, i) => row(h, i, true))}</ul>
              </details>
            )}
          </>
        )}
      </Section>

      {showForm && (
        <Modal
          open
          onClose={() => setShowForm(false)}
          title={editHoliday ? 'แก้ไขวันหยุด' : 'เพิ่มวันหยุด'}
          footer={
            <>
              <Button variant="tertiary" onClick={() => setShowForm(false)}>ยกเลิก</Button>
              <Button onClick={save} loading={saving}>บันทึก</Button>
            </>
          }
        >
          <div className="space-y-4">
            {error && <div className="rounded-card bg-error-50 p-3 text-sm text-error-700">{error}</div>}
            <div>
              <label className="label-mono">ชื่อวันหยุด *</label>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="input-field mt-1" placeholder="เช่น วันสงกรานต์" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label-mono">วันที่</label>
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input-field mt-1" />
              </div>
              <div>
                <label className="label-mono">ประเภท</label>
                <select value={type} onChange={(e) => setType(e.target.value as HolidayType)} className="input-field mt-1">
                  <option value="national">วันหยุดนักขัตฤกษ์</option>
                  <option value="religious">วันหยุดทางศาสนา</option>
                  <option value="company">วันหยุดบริษัท</option>
                </select>
              </div>
            </div>
            <div>
              <label className="label-mono">สาขา</label>
              <select value={branchId ?? ''} onChange={(e) => setBranchId(e.target.value || null)} className="input-field mt-1">
                <option value="">ทุกสาขา</option>
                {branchList.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <div>
              <label className="label-mono">หมายเหตุ (ไม่บังคับ)</label>
              <input type="text" value={note} onChange={(e) => setNote(e.target.value)} className="input-field mt-1" placeholder="หมายเหตุ..." />
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
