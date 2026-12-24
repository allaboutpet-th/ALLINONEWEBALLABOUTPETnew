import { SheetTabs } from '@/modules/ordercenter/book/SheetTabs';
import { FullscreenButton } from '@/modules/ordercenter/book/FullscreenButton';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, FileUp, Loader2, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { uid } from '@/modules/ordercenter/book/cells';

/**
 * แพลตฟอร์ม — the weekly store-health reports ("รายงานประเมินเกณฑ์ร้านค้าแนะนำ") of Shopee / Lazada / TikTok,
 * one workbook per company (ออลอะเบาท์, บัดดี้), one sheet per weekly round along the bottom like Excel.
 * Every cell is editable; the "ผ่านเกณฑ์" cells tick ✓ / ✗ on click.
 */

interface Section { title: string; cols: string[]; rows: string[][] }
interface Shop { id: string; platform: string; name: string; sections: Section[] }
type Save = { kind: 'idle' | 'saving' | 'saved' | 'error'; text?: string };

const COMPANIES = [{ key: 'allabout', label: 'ออลอะเบาท์' }, { key: 'buddy', label: 'บัดดี้' }];
const PLATFORMS = ['Shopee', 'Lazada', 'TikTok'];
const PLAT_TINT: Record<string, string> = { Shopee: '#F9CB9C', Lazada: '#B4A7D6', TikTok: '#A4C2F4' };
const TH_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const weekLabel = (d: string) => `${Number(d.slice(8))} ${TH_SHORT[Number(d.slice(5, 7)) - 1]} ${String(Number(d.slice(0, 4)) + 543).slice(2)}`;
const addDays = (ymd: string, n: number) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const isPass = (c: string) => c.includes('ผ่านเกณฑ์');
const isScore = (c: string) => /คะแนน|ที่ได้|ผลล่าสุด|ขาดอีก|เสนอแนว|ผ่านเกณฑ์/.test(c) && !/^คะแนนร้านค้า$/.test(c);
const LS = 'aap:platform';
const missingTable = (m: string) => /platform_reports|does not exist|schema cache/i.test(m);
const friendly = (m: string) => /failed to fetch/i.test(m) ? 'เชื่อมต่อฐานข้อมูลไม่ได้ ลองใหม่อีกครั้ง' : missingTable(m) ? 'ยังไม่มีตาราง — ให้แอดมินรัน SQL ไฟล์ 20261213140000_platform_reports.sql ก่อน' : m;

/**
 * Current criteria of each platform's seller centre. Lazada keeps only the 7 indicators it grades; TikTok follows the
 * seller-centre pages (overall score, the three score groups, then the delivery / service indicators with their targets).
 * New weeks and new shops of these platforms start from these tables.
 */
