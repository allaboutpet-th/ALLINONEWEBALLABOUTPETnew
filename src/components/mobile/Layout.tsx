import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Home, Fingerprint, ScanLine, Receipt, User, LayoutGrid, Camera, ChevronDown, Sun, Moon, PanelLeftClose, ArrowLeftRight } from 'lucide-react';
import { AccountSwitcher } from './AccountSwitcher';
import { useTheme } from '@/lib/theme';
import { useBrandLogo } from '@/lib/brand';
import { useAuth } from '@/lib/auth';
import { CATEGORIES, useMenu } from '@/lib/menu';
import { SubHeader } from './ui';

export const NavContext = createContext<{ go: (page: string) => void; back: () => void }>({ go: () => {}, back: () => {} });
export const useNav = () => useContext(NavContext);

export const TABS = ['home', 'checkin', 'scan', 'sales', 'me'] as const;

const SIDE_TABS = [
  { key: 'home', label: 'หน้าหลัก', icon: Home },
  { key: 'checkin', label: 'เช็คอิน', icon: Fingerprint },
  null, // centre scan button
  { key: 'sales', label: 'บันทึกยอดขาย', icon: Receipt },
  { key: 'me', label: 'ฉัน', icon: User },
];

export function BottomNav({ current, onNavigate }: { current: string; onNavigate: (k: string) => void }) {
  return (
    <nav
      aria-label="เมนูหลัก"
      className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-screen-sm rounded-t-[28px] lg:hidden bg-white/95 backdrop-blur shadow-[0_-6px_30px_rgba(17,24,39,.08)] safe-bottom"
    >
      <div className="grid h-[68px] grid-cols-5 items-end pb-2">
        {SIDE_TABS.map((t, i) =>
          t ? (
            <button
              key={t.key}
              onClick={() => onNavigate(t.key)}
              aria-current={current === t.key ? 'page' : undefined}
              className={`flex h-full flex-col items-center justify-end gap-1 transition-colors ${current === t.key ? 'text-[var(--brand)]' : 'text-[var(--ink-2)]'}`}
            >
              <motion.span animate={{ scale: current === t.key ? 1.08 : 1 }} transition={{ type: 'spring', stiffness: 500, damping: 25 }}>
                <t.icon size={25} strokeWidth={current === t.key ? 2.2 : 1.7} />
              </motion.span>
              <span className={`whitespace-nowrap text-[11.5px] ${current === t.key ? 'font-bold' : ''}`}>{t.label}</span>
            </button>
          ) : (
            <div key={i} className="relative flex justify-center">
              <motion.button
                whileTap={{ scale: 0.92 }}
                onClick={() => onNavigate('scan')}
                aria-label="สแกนใบออเดอร์"
                className="absolute -top-[52px] grid h-[66px] w-[66px] place-items-center rounded-full text-white shadow-[0_8px_20px_rgb(var(--brand-rgb)/.45)] ring-[5px] ring-white"
                style={{ background: 'var(--brand-grad)' }}
              >
                <ScanLine size={30} strokeWidth={2} />
              </motion.button>
            </div>
          ),
        )}
      </div>
    </nav>
  );
}

const PRIMARY = [
  { key: 'home', label: 'หน้าหลัก', icon: Home },
  { key: 'checkin', label: 'เช็คอิน', icon: Fingerprint },
  { key: 'scan', label: 'สแกนใบออเดอร์', icon: ScanLine },
  { key: 'sales', label: 'บันทึกยอดขาย', icon: Receipt },
  { key: 'services', label: 'บริการทั้งหมด', icon: LayoutGrid },
  { key: 'me', label: 'ฉัน', icon: User },
];

