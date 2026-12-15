import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { BadgePercent, Download, ExternalLink, MessageCircle, ReceiptText, Store, Tag, TriangleAlert } from 'lucide-react';
import { Chips, Spinner } from '@/components/mobile/ui';
import { CouponWeb } from '@/modules/coupons/CouponWeb';
import {
  LINE_OA_SHEET_URL, discountAudit, downloadExcel, lineOaReport, loadLineOa, loadMaster, loadSales, loadShopNames, loadStoreMonth, monthLabel, priceCheck, promoAnalysis, salesByBranch,
  type MasterItem, type OaRow, type Report, type SaleRec, type StoreDay,
} from './artReport';

/**
 * รายงานพี่อาร์ท: one place for the boss's monthly report.
 *  - "รายงานโค้ด/คูปอง": the coupon web's own report page (รายงานส่งหัวหน้า), with its Excel download, unchanged
 *  - "รายงานหน้าร้าน": 5 parts computed from what staff already record (see artReport.ts), downloadable as Excel
 */
const fmt = (v: number) => v.toLocaleString('th-TH', { maximumFractionDigits: 0 });
const pctTxt = (v: number | null) => (v == null ? '–' : `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`);
const tone = (v: number | null) => (v == null ? 'text-[var(--ink-3)]' : v >= 0 ? 'text-emerald-700' : 'text-[var(--danger)]');

const thisMonth = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`; };
const monthsBack = (k: number) => Array.from({ length: k }, (_, i) => { const t = new Date(); t.setDate(1); t.setMonth(t.getMonth() - i); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`; });