const LAZADA: Section[] = [{
  title: 'เกณฑ์การประเมิน', cols: ['หัวข้อตัวชี้วัด', 'เป้าหมาย', 'คะแนนรอบปัจจุบัน', 'ผ่านเกณฑ์', 'รอบการประเมิน'],
  rows: [
    ['อัตราการจัดส่งเร็ว', '≥70%', '', '', '4 สัปดาห์'],
    ['คะแนนผู้ขาย (8 สัปดาห์ที่ผ่านมา)', '≥92%', '', '', '6 สัปดาห์'],
    ['คะแนนคุณภาพสินค้า (8 สัปดาห์ที่ผ่านมา)', '≥4/5', '', '', '1 สัปดาห์'],
    ['อัตราตอบกลับภายในวัน (30 วันที่ผ่านมา)', '≥85%', '', '', '4 สัปดาห์'],
    ['คะแนนการเปลี่ยนนโยบาย (90 วันที่ผ่านมา)', '≤12', '', '', '4 สัปดาห์'],
    ['จำนวนคำสั่งซื้อ (30 วันที่ผ่านมา)', '≥1', '', '', '5 สัปดาห์'],
    ['อัตราการยกเลิก', '≤1%', '', '', '8 สัปดาห์'],
  ],
}];
const TIKTOK: Section[] = [
  { title: 'ภาพรวมคะแนนร้านค้า (เต็ม 5)', cols: ['ด้านคะแนน', 'น้ำหนัก', 'คะแนนที่ได้'], rows: [['คะแนนรวม', '', ''], ['ความพอใจในสินค้า', '70%', ''], ['โลจิสติกส์และการบริการการจัดส่ง', '15%', ''], ['บริการลูกค้า', '15%', '']] },
  { title: 'ตัวชี้วัดหลักของแต่ละด้านคะแนน', cols: ['ด้านคะแนน', 'ตัวชี้วัด', 'ผลล่าสุด', 'เทียบเดือนก่อน'], rows: [
    ['ความพอใจในสินค้า', 'อัตรารีวิวเชิงลบที่เกี่ยวข้องกับผู้ขาย (60 วัน)', '', ''],
    ['', 'อัตราการคืนสินค้าและคืนเงินจากความผิดของผู้ขาย (60 วัน)', '', ''],
    ['โลจิสติกส์และการจัดส่ง', 'อัตราการจัดส่งเร็ว (30 วัน)', '', ''],
    ['', 'อัตราการยกเลิกที่เกิดจากความผิดของผู้ขาย (30 วัน)', '', ''],
    ['บริการลูกค้า', 'เวลาจัดการหลังการขายของผู้ขาย (30 วัน)', '', ''],
    ['', 'อัตราการตอบกลับภายใน 12 ชั่วโมง (30 วัน)', '', ''],
  ] },
  { title: 'ประสิทธิภาพตามตัวชี้วัด — การบริหารการจัดส่ง', cols: ['ตัวชี้วัด', 'ผลล่าสุด', 'เป้าหมาย', 'ผ่านเกณฑ์'], rows: [
    ['อัตราการจัดส่งล่าช้าของการจัดส่งวันเดียวกัน', '', '≤5%', ''],
    ['อัตราการยกเลิกจากความผิดของผู้ขาย', '', '≤7%', ''],
    ['อัตราการจัดส่งล่าช้า', '', '≤4%', ''],
    ['อัตราการจัดส่งเร็ว', '', '≥90%', ''],
    ['อัตราการจัดส่งวันถัดไป', '', '≥90%', ''],
  ] },
  { title: 'ประสิทธิภาพตามตัวชี้วัด — การบริการ', cols: ['ตัวชี้วัด', 'ผลล่าสุด', 'เป้าหมาย', 'ผ่านเกณฑ์'], rows: [
    ['อัตรารีวิวเชิงลบที่เกี่ยวข้องกับผู้ขาย', '', '≤0.5%', ''],
    ['อัตรารีวิวเชิงลบที่เกี่ยวข้องกับบริการ', '', '≤0.5%', ''],
    ['อัตราการคืนสินค้าและคืนเงิน (R&R) จากความผิดของผู้ขาย', '', '≤1.5%', ''],
    ['อัตราการตอบกลับภายใน 12 ชั่วโมง', '', '≥85%', ''],
    ['เวลาโต้ตอบโดยเฉลี่ย', '', '<1 ชั่วโมง', ''],
    ['อัตราความพึงพอใจในการแชท', '', '≥70%', ''],
  ] },
];
const clone = (z: Section[]): Section[] => z.map((x) => ({ ...x, cols: [...x.cols], rows: x.rows.map((r) => [...r]) }));
/** Lazada / TikTok shops get the current criteria tables; other platforms are left as they are. */
const modern = (s: Shop): Shop => (s.platform === 'Lazada' ? { ...s, sections: clone(LAZADA) } : s.platform === 'TikTok' ? { ...s, sections: clone(TIKTOK) } : s);
const isModern = (s: Shop) => (s.platform === 'Lazada' ? s.sections.length === 1 && s.sections[0].rows.length === LAZADA[0].rows.length && s.sections[0].rows[0]?.[0] === LAZADA[0].rows[0][0]
  : s.platform === 'TikTok' ? s.sections[0]?.title === TIKTOK[0].title : true);