/** Desktop navigation (lg and up): floating glass rail with logo, collapsible categories and a slim mode. */
function SideNav({ current, onNavigate, slim, onSlim }: { current: string; onNavigate: (k: string) => void; slim: boolean; onSlim: () => void }) {
  const { profile, user, access } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const menu = useMenu();
  const [logo, uploadLogo] = useBrandLogo();
  const [logoErr, setLogoErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const [switching, setSwitching] = useState(false);
  const canEditLogo = access.system_settings === 'full';
  const shown = new Set(PRIMARY.map((p) => p.key));
  const [closed, setClosed] = useState<Record<string, boolean>>({});

  const item = (key: string, label: string, Icon: typeof Home, tint?: string) => {
    const on = current === key;
    return (
      <button key={key} onClick={() => onNavigate(key)} aria-current={on ? 'page' : undefined} title={slim ? label : undefined}
        className={`group relative flex min-h-[42px] w-full items-center gap-3 rounded-2xl text-left text-[14px] transition-colors ${slim ? 'justify-center px-0' : 'px-3'} ${on ? 'font-bold text-white' : 'text-[var(--ink-2)] hover:text-[var(--ink)]'}`}>
        {on
          ? <motion.span layoutId="side-active" className="absolute inset-0 rounded-2xl shadow-[0_10px_22px_rgb(var(--brand-rgb)/.32)]" style={{ background: 'var(--brand-grad)' }} transition={{ type: 'spring', stiffness: 420, damping: 36 }} />
          : <span className="absolute inset-0 scale-95 rounded-2xl bg-[var(--bg)] opacity-0 transition duration-200 group-hover:scale-100 group-hover:opacity-100" />}
        <span className={`relative grid h-8 w-8 shrink-0 place-items-center rounded-xl transition-transform duration-200 group-hover:scale-110 ${on ? '' : 'bg-[var(--surface)]'}`}
          style={!on && tint ? { color: tint, background: `color-mix(in srgb, ${tint} 12%, transparent)` } : undefined}>
          <Icon size={18} />
        </span>
        {!slim && <span className="relative truncate">{label}</span>}
      </button>
    );
  };

  return (
    <motion.aside
      animate={{ width: slim ? 84 : 264 }}
      transition={{ type: 'spring', stiffness: 320, damping: 34 }}
      className="fixed inset-y-3 left-3 z-40 hidden flex-col overflow-hidden rounded-[28px] border border-[var(--line)] bg-[color-mix(in_srgb,var(--surface)_88%,transparent)] shadow-[0_20px_50px_rgba(17,24,39,.10)] backdrop-blur-xl lg:flex"
    >
      {/* Brand */}
      <div className={`relative flex items-center gap-3 pb-3 pt-4 ${slim ? 'justify-center px-2' : 'px-4'}`}>
        <button
          onClick={() => (canEditLogo ? fileRef.current?.click() : onNavigate('home'))}
          title={canEditLogo ? 'คลิกเพื่อเปลี่ยนโลโก้' : 'หน้าหลัก'}
          className="group relative h-12 w-12 shrink-0 overflow-hidden rounded-2xl shadow-[0_10px_22px_rgb(var(--brand-rgb)/.35)]"
          style={logo ? undefined : { background: 'var(--brand-grad)' }}
        >
          {logo ? <img src={logo} alt="โลโก้ร้าน" className="h-full w-full bg-white object-contain" /> : <span className="grid h-full w-full place-items-center text-xl font-black text-white">A</span>}
          {canEditLogo && <span className="absolute inset-0 grid place-items-center bg-black/45 text-white opacity-0 transition group-hover:opacity-100"><Camera size={18} /></span>}
        </button>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f && user) setLogoErr((await uploadLogo(f, user.id)) ?? '');
        }} />
        {!slim && (
          <div className="min-w-0">
            <p className="truncate text-[16px] font-extrabold tracking-tight text-[var(--ink)]">All About Pet</p>
            <p className="truncate text-xs text-[var(--ink-3)]">ระบบจัดการร้าน</p>
          </div>
        )}
      </div>
      {logoErr && !slim && <p className="px-4 pb-2 text-xs text-[var(--danger)]">{logoErr}</p>}

      <nav aria-label="เมนูหลัก" className="no-scrollbar flex-1 space-y-3 overflow-y-auto px-3 pb-6 [mask-image:linear-gradient(to_bottom,#000_calc(100%-28px),transparent)]">
        <div className="space-y-1">{PRIMARY.map((p) => item(p.key, p.label, p.icon))}</div>
        {CATEGORIES.map((c) => {
          const items = menu.filter((m) => m.cat === c.key && !shown.has(m.key));
          if (!items.length) return null;
          const isOpen = slim || !closed[c.key] || items.some((m) => m.key === current);
          return (
            <div key={c.key}>
              {slim ? <span className="block h-2" /> : (
                <button onClick={() => setClosed((m) => ({ ...m, [c.key]: !m[c.key] }))} aria-expanded={isOpen}
                  className="flex w-full items-center justify-between px-3 pb-1.5 text-[11px] font-bold uppercase tracking-[.1em] text-[var(--ink-3)] hover:text-[var(--ink-2)]">
                  <span className="min-w-0 text-left">{c.label}{c.note && <span className="block text-[10px] font-medium normal-case tracking-normal">{c.note}</span>}</span>
                  <motion.span animate={{ rotate: isOpen ? 0 : -90 }}><ChevronDown size={14} /></motion.span>
                </button>
              )}
              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22 }} className="space-y-1 overflow-hidden">
                    {items.map((m) => item(m.key, m.soon ? `${m.label} (เร็วๆ นี้)` : m.label, m.icon, m.tint))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </nav>

      {/* Footer: me, theme, collapse */}
      <div className={`p-3 pt-1 ${slim ? 'space-y-2' : 'flex items-center gap-2'}`}>
        <button onClick={() => onNavigate('me')} title="ฉัน" className={`flex min-w-0 items-center gap-2.5 rounded-2xl p-1.5 text-left transition hover:bg-[var(--bg)] ${slim ? 'mx-auto' : 'flex-1'}`}>
          <span className="h-9 w-9 shrink-0 overflow-hidden rounded-full bg-[var(--brand-50)]">
            {profile?.avatar_url ? <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" /> : <span className="grid h-full w-full place-items-center text-sm font-bold text-[var(--brand)]">{(profile?.full_name ?? '?').charAt(0)}</span>}
          </span>
          {!slim && <span className="min-w-0"><span className="block truncate text-sm font-semibold text-[var(--ink)]">{profile?.full_name ?? ''}</span><span className="block truncate text-xs text-[var(--ink-3)]">{profile?.position ?? 'บัญชีของฉัน'}</span></span>}
        </button>
        <button onClick={() => setSwitching(true)} aria-label="สลับบัญชี" title="สลับบัญชี / เพิ่มบัญชี" className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-[var(--ink-2)] hover:bg-[var(--bg)] ${slim ? 'mx-auto' : ''}`}>
          <ArrowLeftRight size={18} />
        </button>
        <AccountSwitcher open={switching} onClose={() => setSwitching(false)} />
        <button onClick={toggleTheme} aria-label="สลับโหมดสว่าง/มืด" title="โหมดสว่าง/มืด" className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-[var(--ink-2)] hover:bg-[var(--bg)] ${slim ? 'mx-auto' : ''}`}>
          <motion.span key={theme} initial={{ rotate: -90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }}>{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</motion.span>
        </button>
        <button onClick={onSlim} aria-label={slim ? 'ขยายเมนู' : 'ย่อเมนู'} title={slim ? 'ขยายเมนู' : 'ย่อเมนู'} className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-[var(--ink-2)] hover:bg-[var(--bg)] ${slim ? 'mx-auto' : ''}`}>
          <motion.span animate={{ rotate: slim ? 180 : 0 }}><PanelLeftClose size={18} /></motion.span>
        </button>
      </div>
    </motion.aside>
  );
}

/** Tab pages get the bottom bar; sub pages get a back header. */
export function Layout({
  current,
  title,
  onNavigate,
  onBack,
  children,
}: {
  current: string;
  title?: string;
  onNavigate: (key: string) => void;
  onBack: () => void;
  children: ReactNode;
}) {
  const isTab = (TABS as readonly string[]).includes(current);
  const [slim, setSlim] = useState(() => { try { return localStorage.getItem('aap:side-slim') === '1'; } catch { return false; } });
  const toggleSlim = () => setSlim((v) => { try { localStorage.setItem('aap:side-slim', v ? '0' : '1'); } catch { /* ignore */ } return !v; });

  if (current === 'scan') return <>{children}</>;

  return (
    <div className={`min-h-[100dvh] bg-[var(--bg)] transition-[padding] duration-300 ${slim ? 'lg:pl-[100px]' : 'lg:pl-[280px]'}`}>
      <SideNav current={current} onNavigate={onNavigate} slim={slim} onSlim={toggleSlim} />
      {!isTab && <SubHeader title={title || ''} onBack={onBack} />}
      <motion.main
        key={current}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
        className={isTab
          ? `mx-auto max-w-screen-sm pb-[calc(96px+env(safe-area-inset-bottom))] lg:max-w-none lg:px-4 lg:pb-10 lg:pt-5`
          : current === 'stock'
            ? 'w-full px-1.5 py-2 pb-[calc(24px+env(safe-area-inset-bottom))] lg:px-2 lg:py-3'
            : 'mx-auto max-w-5xl px-4 py-4 pb-[calc(24px+env(safe-area-inset-bottom))] lg:max-w-none lg:px-4 lg:py-5'}
      >
        {children}
      </motion.main>
      {isTab && <BottomNav current={current} onNavigate={onNavigate} />}
    </div>
  );
}
