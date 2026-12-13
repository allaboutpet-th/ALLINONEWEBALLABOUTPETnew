import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Plus, Copy, FileUp, Loader2, TriangleAlert } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { bangkokToday } from '@/lib/timezone';
import { monthName } from '@/modules/ordercenter/book/model';
import { useMonthTabs } from '@/modules/ordercenter/book/months';
import { ChatMonth, missingTable, type Status } from './ChatMonth';
import REPLIES from './replies.json';

const FIRST = '2026-01'; // มกราคม 2569, the first month of the file
const LS = 'aap:chatbook-tab';

/**
 * The chat workbook ("2_บันทึกเวลาตอบแชท_2569") inside the web: sheet tabs along the bottom like Excel,
 * a tab per month up to next month, then the reply templates. Tick a round and the time is stamped, like the file's NOW().
 */
export function ChatBook() {
  const { access, user } = useAuth();
  const canEdit = access.customer_service === 'full';
  const today = bangkokToday();
  const { months, next, addNext } = useMonthTabs(FIRST, today, 'cs_chat_logs', 'log_date', 'aap:chatbook-months');
  const tabs = useMemo(() => [...months.map((m) => ({ key: m, label: monthName(m) })), { key: 'replies', label: 'ฟอร์มตอบแชทร้านบัดดี้' }], [months]);
  const [tab, setTab] = useState(() => { try { const t = localStorage.getItem(LS); if (t) return t; } catch { /* private mode */ } return today.slice(0, 7); });
  const active = tabs.some((t) => t.key === tab) ? tab : today.slice(0, 7);
  useEffect(() => { try { localStorage.setItem(LS, active); } catch { /* private mode */ } }, [active]);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const onStatus = useCallback((s: Status) => setStatus(s), []);

  // ---- one-time import of the Excel file (1 ม.ค – 12 ธ.ค 2569) ----
  const [needImport, setNeedImport] = useState(false);
  const [importing, setImporting] = useState('');
  useEffect(() => {
    if (!canEdit) return;
    void supabase.from('cs_chat_logs').select('id', { count: 'exact', head: true }).gte('log_date', '2026-01-01').lte('log_date', '2026-12-12')
      .then(({ count, error }) => setNeedImport(!error && (count ?? 0) < 300));
  }, [canEdit]);
  const runImport = async () => {
    if (!window.confirm('นำข้อมูลจากไฟล์ Excel "บันทึกเวลาตอบแชท 2569" เข้าเว็บ?\nวันที่มีในไฟล์จะถูกเขียนทับด้วยข้อมูลจากไฟล์')) return;
    try {
      setImporting('กำลังโหลดไฟล์…');
      const seed = (await import('./seed2569.json')).default as unknown as { date: string; groups: unknown[] }[];
      for (let i = 0; i < seed.length; i += 30) {
        const { error } = await supabase.from('cs_chat_logs').upsert(seed.slice(i, i + 30).map((d) => ({ log_date: d.date, groups: d.groups, created_by: user?.id ?? null, updated_at: new Date().toISOString() })), { onConflict: 'log_date' });
        if (error) throw error;
        setImporting(`นำเข้า ${Math.min(i + 30, seed.length)}/${seed.length} วัน`);
      }
      setNeedImport(false);
      window.location.reload();
    } catch (e) {
      const m = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
      setStatus({ kind: 'error', text: `นำเข้าไม่สำเร็จ: ${m}${missingTable(m) || /row-level/i.test(m) ? ' — ให้แอดมินรัน SQL ไฟล์ 20261212190000_cs_chat_logs.sql ก่อน' : ''}` });
    } finally { setImporting(''); }
  };

  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => { bar.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [active]);
  const [copied, setCopied] = useState(-1);
  const copy = (i: number, text: string) => { void navigator.clipboard?.writeText(text).then(() => { setCopied(i); window.setTimeout(() => setCopied(-1), 1200); }); };
  const label = tabs.find((t) => t.key === active)?.label ?? '';

  return (
    <div className="flex h-[calc(100dvh-210px)] min-h-[480px] lg:h-[calc(100dvh-150px)] lg:min-h-[520px] flex-col overflow-hidden rounded-xl bg-white ring-1 ring-slate-300 dark:bg-slate-900 dark:ring-slate-700">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-300 bg-emerald-700 px-3 py-2 text-white">
        <span className="text-[15px] font-black sm:text-base">2_บันทึกเวลาตอบแชท_2569</span>
        <span className="rounded bg-white/15 px-2 py-0.5 text-sm font-bold">{label}</span>
        <span className="ml-auto flex items-center gap-1.5 text-sm">
          {status.kind === 'saving' && <><Loader2 size={14} className="animate-spin" />กำลังบันทึก…</>}
          {status.kind === 'saved' && <><Check size={14} />{status.text ?? 'บันทึกแล้ว'}</>}
          {status.kind === 'error' && <span className="flex items-center gap-1 rounded bg-red-600 px-2 py-0.5"><TriangleAlert size={14} />{status.text}</span>}
          {!canEdit && <span className="hidden rounded bg-white/15 px-2 py-0.5 sm:inline">ติ๊กได้ · แก้โครงตารางไม่ได้</span>}
        </span>
      </div>
      {needImport && (
        <div className="flex flex-wrap items-center gap-2 border-b border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <FileUp size={16} />ยังไม่มีข้อมูลจากไฟล์ Excel บันทึกเวลาตอบแชท ปี 2569 ในเว็บ
          <button disabled={!!importing} onClick={() => void runImport()} className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-md bg-amber-600 px-3 font-bold text-white disabled:opacity-70">
            {importing ? <><Loader2 size={14} className="animate-spin" />{importing}</> : 'นำเข้าข้อมูล 1 ม.ค. – 12 ธ.ค. 2569'}
          </button>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-auto p-2 sm:p-3">
        {/^\d{4}-\d{2}$/.test(active) && <ChatMonth key={active} ym={active} canEdit={canEdit} onStatus={onStatus} />}
        {active === 'replies' && (
          <div className="space-y-2">
            <p className="text-[22px] font-black">แบบฟอร์มตอบแชท ❤️💕 <span className="text-sm font-semibold text-slate-500">กดที่ประโยคเพื่อคัดลอก</span></p>
            <table className="ob-grid max-w-5xl">
              <tbody>
                {(REPLIES as string[][]).map(([a, b, c], i) => (
                  <tr key={i}>
                    <td className="w-40 align-top font-bold" style={{ background: a ? '#FFE599' : undefined }}>{a}</td>
                    {[b, c].map((t, k) => (
                      <td key={k} className="!whitespace-pre-wrap align-top">
                        {t && (
                          <button onClick={() => copy(i * 2 + k, t)} className="group flex w-full items-start gap-2 text-left hover:text-emerald-700">
                            <span className="flex-1">{t}</span>
                            {copied === i * 2 + k ? <Check size={14} className="mt-0.5 shrink-0 text-emerald-600" /> : <Copy size={14} className="mt-0.5 shrink-0 opacity-0 group-hover:opacity-60" />}
                          </button>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="flex items-stretch border-t border-slate-300 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
        <button aria-label="แท็บก่อนหน้า" onClick={() => bar.current?.scrollBy({ left: -240, behavior: 'smooth' })} className="px-1.5 text-slate-500 hover:text-slate-900"><ChevronLeft size={18} /></button>
        <div ref={bar} role="tablist" aria-label="แท็บชีต" className="flex min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]">
          {tabs.map((t) => {
            const on = t.key === active, isNow = t.key === today.slice(0, 7);
            return (
              <button key={t.key} role="tab" aria-selected={on} onClick={() => setTab(t.key)}
                className={`relative shrink-0 border-r border-slate-300 px-3.5 py-2 text-sm font-semibold dark:border-slate-700 ${on ? 'bg-white text-emerald-700 shadow-[inset_0_-3px_0_#047857] dark:bg-slate-900 dark:text-emerald-400' : 'text-slate-600 hover:bg-white/60 dark:text-slate-300'}`}>
                {t.label}{isNow && <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-emerald-500 align-middle" />}
              </button>
            );
          })}
          {canEdit && (
            <button title="เพิ่มชีตเดือนถัดไป" aria-label="เพิ่มชีตเดือนถัดไป" onClick={() => { if (window.confirm(`เพิ่มชีต ${monthName(next)}?`)) { addNext(); setTab(next); } }}
              className="flex shrink-0 items-center gap-1 px-3 text-sm font-semibold text-slate-500 hover:bg-white/60 hover:text-emerald-700"><Plus size={16} /><span className="hidden sm:inline">เดือนใหม่</span></button>
          )}
        </div>
        <button aria-label="แท็บถัดไป" onClick={() => bar.current?.scrollBy({ left: 240, behavior: 'smooth' })} className="px-1.5 text-slate-500 hover:text-slate-900"><ChevronRight size={18} /></button>
      </div>
    </div>
  );
}
