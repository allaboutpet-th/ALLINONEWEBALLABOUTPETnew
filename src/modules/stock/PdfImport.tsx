import { useRef, useState } from 'react';
import { AlertTriangle, FileText, ListPlus } from 'lucide-react';
import { Button, Modal } from '@/components/ui';
import type { WithdrawType } from '@/lib/types';
import { parsePicklist, readImage, readPdf } from '@/lib/picklist';
import { CHANNELS, detectChannel, qtyOf, unitOf, type SItem } from './data';
import { Thumb, num, useStock } from './parts';

export interface PdfLine { item: SItem; qty: number }

/**
 * Read a pick-list PDF (or photo), show each line with photo, name and SKU, and act on it in one tap.
 * Withdraw mode also asks which channel the orders went out through; the system guesses first.
 */
export function PdfImport({ mode, branch, onConfirm, onToList }: {
  mode: 'receive' | 'withdraw'; branch: string;
  onConfirm: (lines: PdfLine[], channel: WithdrawType | null) => Promise<void>;
  onToList: (lines: PdfLine[], channel: WithdrawType | null) => void;
}) {
  const { items } = useStock();
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<{ file: string; lines: PdfLine[]; missing: { sku: string; name: string; qty: number }[]; guessed: boolean } | null>(null);
  const [channel, setChannel] = useState<WithdrawType>('online_shopee');
  const [reading, setReading] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setReading(0); setErr('');
    try {
      const isPdf = f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf');
      const text = isPdf ? await readPdf(f) : await readImage(f, setReading);
      const rows = parsePicklist(text);
      const lines: PdfLine[] = [];
      const missing: { sku: string; name: string; qty: number }[] = [];
      for (const r of rows) {
        const item = items.find((i) => i.sku === r.sku || (i.barcode && i.barcode === r.sku));
        if (item) lines.push({ item, qty: r.qty }); else missing.push(r);
      }
      const ch = detectChannel(text);
      if (ch) setChannel(ch);
      setState({ file: f.name, lines, missing, guessed: !!ch });
    } catch {
      setErr('อ่านไฟล์ไม่ได้ ลองไฟล์ PDF ใบหยิบสินค้าจาก Shopee / TikTok / Lazada');
    } finally {
      setReading(null);
      if (input.current) input.current.value = '';
    }
  };

  const short = state?.lines.filter((l) => mode === 'withdraw' && qtyOf(l.item, branch) < l.qty) ?? [];
  const confirm = async () => {
    if (!state) return;
    setBusy(true); setErr('');
    try { await onConfirm(state.lines, mode === 'withdraw' ? channel : null); setState(null); } catch (e) { setErr(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'); } finally { setBusy(false); }
  };

  return (
    <>
      <input ref={input} type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      <button onClick={() => input.current?.click()} disabled={reading !== null}
        className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-2xl bg-[var(--surface)] px-4 font-bold text-[var(--ink)] shadow-sm ring-1 ring-inset ring-[var(--line)] transition hover:ring-[var(--brand)] disabled:opacity-60">
        <FileText size={18} className="text-[var(--brand)]" />{reading !== null ? `กำลังอ่าน ${Math.round(reading * 100)}%` : 'สแกน PDF'}
      </button>
      {err && !state && <p className="mt-2 text-sm text-[var(--danger)]">{err}</p>}

      {state && (
        <Modal open onClose={() => setState(null)} title={mode === 'withdraw' ? 'เบิกออกจากใบหยิบ' : 'รับเข้าจากเอกสาร'} subtitle={state.file} icon={<FileText size={20} />} size="lg"
          footer={<>
            <Button variant="tertiary" onClick={() => { onToList(state.lines, mode === 'withdraw' ? channel : null); setState(null); }} leftIcon={<ListPlus size={16} />}>ใส่รายการเพื่อแก้ก่อน</Button>
            <Button onClick={confirm} loading={busy} disabled={!state.lines.length || short.length > 0}>
              ยืนยัน{mode === 'withdraw' ? 'เบิกออก' : 'รับเข้า'} {num(state.lines.reduce((t, l) => t + l.qty, 0))} ชิ้น
            </Button>
          </>}>
          {mode === 'withdraw' && (
            <div className="mb-4">
              <p className="mb-1.5 text-sm font-semibold text-[var(--ink-2)]">ออเดอร์นี้ออกผ่าน {state.guessed ? <span className="font-normal text-[var(--ink-3)]">(ระบบเลือกให้ ตรวจอีกครั้ง)</span> : <span className="font-normal text-[var(--ink-3)]">(อ่านจากไฟล์ไม่ได้ เลือกเอง)</span>}</p>
              <ChannelPicker value={channel} onChange={setChannel} only="sell" />
            </div>
          )}
          <ul className="space-y-2">
            {state.lines.map((l) => {
              const left = qtyOf(l.item, branch);
              const bad = mode === 'withdraw' && left < l.qty;
              return (
                <li key={l.item.id} className={`flex items-center gap-3 rounded-2xl p-2.5 ring-1 ring-inset ${bad ? 'bg-red-500/5 ring-red-500/30' : 'ring-[var(--line)]'}`}>
                  <Thumb item={l.item} size={56} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold leading-snug text-[var(--ink)]">{l.item.name}</span>
                    <span className="num block text-xs text-[var(--ink-3)]">SKU {l.item.sku} · มี {num(left)} {unitOf(l.item)}</span>
                    {bad && <span className="text-xs font-semibold text-[var(--danger)]">ของไม่พอ ขาด {l.qty - left}</span>}
                  </span>
                  <span className="num shrink-0 text-2xl font-black text-[var(--ink)]">{mode === 'withdraw' ? '−' : '+'}{num(l.qty)}</span>
                </li>
              );
            })}
          </ul>
          {state.missing.length > 0 && (
            <div className="mt-3 rounded-2xl bg-amber-500/10 p-3 text-sm">
              <p className="flex items-center gap-1.5 font-bold text-amber-700 dark:text-amber-300"><AlertTriangle size={16} />ไม่พบในระบบ {state.missing.length} รายการ (ข้าม)</p>
              <ul className="num mt-1 space-y-0.5 text-[var(--ink-2)]">{state.missing.map((m) => <li key={m.sku}>{m.sku} · {m.name || '—'} × {m.qty}</li>)}</ul>
            </div>
          )}
          {!state.lines.length && <p className="py-6 text-center text-[var(--ink-3)]">ไม่พบสินค้าที่ตรงกับ SKU ในไฟล์</p>}
          {short.length > 0 && <p className="mt-3 text-sm font-semibold text-[var(--danger)]">มีของไม่พอ {short.length} รายการ กด "ใส่รายการเพื่อแก้ก่อน" เพื่อปรับจำนวน</p>}
          {err && <p className="mt-3 rounded-2xl bg-red-500/10 p-3 text-sm text-[var(--danger)]">{err}</p>}
        </Modal>
      )}
    </>
  );
}

export function ChannelPicker({ value, onChange, only }: { value: WithdrawType; onChange: (c: WithdrawType) => void; only?: 'sell' }) {
  return (
    <div role="radiogroup" aria-label="ช่องทาง" className="flex flex-wrap gap-1.5">
      {CHANNELS.filter((c) => !only || c.group === only).map((c) => (
        <button key={c.key} type="button" role="radio" aria-checked={value === c.key} onClick={() => onChange(c.key)}
          className={`min-h-[40px] rounded-full px-3.5 text-sm font-semibold transition ${value === c.key ? 'text-white shadow-md' : c.group === 'other' ? 'bg-[var(--bg)] text-[var(--ink-3)]' : 'bg-[var(--bg)] text-[var(--ink-2)]'}`}
          style={value === c.key ? { background: 'var(--brand-grad)' } : undefined}>{c.label}</button>
      ))}
    </div>
  );
}