/** this week's Lazada numbers carried over to the new table where the indicator is the same (matched by keyword) */
const LZ_KEYS = ['จัดส่งเร็ว', 'คะแนนร้านค้า|คะแนนผู้ขาย', 'คุณภาพ', 'ตอบกลับ', 'นโยบาย', 'จำนวนคำสั่งซื้อ', 'ยกเลิก'];
const convertLazada = (s: Shop): Shop => {
  const old = s.sections[0]?.rows ?? [];
  const next = clone(LAZADA);
  next[0].rows = next[0].rows.map((r, i) => {
    const hit = old.find((o) => new RegExp(LZ_KEYS[i]).test(o[0] ?? '') && !/พรีออเดอร์|ตรงเวลา|ภายในวัน$/.test(i === 0 ? (o[0] ?? '') : ''));
    return hit ? [r[0], r[1], hit[2] ?? '', hit[3] ?? '', r[4]] : r;
  });
  return { ...s, sections: next };
};

/** the same shops for a new week: structure and targets stay, this week's numbers / ticks / notes are emptied */
const cleared = (shops: Shop[]): Shop[] => shops.map((s0) => modern(s0)).map((s) => ({
  ...s, id: uid('s'),
  sections: s.sections.map((z) => z.title.includes('สรุป')
    ? { ...z, rows: [z.cols.map(() => '')] }
    : { ...z, rows: z.rows.map((r) => r.map((v, j) => (isScore(z.cols[j] ?? '') ? '' : v))) }),
}));
const failCount = (s: Shop) => s.sections.reduce((n, z) => n + z.rows.filter((r) => r.some((v, j) => isPass(z.cols[j] ?? '') && v === '✗')).length, 0);

/** an Excel-like cell: click, type, Enter / click away to keep, Esc to cancel */
function Cell({ v, on, align }: { v: string; on: (s: string) => void; align?: 'center' }) {
  return (
    <span key={v} role="textbox" tabIndex={0} contentEditable suppressContentEditableWarning
      onFocus={(e) => { const r = document.createRange(); r.selectNodeContents(e.currentTarget); const sel = window.getSelection(); sel?.removeAllRanges(); sel?.addRange(r); }}
      onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.blur(); } if (e.key === 'Escape') { e.currentTarget.textContent = v; e.currentTarget.blur(); } }}
      onBlur={(e) => { const t = (e.currentTarget.textContent ?? '').replace(/\s+/g, ' ').trim(); if (t !== v) on(t); }}
      className={`block min-h-[1.3em] min-w-[2.5em] cursor-text rounded-sm outline-none hover:bg-white/60 focus:bg-white focus:ring-2 focus:ring-emerald-600 ${align === 'center' ? 'text-center' : ''}`}>{v}</span>
  );
}

