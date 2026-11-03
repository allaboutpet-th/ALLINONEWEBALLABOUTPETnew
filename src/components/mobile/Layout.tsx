import { createContext, useContext, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { Home, Fingerprint, ScanLine, Receipt, User } from 'lucide-react';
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
      className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-screen-sm rounded-t-[28px] bg-white/95 backdrop-blur shadow-[0_-6px_30px_rgba(17,24,39,.08)] safe-bottom"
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
    <div className="min-h-[100dvh] bg-[var(--bg)]">
      {!isTab && <SubHeader title={title || ''} onBack={onBack} />}
      <motion.main
        key={current}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
        className={isTab ? 'mx-auto max-w-screen-sm pb-[calc(96px+env(safe-area-inset-bottom))]' : 'mx-auto max-w-5xl px-4 py-4 pb-[calc(24px+env(safe-area-inset-bottom))]'}
      >
        {children}
      </motion.main>
      {isTab && <BottomNav current={current} onNavigate={onNavigate} />}
    </div>
  );
}
