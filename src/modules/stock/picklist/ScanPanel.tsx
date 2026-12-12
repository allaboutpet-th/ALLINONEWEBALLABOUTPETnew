import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Check, ClipboardList } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useStock } from '../parts';
import { CameraScan } from './CameraScan';
import { ZoomImg } from './Zoom';
import { build, getRound, listRounds, metaGet, patchRound, type Round, type Short, type Who } from './model';

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, '').replace(/^0+(?=\d)/, '');

/**
 * The open pick round shown on the scan page ("ยิงสินค้า"): what has to be taken out, per SKU, with the sold option highlighted,
 * so the person shooting knows what to scan. The phone camera can tick items (+1 per barcode) instead of a scanner gun.
 */
export function ScanPanel({ branch }: { branch: string }) {
  const { items } = useStock();
  const { profile, user } = useAuth();
  const me = profile?.nickname || profile?.full_name || user?.email?.split('@')[0] || '';
  const [rounds, setRounds] = useState<Round[]>([]);
  const [sel, setSel] = useState('');
  const [cam, setCam] = useState(false);
  const [open, setOpen] = useState(true);
  const [needSql, setNeedSql] = useState(false);
  const inflight = useRef(0);
  const [lines, setLines] = useState<Record<string, Round['lines']>>({});

  // Light list only (no pictures), refreshed every 30 s while the page is visible: this panel sits on the busiest screen,
  // so it must never pull megabytes or listen to every tap of every other person.
  const load = useCallback(async () => {
    if (inflight.current || document.hidden) return;
    try { const r = (await listRounds()).filter((x) => x.status !== 'done'); setRounds(r); setNeedSql(false); } catch { setNeedSql(true); }
  }, []);
  useEffect(() => {
    load();
    const t = window.setInterval(load, 30000);
    const vis = () => { if (!document.hidden) load(); };
    document.addEventListener('visibilitychange', vis);
    return () => { window.clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }, [load]);

  const mine = useMemo(() => rounds.filter((r) => !r.branch_id || r.branch_id === branch), [rounds, branch]);
  const round = mine.find((r) => r.id === sel) ?? mine[0];
  // the pictures of the round shown are fetched once, only when it is shown
  useEffect(() => {
    if (!round || lines[round.id]) return;
    let on = true;
    getRound(round.id).then((r) => { if (on) setLines((m) => ({ ...m, [r.id]: r.lines })); }).catch(() => {});
    return () => { on = false; };
  }, [round?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const { products } = useMemo(() => build((round && lines[round.id]) || []), [round, lines]);
  if (needSql || !round) return null;

  const picked = round.picked ?? {};
  const isShort = (k: string) => !!metaGet<Short>(round.meta, `s:${k}`);
  const total = products.reduce((s, p) => s + p.qty, 0);
  const got = products.reduce((s, p) => s + Math.min(p.qty, picked[p.key] ?? 0), 0);
  const todo = products.filter((p) => (picked[p.key] ?? 0) < p.qty && !isShort(p.key));
  const finished = products.filter((p) => (picked[p.key] ?? 0) >= p.qty || isShort(p.key));

  const match = (sku: string, code: string) => {
    const c = norm(code), mineSku = norm(sku);
    if (!mineSku) return false;
    return mineSku === c || items.some((i) => [i.sku, i.barcode].some((x) => x && norm(x) === c) && [i.sku, i.barcode].some((x) => x && norm(x) === mineSku));
  };
  const tick = async (key: string, n: number) => {
    const prev = metaGet<Who>(round.meta, 'pick');
    const nextPicked = { ...picked, [key]: n };
    const all = products.every((p) => (nextPicked[p.key] ?? 0) >= p.qty || isShort(p.key));
    const who: Who = { by: [...new Set([...(prev?.by ?? []), me])], start: prev?.start ?? new Date().toISOString(), done: all ? prev?.done ?? new Date().toISOString() : null };
    const status: Round['status'] = all ? (round.status === 'done' ? 'done' : 'packing') : 'picking';
    setRounds((rs) => rs.map((r) => (r.id === round.id ? { ...r, picked: nextPicked, status, meta: { ...r.meta, pick: who } } : r)));
    inflight.current++;
    try { await patchRound(round.id, { picked: { [key]: n }, meta: { pick: who }, status }); } finally { inflight.current--; }
  };
  const onCode = (code: string) => {
    const p = products.find((x) => match(x.sku, code));
    if (!p) return { ok: false, msg: `ไม่พบ "${code}" ในรอบนี้` };
    const c = picked[p.key] ?? 0;
    if (c >= p.qty) return { ok: false, msg: `${p.name} ครบแล้ว (${p.qty})` };
    tick(p.key, c + 1);
    return { ok: true, msg: `${p.name}${p.variation ? ' · ' + p.variation : ''} · ${c + 1}/${p.qty}` };
  };

  const Card = ({ p, dim }: { p: (typeof products)[number]; dim?: boolean }) => {
    const g = picked[p.key] ?? 0, sh = isShort(p.key);
    return (
      <li className={`flex items-center gap-3 rounded-2xl p-2.5 ring-1 ${dim ? 'bg-emerald-500/[0.07] opacity-70 ring-emerald-500/30' : 'bg-[var(--surface)] ring-[var(--line)]'}`}>
        {p.photo ? <ZoomImg src={p.photo} className="h-16 w-16 rounded-xl bg-white object-contain ring-1 ring-inset ring-[var(--line)]"
          caption={<><p className="text-lg font-extrabold">{p.name}</p>{p.variation && <p className="mt-1 inline-block rounded-lg bg-yellow-200 px-3 py-1 text-xl font-black text-yellow-950">{p.variation}</p>}<p className="num mt-1 text-lg font-bold">SKU {p.sku || '—'} · ต้องหยิบ {p.qty}</p></>} />
          : <span className="grid h-16 w-16 shrink-0 place-items-center rounded-xl bg-[var(--bg)] text-xl font-black text-[var(--ink-3)]">{p.name.charAt(0)}</span>}
        <div className="min-w-0 flex-1">
          {p.nameImg ? <img src={p.nameImg.url} alt={p.name} className="block max-w-full" style={{ width: Math.min(p.nameImg.width, 300) }} /> : <p className="line-clamp-2 text-[15px] font-extrabold leading-snug text-[var(--ink)]">{p.name}</p>}
          {p.variation.trim() && !/^[-–—]+$/.test(p.variation.trim()) && <p className="mt-0.5 inline-block max-w-full rounded-md bg-yellow-200 px-2 py-0.5 text-[16px] font-black leading-snug text-yellow-950 ring-1 ring-yellow-500">{p.variation}</p>}
          <p className="num text-[13px] font-bold text-[var(--brand-600)]">SKU {p.sku || '—'}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="num text-2xl font-black leading-none text-[var(--ink)]">{g}<span className="text-base font-bold text-[var(--ink-3)]">/{p.qty}</span></p>
          {sh ? <p className="mt-1 rounded-full bg-[var(--danger)] px-2 text-[11px] font-extrabold text-white">ขาด {p.qty - Math.min(g, p.qty)}</p> : dim ? <Check size={18} className="ml-auto mt-1 text-emerald-600" /> : null}
        </div>
      </li>
    );
  };

  return (
    <section className="mb-4 overflow-hidden rounded-3xl bg-[var(--brand-50)] ring-2 ring-[var(--brand)]/40">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 px-4 py-3 text-left">
        <ClipboardList size={20} className="shrink-0 text-[var(--brand-600)]" />
        <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-extrabold text-[var(--ink)]">รอบหยิบ: {round.name}</span>
          <span className="block text-xs text-[var(--ink-3)]">ต้องยิง {todo.length} รายการ · หยิบแล้ว {got}/{total} ชิ้น</span></span>
        <span className="text-xs font-bold text-[var(--brand-600)]">{open ? 'ซ่อน' : 'แสดง'}</span>
      </button>
      {open && (
        <div className="space-y-3 px-3 pb-3">
          <div className="flex gap-2">
            {mine.length > 1 && <select value={round.id} onChange={(e) => setSel(e.target.value)} className="h-11 min-w-0 flex-1 rounded-xl border-0 bg-[var(--surface)] px-3 text-sm font-bold ring-1 ring-inset ring-[var(--line)]">{mine.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>}
            <button onClick={() => setCam(true)} className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--brand)] px-4 text-sm font-bold text-white"><Camera size={18} />สแกนด้วยกล้องหลัง (นับหยิบ)</button>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[var(--surface)]"><div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${total ? (got / total) * 100 : 0}%` }} /></div>
          <p className="text-xs font-extrabold uppercase tracking-wide text-[var(--ink-3)]">ยังต้องหยิบ / ยิง ({todo.length})</p>
          <ul className="space-y-2">{todo.map((p) => <Card key={p.key} p={p} />)}{todo.length === 0 && !lines[round.id] && <li className="rounded-2xl bg-[var(--surface)] p-4 text-center text-sm text-[var(--ink-3)]">กำลังโหลดรายการ…</li>}{todo.length === 0 && !!lines[round.id] && <li className="rounded-2xl bg-emerald-500/10 p-4 text-center text-sm font-bold text-emerald-700">หยิบครบทุกรายการแล้ว</li>}</ul>
          {finished.length > 0 && (<>
            <p className="text-xs font-extrabold uppercase tracking-wide text-[var(--ink-3)]">หยิบครบแล้ว ({finished.length})</p>
            <ul className="space-y-2">{finished.map((p) => <Card key={p.key} p={p} dim />)}</ul>
          </>)}
        </div>
      )}
      {cam && <CameraScan title={`นับหยิบ · ${round.name}`} onClose={() => setCam(false)} onCode={onCode} />}
    </section>
  );
}