function SectionTable({ z, set, del }: { z: Section; set: (fn: (z: Section) => Section) => void; del: () => void }) {
  const setCell = (i: number, j: number, val: string) => set((s) => ({ ...s, rows: s.rows.map((r, k) => (k === i ? r.map((c, m) => (m === j ? val : c)) : r)) }));
  return (
    <div className="min-w-0 max-w-full">
      <div className="mb-0.5 flex items-center gap-2">
        <Cell v={z.title} on={(t) => set((s) => ({ ...s, title: t || s.title }))} />
        <button title="ลบตารางนี้" aria-label="ลบตารางนี้" onClick={() => { if (window.confirm(`ลบตาราง "${z.title}"?`)) del(); }} className="ml-auto rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 size={13} /></button>
      </div>
      <div className="max-w-full overflow-x-auto">
        <table className="ob-grid ob-tight">
          <thead>
            <tr>
              {z.cols.map((c, j) => <th key={j} style={{ background: '#D9EAD3' }}><Cell v={c} on={(t) => set((s) => ({ ...s, cols: s.cols.map((x, m) => (m === j ? t : x)) }))} align="center" /></th>)}
              <th className="w-6 !border-0 !bg-transparent" />
            </tr>
          </thead>
          <tbody>
            {z.rows.map((r, i) => {
              const bad = r.some((v, j) => isPass(z.cols[j] ?? '') && v === '✗');
              return (
                <tr key={i} className="group" style={bad ? { background: '#FDECEA' } : undefined}>
                  {z.cols.map((c, j) => isPass(c) ? (
                    <td key={j} className="text-center">
                      <button type="button" aria-label="ผ่านเกณฑ์" onClick={() => setCell(i, j, r[j] === '' ? '✓' : r[j] === '✓' ? '✗' : '')}
                        className={`h-6 w-8 rounded text-sm font-black ${r[j] === '✓' ? 'bg-emerald-100 text-emerald-700' : r[j] === '✗' ? 'bg-red-100 text-red-700' : 'text-slate-300 hover:bg-slate-100'}`}>{r[j] || '·'}</button>
                    </td>
                  ) : (
                    <td key={j} className={j === 0 ? 'font-bold' : ''} style={j === 0 && r[j] ? { background: '#FFF2CC' } : undefined}><Cell v={r[j] ?? ''} on={(t) => setCell(i, j, t)} /></td>
                  ))}
                  <td className="!border-0 !p-0 text-center"><button title="ลบแถว" aria-label="ลบแถว" onClick={() => set((s) => ({ ...s, rows: s.rows.filter((_, k) => k !== i) }))} className="rounded p-0.5 text-slate-300 opacity-0 hover:text-red-600 group-hover:opacity-100 focus:opacity-100"><Trash2 size={12} /></button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <button onClick={() => set((s) => ({ ...s, rows: [...s.rows, s.cols.map(() => '')] }))} className="mt-1 inline-flex items-center gap-0.5 rounded border border-dashed border-slate-400 bg-white/60 px-1.5 text-[11px] font-bold text-slate-600 hover:border-emerald-600 hover:text-emerald-700"><Plus size={11} />แถว</button>
    </div>
  );
}

export function PlatformReports() {
  const { user } = useAuth();
  const [company, setCompany] = useState(() => { try { const c = localStorage.getItem(`${LS}:co`); if (COMPANIES.some((x) => x.key === c)) return c as string; } catch { /* private mode */ } return 'allabout'; });
  const [weeks, setWeeks] = useState<string[]>([]);
  const [week, setWeek] = useState('');
  const [shops, setShops] = useState<Shop[] | null>(null);
  const [filter, setFilter] = useState('');
  const [save, setSave] = useState<Save>({ kind: 'idle' });
  const [loadErr, setLoadErr] = useState('');
  const [tick, setTick] = useState(0);
  const [importing, setImporting] = useState('');
  const [needImport, setNeedImport] = useState(false);
  const dirty = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => { try { localStorage.setItem(`${LS}:co`, company); } catch { /* private mode */ } }, [company]);

  // the weeks of this company
  useEffect(() => {
    let off = false;
    void supabase.from('platform_reports').select('week').eq('company', company).order('week', { ascending: true }).then(({ data, error }) => {
      if (off) return;
      if (error) { setLoadErr(friendly(error.message)); setWeeks([]); return; }
      setLoadErr('');
      const w = (data ?? []).map((r: { week: string }) => r.week);
      setWeeks(w);
      setWeek((cur) => (cur && w.includes(cur) ? cur : w[w.length - 1] ?? ''));
    });
    return () => { off = true; };
  }, [company, tick]);

  useEffect(() => {
    void supabase.from('platform_reports').select('id', { count: 'exact', head: true }).then(({ count, error }) => setNeedImport(!error && (count ?? 0) < 40));
  }, [tick]);

  // the shops of the chosen week
  useEffect(() => {
    if (!week) { setShops(null); return; }
    let off = false; dirty.current = false; setShops(null);
    void supabase.from('platform_reports').select('shops').eq('company', company).eq('week', week).maybeSingle().then(({ data, error }) => {
      if (off) return;
      if (error) { setLoadErr(friendly(error.message)); return; }
      setShops(((data?.shops ?? []) as Shop[]).map((s) => ({ ...s, id: s.id || uid('s') })));
    });
    return () => { off = true; };
  }, [company, week]);

  // debounced save of the whole week
  const flush = useCallback(async (co: string, wk: string, value: Shop[]) => {
    setSave({ kind: 'saving' });
    const { error } = await supabase.from('platform_reports').upsert({ company: co, week: wk, shops: value, updated_by: user?.id ?? null, updated_at: new Date().toISOString() }, { onConflict: 'company,week' });
    setSave(error ? { kind: 'error', text: friendly(error.message) } : { kind: 'saved' });
  }, [user?.id]);
  const patch = (fn: (s: Shop[]) => Shop[]) => {
    setShops((cur) => {
      if (!cur) return cur;
      const next = fn(cur); dirty.current = true;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void flush(company, week, next), 700);
      return next;
    });
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const setShop = (id: string, fn: (s: Shop) => Shop) => patch((l) => l.map((s) => (s.id === id ? fn(s) : s)));
  const setSection = (id: string, i: number, fn: (z: Section) => Section) => setShop(id, (s) => ({ ...s, sections: s.sections.map((z, k) => (k === i ? fn(z) : z)) }));

  const newWeek = async () => {
    const last = weeks[weeks.length - 1];
    const d = last ? addDays(last, 7) : new Date().toISOString().slice(0, 10);
    if (!window.confirm(`เพิ่มรอบประเมินสัปดาห์ ${weekLabel(d)}?\nจะคัดลอกร้านและเกณฑ์จากรอบก่อน แล้วล้างคะแนนให้กรอกใหม่`)) return;
    const { data } = last ? await supabase.from('platform_reports').select('shops').eq('company', company).eq('week', last).maybeSingle() : { data: null };
    await flush(company, d, cleared((data?.shops ?? []) as Shop[]));
    setWeek(d); setTick((t) => t + 1);
  };
  const addShop = () => {
    const platform = (window.prompt('แพลตฟอร์ม (Shopee / Lazada / TikTok)', filter || 'Shopee') ?? '').trim();
    const name = platform ? (window.prompt('ชื่อร้าน') ?? '').trim() : '';
    if (!name) return;
    const like = (shops ?? []).find((s) => s.platform.toLowerCase() === platform.toLowerCase());
    patch((l) => [...l, like ? cleared([{ ...like, name }])[0] : modern({ id: uid('s'), platform, name, sections: [{ title: 'เกณฑ์การประเมิน', cols: ['หัวข้อหลัก', 'ตัวชี้วัด', 'เป้าหมาย', 'คะแนนรอบปัจจุบัน', 'ผ่านเกณฑ์'], rows: [['', '', '', '', '']] }] })]);
    setFilter('');
  };

  const runImport = async () => {
    if (!window.confirm('นำข้อมูลจากไฟล์ Excel รายงานประเมินเกณฑ์ร้านค้าแนะนำ (ออลอะเบาท์ + บัดดี้ ทุกสัปดาห์ ม.ค.–ธ.ค. 2569) เข้าเว็บ?\nสัปดาห์ที่มีในเว็บอยู่แล้วจะไม่ถูกเขียนทับ')) return;
    try {
      setImporting('กำลังโหลดไฟล์…');
      const seed = (await import('./seed.json')).default as unknown as { company: string; week: string; shops: Omit<Shop, 'id'>[] }[];
      for (let i = 0; i < seed.length; i += 4) {
        const { error } = await supabase.from('platform_reports').upsert(
          seed.slice(i, i + 4).map((d) => ({ company: d.company, week: d.week, shops: d.shops.map((s) => ({ ...s, id: uid('s') })), updated_by: user?.id ?? null })),
          { onConflict: 'company,week', ignoreDuplicates: true });
        if (error) throw error;
        setImporting(`นำเข้า ${Math.min(i + 4, seed.length)}/${seed.length} รอบ`);
      }
      setTick((t) => t + 1);
    } catch (e) {
      setSave({ kind: 'error', text: `นำเข้าไม่สำเร็จ: ${friendly(e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e))}` });
    } finally { setImporting(''); }
  };

  useEffect(() => { bar.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [week, weeks.length]);
  const platforms = useMemo(() => [...new Set([...PLATFORMS, ...(shops ?? []).map((s) => s.platform)])].filter((p) => (shops ?? []).some((s) => s.platform === p)), [shops]);
  const shown = (shops ?? []).filter((s) => !filter || s.platform === filter);

  return (
    <div data-sheet-root className="flex h-[calc(100dvh-210px)] min-h-[480px] flex-col overflow-hidden rounded-xl bg-white ring-1 ring-slate-300 dark:bg-slate-900 dark:ring-slate-700 lg:h-[calc(100dvh-150px)] lg:min-h-[520px]">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-300 bg-emerald-700 px-3 py-2 text-white">
        <FullscreenButton variant="bar" />
        <div role="tablist" aria-label="บริษัท" className="flex overflow-hidden rounded-lg ring-1 ring-white/40">
          {COMPANIES.map((c) => (
            <button key={c.key} role="tab" aria-selected={c.key === company} onClick={() => setCompany(c.key)}
              className={`px-3 py-1 text-sm font-black ${c.key === company ? 'bg-white text-emerald-800' : 'text-white hover:bg-white/15'}`}>{c.label}</button>
          ))}
        </div>
        <span className="text-[15px] font-black sm:text-base">รายงานประเมินเกณฑ์ร้านค้าแนะนำ</span>
        {week && <span className="rounded bg-white/15 px-2 py-0.5 text-sm font-bold">รอบ {weekLabel(week)}</span>}
        <span className="ml-auto flex items-center gap-1.5 text-sm">
          {save.kind === 'saving' && <><Loader2 size={14} className="animate-spin" />กำลังบันทึก…</>}
          {save.kind === 'saved' && <><Check size={14} />บันทึกแล้ว</>}
          {save.kind === 'error' && <span className="flex items-center gap-1 rounded bg-red-600 px-2 py-0.5"><TriangleAlert size={14} />{save.text}</span>}
        </span>
      </div>
      {needImport && (
        <div className="flex flex-wrap items-center gap-2 border-b border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <FileUp size={16} />ยังไม่มีข้อมูลรายงานจากไฟล์ Excel (ออลอะเบาท์ + บัดดี้) ในเว็บ
          <button disabled={!!importing} onClick={() => void runImport()} className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-md bg-amber-600 px-3 font-bold text-white disabled:opacity-70">
            {importing ? <><Loader2 size={14} className="animate-spin" />{importing}</> : 'นำเข้าข้อมูลทุกสัปดาห์ปี 2569'}
          </button>
        </div>
      )}
      {loadErr && (
        <p className="m-2 flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700"><TriangleAlert size={15} />{loadErr}
          <button onClick={() => setTick((t) => t + 1)} className="ml-auto rounded bg-red-600 px-2 py-0.5 text-white">ลองใหม่</button></p>
      )}

      {shops && platforms.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 px-3 py-1.5 text-sm">
          {['', ...platforms].map((p) => (
            <button key={p || 'all'} onClick={() => setFilter(p)} className={`rounded-full px-3 py-0.5 font-bold ring-1 ring-inset ${filter === p ? 'bg-slate-800 text-white ring-slate-800' : 'text-slate-600 ring-slate-300 hover:bg-slate-100'}`}>{p || 'ทุกแพลตฟอร์ม'}</button>
          ))}
          {(shops ?? []).some((x) => !isModern(x)) && (
            <button onClick={() => { if (window.confirm(`เปลี่ยน Lazada / TikTok ทุกร้านในรอบ ${weekLabel(week)} เป็นตารางแบบใหม่?\nLazada เหลือ 7 ตัวชี้วัด (คะแนนเดิมที่ตรงกันคงไว้) · TikTok แทนที่ด้วยตารางตาม Seller Center`)) patch((l) => l.map((x) => (isModern(x) ? x : x.platform === 'Lazada' ? convertLazada(x) : modern(x)))); }}
              className="rounded border border-emerald-700 bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100">เปลี่ยนรอบนี้เป็นตารางแบบใหม่ทั้งหมด</button>
          )}
          <button onClick={addShop} className="ml-auto inline-flex items-center gap-0.5 rounded border border-dashed border-slate-400 bg-white px-2 py-0.5 text-xs font-bold text-slate-600 hover:border-emerald-600 hover:text-emerald-700"><Plus size={12} />เพิ่มร้าน</button>
        </div>
      )}

      <div className="min-h-0 flex-1 space-y-4 overflow-auto p-2 sm:p-3">
        {!week && !loadErr && <p className="py-16 text-center text-slate-500">ยังไม่มีรอบประเมินของ {COMPANIES.find((c) => c.key === company)?.label}<br /><span className="text-xs">กด “รอบใหม่” ด้านล่าง หรือนำเข้าข้อมูลจากไฟล์ Excel</span></p>}
        {week && !shops && !loadErr && <div className="flex items-center justify-center gap-2 py-20 text-slate-500"><Loader2 className="animate-spin" size={18} />กำลังโหลด…</div>}
        {shown.map((s) => {
          const bad = failCount(s);
          return (
            <section key={s.id} className="rounded-lg ring-1 ring-slate-300">
              <header className="flex flex-wrap items-center gap-2 rounded-t-lg px-3 py-1.5" style={{ background: PLAT_TINT[s.platform] ?? '#D9D9D9' }}>
                <span className="rounded bg-white/70 px-1.5 text-xs font-black">{s.platform}</span>
                <span className="text-[15px] font-black">ร้าน <Cell v={s.name} on={(t) => t && setShop(s.id, (x) => ({ ...x, name: t }))} /></span>
                <span className={`rounded px-2 py-0.5 text-xs font-black ${bad ? 'bg-red-600 text-white' : 'bg-emerald-600 text-white'}`}>{bad ? `ไม่ผ่าน ${bad} ข้อ` : 'ผ่านครบ'}</span>
                {!isModern(s) && <button onClick={() => { if (window.confirm(`เปลี่ยนตารางของร้าน ${s.name} เป็นแบบใหม่ของ ${s.platform}?\n${s.platform === 'Lazada' ? 'เหลือ 7 ตัวชี้วัด (คะแนนเดิมที่ตรงกันจะคงไว้)' : 'ตารางเดิมจะถูกแทนที่ด้วยข้อมูลตามหน้า Seller Center'}`)) setShop(s.id, (x) => (x.platform === 'Lazada' ? convertLazada(x) : modern(x))); }} className="rounded bg-white/80 px-2 py-0.5 text-xs font-bold text-emerald-800 ring-1 ring-emerald-700 hover:bg-white">ใช้ตารางแบบใหม่</button>}
                <button title="ลบร้านนี้ออกจากรอบนี้" aria-label="ลบร้านนี้" onClick={() => { if (window.confirm(`ลบร้าน ${s.name} ออกจากรอบ ${weekLabel(week)}?`)) patch((l) => l.filter((x) => x.id !== s.id)); }} className="ml-auto rounded p-1 text-slate-600 hover:bg-white/60 hover:text-red-600"><Trash2 size={14} /></button>
              </header>
              <div className="flex flex-wrap items-start gap-x-6 gap-y-3 p-2 sm:p-3">
                {s.sections.map((z, i) => (
                  <SectionTable key={i} z={z} set={(fn) => setSection(s.id, i, fn)} del={() => setShop(s.id, (x) => ({ ...x, sections: x.sections.filter((_, k) => k !== i) }))} />
                ))}
              </div>
            </section>
          );
        })}
        {shops && shops.length > 0 && shown.length === 0 && <p className="py-10 text-center text-slate-500">ไม่มีร้านในแพลตฟอร์มนี้</p>}
      </div>

      <SheetTabs storeKey={`platform-${company}`} tabs={weeks.map((w) => ({ key: w, label: weekLabel(w) }))} active={week}
        onPick={(w) => { window.clearTimeout(timer.current); if (dirty.current && shops) void flush(company, week, shops); setWeek(w); }}>
        <button title="เพิ่มรอบประเมินสัปดาห์ถัดไป" aria-label="เพิ่มรอบประเมินสัปดาห์ถัดไป" onClick={() => void newWeek()} className="flex shrink-0 items-center gap-1 px-3 text-sm font-semibold text-slate-500 hover:bg-white/60 hover:text-emerald-700"><Plus size={16} /><span className="hidden sm:inline">รอบใหม่</span></button>
      </SheetTabs>
    </div>
  );
}
