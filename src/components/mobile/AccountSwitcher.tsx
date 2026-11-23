import { useEffect, useState } from 'react';
import { Check, Loader2, LogOut, Plus, X } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { ACCOUNTS_EVENT, addAccount, forgetAccount, refreshAccountInfo, savedAccounts, switchAccount, type SavedAccount } from '@/lib/accounts';
import { Sheet } from './ui';

/** Accounts remembered on this device: tap to switch at once, add another, forget one, or sign out. */
export function AccountSwitcher({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { session, signOut } = useAuth();
  const [list, setList] = useState<SavedAccount[]>(savedAccounts);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { const f = () => setList(savedAccounts()); window.addEventListener(ACCOUNTS_EVENT, f); f(); return () => window.removeEventListener(ACCOUNTS_EVENT, f); }, [open]);
  useEffect(() => { if (open) refreshAccountInfo().catch(() => {}); }, [open]);
  const me = session?.user?.id;

  const go = async (a: SavedAccount) => {
    if (a.id === me) return onClose();
    setBusy(a.id); setErr('');
    const e = await switchAccount(a.id);
    setBusy('');
    if (e) setErr(e); else { onClose(); window.location.hash = ''; }
  };

  return (
    <Sheet open={open} onClose={onClose} title="สลับบัญชี">
      <div className="overflow-hidden rounded-2xl ring-1 ring-inset ring-[var(--line)]">
        {list.map((a) => (
          <div key={a.id} className="flex items-center gap-3 border-b border-[var(--line)] px-3 py-2.5 last:border-b-0">
            <button onClick={() => go(a)} disabled={!!busy} className="flex min-w-0 flex-1 items-center gap-3 text-left">
              <span className="h-11 w-11 shrink-0 overflow-hidden rounded-full bg-[var(--brand-50)]">
                {a.avatar ? <img src={a.avatar} alt="" className="h-full w-full object-cover" /> : <span className="grid h-full w-full place-items-center font-bold text-[var(--brand)]">{(a.name || a.email || '?').charAt(0)}</span>}
              </span>
              <span className="min-w-0 flex-1"><span className="block truncate font-semibold text-[var(--ink)]">{a.name || a.email}</span><span className="block truncate text-xs text-[var(--ink-3)]">{a.email}</span></span>
              {busy === a.id ? <Loader2 size={20} className="animate-spin text-[var(--ink-3)]" /> : a.id === me ? <span className="grid h-6 w-6 place-items-center rounded-full bg-[#1877F2] text-white"><Check size={15} /></span> : null}
            </button>
            {a.id !== me && <button onClick={() => forgetAccount(a.id)} aria-label={`เอา ${a.name} ออกจากเครื่องนี้`} title="เอาออกจากเครื่องนี้" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[var(--ink-3)] hover:bg-[var(--bg)]"><X size={16} /></button>}
          </div>
        ))}
        <button onClick={() => addAccount()} className="flex w-full items-center gap-3 px-3 py-3 text-left font-semibold text-[var(--ink)] hover:bg-[var(--bg)]">
          <span className="grid h-11 w-11 place-items-center rounded-full bg-[var(--bg)]"><Plus size={20} /></span>เพิ่มบัญชี
        </button>
      </div>
      {err && <p className="mt-3 rounded-xl bg-red-500/10 p-3 text-sm text-[var(--danger)]">{err}</p>}
      <p className="mt-3 text-xs text-[var(--ink-3)]">บัญชีที่เคยเข้าในเครื่องนี้จะถูกจำไว้ กดชื่อเพื่อสลับได้ทันทีไม่ต้องใส่รหัส · ✕ = เอาออกจากเครื่องนี้ · เครื่องที่หลายคนใช้ร่วมกัน ควรกดออกจากระบบเมื่อเลิกใช้</p>
      <button onClick={() => signOut()} className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-[var(--danger)] hover:bg-red-500/10"><LogOut size={16} />ออกจากระบบบัญชีนี้</button>
    </Sheet>
  );
}