function Section({ no, icon, title, note, children }: { no: number; icon: ReactNode; title: string; note?: string; children: ReactNode }) {
  return (
    <section className="m-card p-4">
      <h2 className="flex items-center gap-2 text-[18px] font-bold"><span className="grid h-7 w-7 place-items-center rounded-full bg-[var(--brand)] text-sm text-white">{no}</span>{icon}{title}</h2>
      {note && <p className="mt-0.5 text-xs text-[var(--ink-3)]">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}
function Kpi({ label, value, sub, cls = '' }: { label: string; value: string; sub?: ReactNode; cls?: string }) {
  return (
    <div className="rounded-xl bg-[var(--bg)] p-3">
      <p className="text-xs text-[var(--ink-3)]">{label}</p>
      <p className={`num text-[20px] font-bold leading-tight ${cls}`}>{value}</p>
      {sub && <p className="text-xs text-[var(--ink-3)]">{sub}</p>}
    </div>
  );
}
function Table({ head, rows, max = 20, right = [] }: { head: string[]; rows: ReactNode[][]; max?: number; right?: number[] }) {
  return (
    <div className="-mx-4 overflow-x-auto px-4">
      <table className="w-full min-w-max text-sm">
        <thead className="text-[var(--ink-3)]"><tr className="border-b border-[var(--line)]">{head.map((h, i) => <th key={h} className={`whitespace-nowrap px-2 py-1.5 font-semibold ${right.includes(i) ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
        <tbody>{rows.slice(0, max).map((r, i) => <tr key={i} className="border-b border-[var(--line)] last:border-0">{r.map((c, j) => <td key={j} className={`px-2 py-1.5 ${right.includes(j) ? 'num whitespace-nowrap text-right' : ''}`}>{c}</td>)}</tr>)}</tbody>
      </table>
      {rows.length > max && <p className="py-2 text-center text-xs text-[var(--ink-3)]">แสดง {max} จาก {rows.length} รายการ · ดูครบในไฟล์ Excel</p>}
      {!rows.length && <p className="py-4 text-center text-sm text-[var(--ink-3)]">ไม่มีรายการ</p>}
    </div>
  );
}

export function ArtReportPage() {
  const [tab, setTab] = useState<'store' | 'coupon'>('store');
  const [month, setMonth] = useState(thisMonth());
  const [names, setNames] = useState<Record<string, string>>({});
  const [master, setMaster] = useState<Map<string, MasterItem>>(new Map());
  const [oa, setOa] = useState<{ rows: OaRow[]; target: number } | null>(null);
  const [oaError, setOaError] = useState('');
  const [days, setDays] = useState<StoreDay[] | null>(null);
  const [sales, setSales] = useState<{ recs: SaleRec[]; branches: Record<string, string> } | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    void loadShopNames().then(setNames).catch(() => {});
    void loadMaster().then(setMaster).catch(() => {});
    loadLineOa().then(setOa).catch((e: unknown) => setOaError(e instanceof Error ? e.message : String(e)));
  }, []);
  useEffect(() => {
    let off = false;
    setDays(null); setSales(null); setErr('');
    Promise.all([loadStoreMonth(month), loadSales(month)])
      .then(([d, s]) => { if (!off) { setDays(d); setSales(s); } })
      .catch((e: unknown) => { if (!off) { setErr(e instanceof Error ? e.message : String(e)); setDays([]); } });
    return () => { off = true; };
  }, [month]);

  const shopName = (id: string) => names[id] ?? id.replace(/^br-/, '');
  const report: Report | null = useMemo(() => {
    if (!days) return null;
    const shops = [...new Set(days.map((d) => d.shop))].map((id) => {
      const ds = days.filter((d) => d.shop === id);
      return { name: shopName(id), net: ds.reduce((t, d) => t + d.net, 0), bills: ds.reduce((t, d) => t + d.bills, 0), days: ds.length, detailDays: ds.filter((d) => d.detail).length };
    });
    return {
      month,
      sales: sales ? salesByBranch(sales.recs, sales.branches, month) : null,
      promos: promoAnalysis(days, master, month, shopName),
      disc: discountAudit(days, month, shopName),
      price: priceCheck(days, master, shopName),
      oa: oa ? lineOaReport(oa, month, days, sales?.recs ?? [], shopName) : null,
      oaError,
      store: { shops, net: shops.reduce((t, s) => t + s.net, 0), bills: shops.reduce((t, s) => t + s.bills, 0) },
    };
  }, [days, sales, master, oa, oaError, month, names]); // eslint-disable-line react-hooks/exhaustive-deps

  const noDetail = report ? report.store.shops.filter((s) => s.days > s.detailDays) : [];
  const s = report?.sales;
  const tot = s ? s.rows.reduce((t, b) => ({ month: t.month + b.month, bills: t.bills + b.bills, target: t.target + b.target, prev: t.prev + b.prevSameDays, ly: t.ly + b.lastYearSameDays, ytd: t.ytd + b.ytd, lytd: t.lytd + b.lastYtd }), { month: 0, bills: 0, target: 0, prev: 0, ly: 0, ytd: 0, lytd: 0 }) : null;
  const pc = (a: number, b: number) => (b ? ((a - b) / b) * 100 : null);

  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 pb-10 pt-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-bold leading-tight lg:text-[30px]">รายงานพี่อาร์ท</h1>
          <p className="mt-1 text-[15px] text-[var(--ink-2)]">สรุปจากข้อมูลที่บันทึกอยู่แล้ว · ไม่ต้องทำเอกสารเพิ่ม</p>
        </div>
        {tab === 'store' && (
          <div className="flex items-center gap-2">
            <select value={month} onChange={(e) => setMonth(e.target.value)} className="m-input !h-10 !w-auto text-sm">
              {monthsBack(13).map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
            </select>
            <button type="button" disabled={!report} onClick={() => report && downloadExcel(report)} className="m-btn inline-flex !h-10 items-center gap-1.5 px-4 text-sm disabled:opacity-50"><Download size={16} />โหลดรายงาน Excel</button>
          </div>
        )}
      </header>

      <Chips value={tab} onChange={(v) => setTab(v as 'store' | 'coupon')} options={[{ value: 'store', label: 'รายงานหน้าร้าน (5 หัวข้อ)' }, { value: 'coupon', label: 'รายงานโค้ด/คูปอง (เว็บคุมคูปอง)' }]} />

      {tab === 'coupon' && (
        <>
          <p className="text-sm text-[var(--ink-2)]">หน้า "รายงานส่งหัวหน้า" ของเว็บคุมคูปอง · กดปุ่มดาวน์โหลดในหน้านั้นเพื่อโหลดไฟล์ Excel ฉบับเต็ม (สรุปผู้บริหาร แพลตฟอร์ม โค้ด งบ ออเดอร์ออนไลน์ ยอดหน้าร้าน ความครบของข้อมูล)</p>
          <CouponWeb route="report" />
        </>
      )}

      {tab === 'store' && (!report ? <Spinner className="min-h-[50dvh]" /> : (
        <>
          {err && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-[var(--danger)]">โหลดข้อมูลไม่ได้: {err}</p>}
          {noDetail.length > 0 && (
            <p className="flex gap-2 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900"><TriangleAlert size={18} className="shrink-0" />
              <span>ไฟล์เครื่องขายของ {noDetail.map((x) => `${x.name} (${x.days - x.detailDays} วัน)`).join(', ')} นำเข้าก่อนมีรายละเอียดรายบิล · หัวข้อ 2–4 จะนับเฉพาะวันที่นำเข้าใหม่ ถ้าต้องการครบให้นำเข้าไฟล์วันนั้นซ้ำ</span></p>
          )}

          {/* 1 */}
          <Section no={1} icon={<Store size={18} />} title="ยอดขายรายสาขา" note={s ? `จากหน้าบันทึกยอดขาย · ${monthLabel(month)} ถึงวันที่ ${s.cutDay} · เทียบเดือนก่อนและปีก่อนในช่วงวันเดียวกัน` : 'กำลังโหลด…'}>
            {tot && (
              <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
                <Kpi label="ยอดเดือนนี้" value={fmt(tot.month)} sub={`${fmt(tot.bills)} บิล · เฉลี่ย ${fmt(tot.bills ? tot.month / tot.bills : 0)}/บิล`} />
                <Kpi label="เทียบเป้า" value={tot.target ? `${((tot.month / tot.target) * 100).toFixed(0)}%` : '–'} sub={`เป้า ${fmt(tot.target)}`} />
                <Kpi label="เทียบเดือนก่อน" value={pctTxt(pc(tot.month, tot.prev))} cls={tone(pc(tot.month, tot.prev))} sub={`เดือนก่อน ${fmt(tot.prev)}`} />
                <Kpi label="เทียบปีก่อน" value={pctTxt(pc(tot.month, tot.ly))} cls={tone(pc(tot.month, tot.ly))} sub={`ปีก่อน ${fmt(tot.ly)}`} />
                <Kpi label="ยอดสะสมทั้งปี" value={fmt(tot.ytd)} sub={<span className={tone(pc(tot.ytd, tot.lytd))}>{pctTxt(pc(tot.ytd, tot.lytd))} จากปีก่อน</span>} />
              </div>
            )}
            {s && (
              <div className="mt-3">
                <Table right={[1, 2, 3, 4, 5, 6, 7, 8]} head={['สาขา', 'ยอดเดือน', 'บิล', 'เฉลี่ย/บิล', '% เป้า', 'vs เดือนก่อน', 'vs ปีก่อน', 'สะสมปี', 'วันล่าสุด']} rows={s.rows.map((b) => [
                  <b key="n">{b.name}</b>, fmt(b.month), fmt(b.bills), fmt(b.aov), b.targetPct == null ? '–' : `${b.targetPct.toFixed(0)}%`,
                  <span key="m" className={tone(b.momPct)}>{pctTxt(b.momPct)}</span>, <span key="y" className={tone(b.yoyPct)}>{pctTxt(b.yoyPct)}</span>, fmt(b.ytd), b.lastDay ? `${Number(b.lastDay.slice(8))} · ${fmt(b.lastDayAmount)}` : '–',
                ])} />
              </div>
            )}
          </Section>

          {/* 2 */}
          <Section no={2} icon={<Tag size={18} />} title="วิเคราะห์โปรโมชั่น" note="จากรหัสโปรในไฟล์เครื่องขาย (เช่น DEC26-044) · ต้นทุนจากใบราคา/Product Master ถ้ามีรหัสนั้น">
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
              <Kpi label="โปรที่ขายเดือนนี้" value={String(report.promos.length)} sub={`${report.promos.filter((p) => p.codeMonth && p.codeMonth < month).length} โปรเป็นของเดือนก่อน`} />
              <Kpi label="ยอดขายโปร" value={fmt(report.promos.reduce((t, p) => t + p.sales, 0))} sub={`${fmt(report.promos.reduce((t, p) => t + p.bills, 0))} บิล`} />
              <Kpi label="ส่วนลดจากรหัสโปร" value={fmt(report.promos.reduce((t, p) => t + p.discount, 0))} />
              <Kpi label="ควรปรับ/หยุด" value={String(report.promos.filter((p) => !p.advice.startsWith('ทำต่อ')).length)} cls="text-amber-700" />
            </div>
            <div className="mt-3">
              <Table max={25} right={[2, 3, 4, 5, 6]} head={['รหัส / ชื่อ', 'สาขา', 'บิล', 'จำนวน', 'ยอดขาย', 'ส่วนลด', 'กำไร', 'คำแนะนำ']} rows={report.promos.map((p) => [
                <span key="c" className="block max-w-[280px]"><b>{p.code}</b><span className="block text-xs text-[var(--ink-3)]">{p.name}</span></span>,
                <span key="s" className="text-xs">{p.shops.join(', ')}</span>, fmt(p.bills), fmt(p.qty), fmt(p.sales), fmt(p.discount), p.profit == null ? '–' : `${fmt(p.profit)} (${p.margin?.toFixed(0)}%)`,
                <span key="a" className="block max-w-[220px]"><b className={p.advice.startsWith('ทำต่อ') ? 'text-emerald-700' : p.advice.startsWith('หยุด') ? 'text-[var(--danger)]' : 'text-amber-700'}>{p.advice}</b><span className="block text-xs text-[var(--ink-3)]">{p.why}</span></span>,
              ])} />
            </div>
          </Section>

          {/* 3 */}
          <Section no={3} icon={<BadgePercent size={18} />} title="ตรวจสอบส่วนลด" note="เทียบส่วนลดกับรหัสโปร/คูปอง/เงื่อนไขในชื่อ · ส่วนลดท้ายบิลต้องมีรหัสอ้างอิง · ส่วนลดเกิน 30% ของบิลถือว่าผิดปกติ">
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
              <Kpi label="ส่วนลดทั้งหมด" value={fmt(report.disc.total)} sub={`${report.disc.rows.filter((r) => r.amount).length} รายการ`} />
              <Kpi label="ตรงเงื่อนไข" value={fmt(report.disc.okTotal)} cls="text-emerald-700" />
              <Kpi label="ไม่ตรง / นอกโปร" value={fmt(report.disc.badTotal)} cls="text-[var(--danger)]" sub={`${report.disc.bad.length} รายการผิดปกติ`} />
              <Kpi label="บิลที่ผิดปกติ" value={String(new Set(report.disc.bad.map((d) => d.shop + d.bill)).size)} />
            </div>
            <div className="mt-3">
              <Table max={25} right={[5]} head={['วันที่ · สาขา', 'เลขบิล', 'พนักงาน', 'ประเภท', 'รายละเอียด', 'ส่วนลด', 'ผิดปกติเพราะ']} rows={report.disc.bad.map((d) => [
                <span key="d" className="whitespace-nowrap">{Number(d.date.slice(8))} · {d.shop}</span>, d.bill, d.staff || '–', d.kind,
                <span key="n" className="block max-w-[260px] text-xs">{d.code && d.code !== '-' ? <b>{d.code} </b> : null}{d.name}</span>, d.amount ? fmt(d.amount) : '–', <span key="r" className="text-[var(--danger)]">{d.reason}</span>,
              ])} />
            </div>
          </Section>

          {/* 4 */}
          <Section no={4} icon={<ReceiptText size={18} />} title="ตรวจราคาขาย" note="สินค้าโปร: เทียบราคาในชื่อโปร (เช่น 4 กป.115) หรือราคาที่ขายส่วนใหญ่ · สินค้าปกติ: เทียบราคาขายในใบราคา/Product Master">
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
              <Kpi label="บรรทัดที่ราคาไม่ตรง" value={String(report.price.rows.length)} />
              <Kpi label="ขายเกินราคา" value={fmt(report.price.overValue)} sub={`${report.price.over.length} บรรทัด`} cls="text-amber-700" />
              <Kpi label="ขายต่ำกว่าราคา" value={fmt(report.price.underValue)} sub={`${report.price.under.length} บรรทัด`} cls="text-[var(--danger)]" />
              <Kpi label="ผลต่อกำไรสุทธิ" value={fmt(report.price.overValue + report.price.underValue)} cls={tone(report.price.overValue + report.price.underValue)} />
            </div>
            <div className="mt-3">
              <Table max={25} right={[1, 2, 3, 4]} head={['รหัส / สินค้า', 'ราคาที่ควรเป็น', 'ราคาที่ขาย', 'จำนวน', 'มูลค่าต่าง', 'อ้างอิง']} rows={report.price.byCode.map((p) => [
                <span key="c" className="block max-w-[300px]"><b>{p.code}</b><span className="block text-xs text-[var(--ink-3)]">{p.name}</span></span>,
                fmt(p.expected), [...p.prices].map(fmt).join(', '), fmt(p.qty), <span key="v" className={tone(p.value)}>{fmt(p.value)}</span>, <span key="s" className="text-xs">{p.source}</span>,
              ])} />
            </div>
          </Section>

          {/* 5 */}
          <Section no={5} icon={<MessageCircle size={18} />} title="ยอดขาย LINE OA" note="จากชีต MPL-R01 LINE OA Sales Record (01_Order_Header_Entry + 10_Target) · เช็คบิลที่ซ้ำกับยอดหน้าร้าน">
            {!report.oa ? (
              <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{oaError || 'กำลังโหลดชีต LINE OA…'} {oaError && <a href={LINE_OA_SHEET_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold underline">เปิดชีต<ExternalLink size={13} /></a>}</p>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
                  <Kpi label="ยอด LINE OA" value={fmt(report.oa.total)} sub={`${fmt(report.oa.bills)} บิล · เฉลี่ย ${fmt(report.oa.aov)}/บิล`} />
                  <Kpi label="เทียบเป้าถึงวันนี้" value={report.oa.pctToDate == null ? '–' : `${report.oa.pctToDate.toFixed(0)}%`} sub={`เป้า ${fmt(report.oa.target)}/วัน × ${report.oa.daysElapsed} วัน`} cls={report.oa.pctToDate != null && report.oa.pctToDate < 100 ? 'text-[var(--danger)]' : 'text-emerald-700'} />
                  <Kpi label="บิลที่อยู่ในยอดหน้าร้านด้วย" value={fmt(report.oa.inPosValue)} sub={`${report.oa.inPos.length} บิล · อย่านับซ้ำ`} cls={report.oa.inPos.length ? 'text-amber-700' : ''} />
                  <Kpi label="หน้าร้านหลังหัก LINE OA" value={fmt(report.oa.storeNetExOa)} sub={`ไฟล์เครื่องขาย ${fmt(report.oa.storeNet)}`} />
                </div>
                <p className="mt-2 text-xs text-[var(--ink-3)]">
                  ช่อง LINE OA ในหน้าบันทึกยอดขายเดือนนี้ {fmt(report.oa.recOa)} · ชีต {fmt(report.oa.total)}
                  {Math.abs(report.oa.recOa - report.oa.total) >= 1 && report.oa.recOa > 0 ? <b className="text-amber-700"> · ต่างกัน {fmt(report.oa.total - report.oa.recOa)}</b> : null}
                  {report.oa.dupSheet.length ? <b className="text-[var(--danger)]"> · เลขบิลซ้ำในชีต {report.oa.dupSheet.length} บิล</b> : null}
                  {!report.oa.hasDetail ? ' · ยังไม่มีไฟล์เครื่องขายรายบิลเดือนนี้ จึงยังเช็คบิลซ้ำไม่ได้' : ''}
                </p>
                <div className="mt-3 grid gap-4 lg:grid-cols-2">
                  <div>
                    <h3 className="mb-1 text-sm font-bold">ผลงานรายเดือน</h3>
                    <Table right={[1, 2, 3, 4]} head={['เดือน', 'ยอด', 'บิล', 'เฉลี่ย/บิล', '% เป้า']} rows={report.oa.months.slice().reverse().map((m) => [monthLabel(m.month), fmt(m.sales), fmt(m.bills), fmt(m.aov), m.pct == null ? '–' : `${m.pct.toFixed(0)}%`])} />
                  </div>
                  <div>
                    <h3 className="mb-1 text-sm font-bold">ตามสาขาที่ออกบิล · {monthLabel(month)}</h3>
                    <Table right={[1, 2, 3, 4]} head={['สาขา', 'ยอด', 'บิล', 'เฉลี่ย/บิล', 'สัดส่วน']} rows={report.oa.branches.map((b) => [b.branch, fmt(b.sales), fmt(b.bills), fmt(b.aov), b.share == null ? '–' : `${b.share.toFixed(0)}%`])} />
                  </div>
                </div>
              </>
            )}
          </Section>
          <p className="text-xs text-[var(--ink-3)]">กด "โหลดรายงาน Excel" เพื่อได้ไฟล์ครบทุกหัวข้อ รวมรายวัน รายการส่วนลดทั้งหมด และบรรทัดราคาไม่ตรงทุกบรรทัด</p>
        </>
      ))}
    </div>
  );
}
