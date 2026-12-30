import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, FileUp, Loader2, Trash2 } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { num } from '../parts';
import { usePickEnv } from './env';
import { dumpPdf, parsePickPdf, PLATFORM_LABEL, type PickLine } from './parse';
import { build, createRound, deleteRound, getRound, lineId, listRounds, metaGet, trialRound, type Round, type Who } from './model';
import { RoundView } from './RoundView';
import { PdfWithdraw } from './PdfWithdraw';

/** Pick list: read marketplace pick-list PDFs, pick everything by SKU, check packing per order. Never touches stock. */
export function Picklist() {
  const { items, branchList, branch, canEdit, demo, userName } = usePickEnv();
  const { user } = useAuth();
  const me = userName.replace(/^เว็บ:/, '');
  const [rounds, setRounds] = useState<Round[]>([]);
  const [show, setShow] = useState(40);
    const [active, setActive] = useState<Round | null>(null);
    const openRef = useRef(false); openRef.current = !!active;
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [needSql, setNeedSql] = useState(false);
  const [pdfOut, setPdfOut] = useState(false);

  const reload = useCallback(async () => {
    if (demo) return;
    try { setRounds(await listRounds(show)); setNeedSql(false); setErr(''); }
    catch (e) {
      const m = e instanceof Error ? e.message : '';
      if (/picklist_|schema cache|does not exist/i.test(m)) setNeedSql(true); else setErr(m || 'โหลดใบหยิบไม่สำเร็จ');
    }
  }, [demo, show]);
  useEffect(() => { reload(); }, [reload]);
  // A round made or changed by someone else shows up at once (live), and again whenever this screen comes back into view.
  useEffect(() => {
    if (demo) return;
    let t: number | undefined;
    const soon = () => { window.clearTimeout(t); t = window.setTimeout(() => { if (!openRef.current) reload(); }, 600); };
    const ch = supabase.channel('picklist-rounds-list').on('postgres_changes', { event: '*', schema: 'public', table: 'picklist_rounds' }, soon).subscribe();
    const vis = () => { if (!document.hidden) soon(); };
    document.addEventListener('visibilitychange', vis);
    return () => { window.clearTimeout(t); document.removeEventListener('visibilitychange', vis); supabase.removeChannel(ch); };
  }, [demo, reload]);

  // ---------- new round: PDFs read but not saved yet ----------
  const [draft, setDraft] = useState<{ lines: PickLine[]; notices: string[]; files: string[] }>({ lines: [], notices: [], files: [] });
  const [name, setName] = useState('');
  const [rbranch, setRbranch] = useState(branch ?? branchList[0]?.id ?? '');
  const seen = useRef(new Set<string>());
  const kept = useRef<File[]>([]);
  const reading = useRef(false);
  useEffect(() => { if (!rbranch && branchList[0]) setRbranch(branchList[0].id); }, [branchList, rbranch]);

  const readFiles = async (files: FileList | File[]) => {
    if (busy || reading.current || demo || !canEdit || !files.length) return;
    reading.current = true;
    setBusy(true); setErr('');
    const add: PickLine[] = [], notices: string[] = [], names: string[] = [];
    for (const f of Array.from(files)) {
      if (!/\.pdf$/i.test(f.name)) { notices.push(`${f.name} · เลือกไฟล์ PDF ใบหยิบ`); continue; }
      const sig = `${f.name}|${f.size}|${f.lastModified}`;
      if (seen.current.has(sig)) { notices.push(`${f.name} · ข้าม ไฟล์นี้อ่านไปแล้ว`); continue; }
      try {
        const r = await parsePickPdf(f);
        seen.current.add(sig); kept.current.push(f);
        notices.push(...r.notices);
        if (r.lines.length) { add.push(...r.lines); names.push(f.name); }
      } catch {
        notices.push(f.name + ' · อ่านไฟล์ไม่สำเร็จ กรุณาลองเลือกไฟล์อีกครั้ง');
      }
    }
    setDraft((d) => {
      // Lines that appear in more than one PDF (the same order exported twice) count once.
      const have = new Map<string, number>();
      for (const l of d.lines) have.set(lineId(l), (have.get(lineId(l)) ?? 0) + 1);
      const fresh: PickLine[] = []; let dup = 0;
      const own = new Map<string, number>();
      for (const l of add) {
        const id = lineId(l);
        const n = (own.get(id) ?? 0) + 1; own.set(id, n);
        if (n <= (have.get(id) ?? 0)) dup++; else fresh.push(l);
      }
      if (dup) notices.push(`ข้าม ${dup} แถวที่ซ้ำกับไฟล์ก่อนหน้า`);
      return { lines: [...d.lines, ...fresh], notices: [...d.notices, ...notices], files: [...d.files, ...names] };
    });
    reading.current = false;
    setBusy(false);
  };
  const dBuilt = useMemo(() => build(draft.lines), [draft.lines]);

  const create = async () => {
    if (!draft.lines.length) return;
    setBusy(true); setErr('');
    try {
      const label = name.trim() || `รอบหยิบ ${new Date().toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`;
      const r = await createRound({ name: label, branch_id: rbranch || null, lines: draft.lines, by: me, uid: user?.id ?? null });
      setActive(r); setRounds((x) => [r, ...x]); setDraft({ lines: [], notices: [], files: [] }); setName(''); seen.current.clear(); kept.current = [];
    } catch (e) { setErr(e instanceof Error ? e.message : 'สร้างรอบไม่สำเร็จ'); }
    setBusy(false);
  };

  if (active) return <RoundView key={active.id} round={active} canEdit={canEdit} onBack={() => { setActive(null); reload(); }}
    onChange={(r) => { setActive(r); setRounds((x) => x.map((y) => (y.id === r.id ? r : y))); }} />;

  if (needSql) return (
    <div className="rounded-2xl bg-amber-500/10 p-4 text-sm text-amber-900 ring-1 ring-amber-500/30 dark:text-amber-100">
      <p className="font-bold">ฐานข้อมูลยังไม่มีที่เก็บใบหยิบ</p>
      <p className="mt-1">ให้รันไฟล์ <code className="rounded bg-black/10 px-1">supabase/migrations/20261207100000_picklist.sql</code> ใน Supabase (SQL Editor) แล้วกดโหลดใหม่</p>
      <button onClick={reload} className="mt-3 rounded-xl bg-amber-600 px-4 py-2 font-semibold text-white">โหลดใหม่</button>
      <button onClick={() => setActive(trialRound(items, rbranch || null))} className="ml-2 mt-3 rounded-xl bg-white px-4 py-2 font-semibold text-amber-800 ring-1 ring-amber-600/40">ทดลองใช้ก่อน (ไม่บันทึก)</button>
    </div>
  );

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-extrabold text-[var(--ink)]">ใบหยิบสินค้า</h2>
        <p className="text-sm text-[var(--ink-3)]">อ่านใบหยิบ PDF จาก Shopee / Lazada / TikTok รวมหยิบตาม SKU แล้วตรวจแพ็กตามออเดอร์ ไม่หักสต๊อก</p>
      </div>
      {err && <p className="rounded-xl bg-[var(--danger)]/10 px-3 py-2 text-sm text-[var(--danger)]">{err}</p>}
      {demo && <p className="rounded-xl bg-violet-500/10 px-3 py-2 text-sm text-violet-800 dark:text-violet-200">โหมดตัวอย่าง: ยังบันทึกรอบหยิบไม่ได้ (ต้องมีสินค้าจริงในสต๊อกก่อน)</p>}

      <section className="min-w-0 rounded-3xl bg-[var(--surface)] p-3 ring-1 ring-[var(--line)] sm:p-4">
        <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void readFiles(e.dataTransfer.files); }}
          className="rounded-2xl border border-dashed border-[var(--brand)]/40 bg-[var(--brand-50)] p-3 text-center sm:p-5">
          <label className="relative inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand)] px-3 py-2 text-base font-bold text-white focus-within:ring-2 focus-within:ring-[var(--brand)] focus-within:ring-offset-2 has-[:disabled]:opacity-50 sm:w-auto sm:px-5">
            {busy ? <Loader2 size={20} className="shrink-0 animate-spin" aria-hidden /> : <FileUp size={20} className="shrink-0" aria-hidden />}
            <span>{busy ? 'กำลังอ่าน PDF…' : 'เลือกไฟล์ PDF'}</span>
            <input type="file" accept=".pdf,application/pdf" multiple disabled={busy || demo || !canEdit}
              aria-label="เลือกไฟล์ PDF" aria-describedby="picklist-upload-help"
              className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
              onChange={(e) => {
                const files = Array.from(e.currentTarget.files ?? []);
                e.currentTarget.value = '';
                void readFiles(files);
              }} />
          </label>
          <p id="picklist-upload-help" className="mt-2 text-sm text-[var(--ink-2)]">
            {!canEdit ? 'บัญชีนี้มีสิทธิ์ดูใบหยิบ หากต้องการนำเข้า PDF ให้ผู้ดูแลเปิดสิทธิ์แก้ไขสต๊อก' :
              demo ? 'เลือกไฟล์ได้เมื่อเปิดใช้ข้อมูลสต๊อกจริง' : 'เลือกได้หลายไฟล์ หรือวางไฟล์ลงในกรอบนี้บนคอมพิวเตอร์'}
          </p>
        </div>
        {canEdit && !demo && (
          <button type="button" onClick={() => setPdfOut(true)} className="mt-3 mr-2 inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[var(--bg)] px-3 py-2 text-center text-sm font-bold text-[var(--ink)] ring-1 ring-inset ring-[var(--line)] sm:w-auto">เบิกออกตาม PDF (ย้อนหลัง · ตรวจและเปลี่ยนสินค้าได้)</button>
        )}
        <button type="button" onClick={() => setActive(trialRound(items, rbranch || null))} disabled={!items.length}
          className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[var(--bg)] px-3 py-2 text-center text-sm font-bold text-[var(--brand-600)] ring-1 ring-inset ring-[var(--brand)]/40 disabled:opacity-40 sm:w-auto">ทดลองใช้ด้วยข้อมูลตัวอย่าง (ไม่บันทึก ไม่ต้องมีไฟล์)</button>

        {draft.lines.length > 0 && (
          <div className="mt-4 space-y-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[['ไฟล์', draft.files.length], ['สินค้า (SKU)', dBuilt.products.length], ['ออเดอร์', dBuilt.orders.length], ['ชิ้นรวม', draft.lines.reduce((s, l) => s + l.qty, 0)]].map(([k, v]) => (
                <div key={k as string} className="rounded-2xl bg-[var(--bg)] p-3 text-center"><p className="num text-2xl font-black text-[var(--ink)]">{num(v as number)}</p><p className="text-xs text-[var(--ink-3)]">{k}</p></div>
              ))}
            </div>
            <ul className="space-y-1 rounded-2xl bg-[var(--bg)] p-3 text-sm">
              {draft.files.map((f) => { const ls = draft.lines.filter((l) => l.file === f); const pl = [...new Set(ls.map((l) => PLATFORM_LABEL[l.platform]))].join(', ');
                return <li key={f} className="flex flex-wrap items-center justify-between gap-x-3"><span className="min-w-0 truncate font-semibold text-[var(--ink)]">{f}</span><span className="num shrink-0 text-xs text-[var(--ink-3)]">{pl} · {ls.length} แถว · {num(ls.reduce((s, l) => s + l.qty, 0))} ชิ้น</span></li>; })}
            </ul>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,10rem)_auto_auto]">
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="ชื่อรอบ (ไม่ใส่ก็ได้)" aria-label="ชื่อรอบ" className="col-span-2 h-11 min-w-0 w-full rounded-xl bg-[var(--bg)] px-3 text-base ring-1 ring-inset ring-[var(--line)] sm:col-span-1" />
              <select value={rbranch} onChange={(e) => setRbranch(e.target.value)} aria-label="สาขา" className="col-span-2 h-11 min-w-0 w-full rounded-xl bg-[var(--bg)] px-3 text-base ring-1 ring-inset ring-[var(--line)] sm:col-span-1">
                {branchList.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
              <button onClick={create} disabled={busy} className="min-h-[44px] rounded-xl bg-[var(--brand)] px-2 py-2 font-bold text-white disabled:opacity-50 sm:px-5">สร้างรอบหยิบ</button>
              <button onClick={() => { setDraft({ lines: [], notices: [], files: [] }); seen.current.clear(); kept.current = []; }} disabled={busy} className="min-h-[44px] rounded-xl px-3 py-2 text-sm font-semibold text-[var(--ink-3)] hover:bg-[var(--bg)] disabled:opacity-50">ล้าง</button>
            </div>
          </div>
        )}
        {/* Also offered when nothing at all could be read: that is when the text dump is needed most. */}
        {(draft.lines.length > 0 || (draft.notices.length > 0 && kept.current.length > 0)) && (
            <p className="mt-3 text-xs text-[var(--ink-3)]">จำนวนไม่ตรงกับ PDF? <button type="button" onClick={async () => { const t = (await Promise.all(kept.current.map(dumpPdf))).join('\n\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'text/plain;charset=utf-8' })); a.download = 'ข้อมูลวินิจฉัย-ใบหยิบ.txt'; a.click(); URL.revokeObjectURL(a.href); }} className="font-bold text-[var(--brand-600)] underline">ดาวน์โหลดไฟล์วินิจฉัย</button> (ข้อความและตำแหน่งในหน้า PDF ไม่มีรูป) ส่งให้ผมปรับตัวอ่านได้</p>
        )}
        {draft.notices.length > 0 && (
          <ul className="mt-3 space-y-1 rounded-xl bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-100">
            {draft.notices.slice(0, 12).map((n, i) => <li key={i}>• {n}</li>)}
            {draft.notices.length > 12 && <li>…และอีก {draft.notices.length - 12} ข้อความ</li>}
          </ul>
        )}
      </section>

      <section>
        <h3 className="mb-2 text-sm font-bold text-[var(--ink-2)]">รอบล่าสุด</h3>
        {rounds.length === 0 ? <p className="rounded-2xl bg-[var(--surface)] p-6 text-center text-sm text-[var(--ink-3)] ring-1 ring-[var(--line)]">ยังไม่มีรอบหยิบ อ่านใบหยิบ PDF ด้านบนเพื่อเริ่ม</p> : (
          <ul className="space-y-2">
            {rounds.map((r) => {
              const pieces = r.lines.length ? r.lines.reduce((s, l) => s + l.qty, 0) : Number(r.meta?.total) || 0, got = Object.values(r.picked).reduce((s, n) => s + n, 0);
              const pk = metaGet<Who>(r.meta, 'pick'), pc = metaGet<Who>(r.meta, 'pack');
              return (
                <li key={r.id} className="flex items-center gap-2 rounded-2xl bg-[var(--surface)] p-3 ring-1 ring-[var(--line)]">
                  <button onClick={async () => { try { setActive(await getRound(r.id)); } catch { setErr('เปิดรอบไม่สำเร็จ ลองอีกครั้ง'); } }} className="min-w-0 flex-1 text-left">
                    <span className="block truncate font-bold text-[var(--ink)]">{r.name}</span>
                    <span className="block text-xs text-[var(--ink-3)]">{new Date(r.created_at).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {r.created_by_name || '—'} · {branchList.find((b) => b.id === r.branch_id)?.name ?? ''} · หยิบ {num(got)}{pieces ? `/${num(pieces)}` : ' ชิ้น'}</span>
                    {(pk || pc) && <span className="block truncate text-xs text-[var(--ink-3)]">{pk && `หยิบ: ${pk.by.join(', ')}`}{pc && ` · ตรวจ: ${pc.by.join(', ')}`}</span>}
                  </button>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${r.status === 'done' ? 'bg-emerald-500/15 text-emerald-700' : 'bg-[var(--bg)] text-[var(--ink-3)]'}`}>{r.status === 'done' ? 'เสร็จ' : r.status === 'packing' ? 'ตรวจแพ็ก' : 'กำลังหยิบ'}</span>
                  {canEdit && <button aria-label="ลบรอบ" onClick={async () => { if (confirm(`ลบ "${r.name}" ?`)) { try { await deleteRound(r.id); setRounds((x) => x.filter((y) => y.id !== r.id)); } catch (e) { setErr(e instanceof Error ? e.message : 'ลบไม่สำเร็จ'); } } }} className="grid h-9 w-9 place-items-center rounded-full text-[var(--ink-3)] hover:bg-[var(--bg)]"><Trash2 size={16} /></button>}
                </li>
              );
            })}
          </ul>
        )}
        {rounds.length >= show && <button onClick={() => setShow((n) => n + 40)} className="mt-2 min-h-[44px] w-full rounded-2xl text-sm font-bold text-[var(--brand)] ring-1 ring-[var(--line)] hover:bg-[var(--brand-50)]">ดูรอบเก่ากว่านี้</button>}
      </section>
      {pdfOut && <PdfWithdraw onClose={() => setPdfOut(false)} onDone={() => void 0} />}
    </div>
  );
}
