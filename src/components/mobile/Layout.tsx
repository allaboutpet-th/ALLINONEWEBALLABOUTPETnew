import { createContext, useContext, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { Home, Fingerprint, ScanLine, Receipt, User, LayoutGrid } from 'lucide-react';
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

/** Desktop navigation (lg and up): the bottom bar becomes a left rail with every menu by category. */
function SideNav({ current, onNavigate }: { current: string; onNavigate: (k: string) => void }) {
  const { profile } = useAuth();
  const menu = useMenu();
  const shown = new Set(PRIMARY.map((p) => p.key));
  const item = (key: string, label: string, Icon: typeof Home, tint?: string) => {
    const on = current === key;
    return (
      <button key={key} onClick={() => onNavigate(key)} aria-current={on ? 'page' : undefined}
        className={`relative flex min-h-[42px] w-full items-center gap-3 rounded-xl px-3 text-left text-[14px] transition-colors ${on ? 'font-bold text-white' : 'text-[var(--ink-2)] hover:bg-[var(--bg)] hover:text-[var(--ink)]'}`}>
        {on && <motion.span layoutId="side-active" className="absolute inset-0 rounded-xl shadow-[0_8px_18px_rgb(var(--brand-rgb)/.28)]" style={{ background: 'var(--brand-grad)' }} transition={{ type: 'spring', stiffness: 480, damping: 38 }} />}
        <Icon size={19} className="relative shrink-0" style={!on && tint ? { color: tint } : undefined} />
        <span className="relative truncate">{label}</span>
      </button>
    );
  };
  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-[272px] flex-col border-r border-[var(--line)] bg-[var(--surface)] lg:flex">
      <div className="flex items-center gap-3 px-5 py-5">
        <span className="grid h-10 w-10 place-items-center rounded-2xl text-lg font-black text-white shadow-[0_8px_18px_rgb(var(--brand-rgb)/.35)]" style={{ background: 'var(--brand-grad)' }}>A</span>
        <div className="min-w-0">
          <p className="truncate text-[15px] font-extrabold text-[var(--ink)]">All About Pet</p>
          <p className="truncate text-xs text-[var(--ink-3)]">{profile?.full_name ?? ''}</p>
        </div>
      </div>
      <nav aria-label="เมนูหลัก" className="no-scrollbar flex-1 space-y-5 overflow-y-auto px-3 pb-6">
        <div className="space-y-0.5">{PRIMARY.map((p) => item(p.key, p.label, p.icon))}</div>
        {CATEGORIES.map((c) => {
          const items = menu.filter((m) => m.cat === c.key && !shown.has(m.key));
          if (!items.length) return null;
          return (
            <div key={c.key}>
              <p className="px-3 pb-1 text-[11px] font-bold uppercase tracking-[.08em] text-[var(--ink-3)]">{c.label}</p>
              <div className="space-y-0.5">{items.map((m) => item(m.key, m.label, m.icon, m.tint))}</div>
            </div>
          );
        })}
      </nav>
    </aside>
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

  if (current === 'scan') return <>{children}</>;

  return (
    <div className="min-h-[100dvh] bg-[var(--bg)] lg:pl-[272px]">
      <SideNav current={current} onNavigate={onNavigate} />
      {!isTab && <SubHeader title={title || ''} onBack={onBack} />}
      <motion.main
        key={current}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
        className={isTab
          ? `mx-auto max-w-screen-sm pb-[calc(96px+env(safe-area-inset-bottom))] lg:px-6 lg:pb-10 lg:pt-6 ${current === 'home' ? 'lg:max-w-6xl' : 'lg:max-w-3xl'}`
          : 'mx-auto max-w-5xl px-4 py-4 pb-[calc(24px+env(safe-area-inset-bottom))] lg:max-w-7xl lg:px-8 lg:py-6'}
      >
        {children}
      </motion.main>
      {isTab && <BottomNav current={current} onNavigate={onNavigate} />}
    </div>
  );
}
