import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { BarChart3, ClipboardList, FlaskConical, Handshake, RefreshCw, ScanBarcode, Sheet } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { NoAccess } from '@/components/NoAccess';
import { setHash } from '@/lib/hash';
import { loadStock, quickEditDb, readStockCache, writeStockCache, saveProductDb, type ProductInput, type SItem } from './data';
import { demoItems } from './demo';
import { StockCtx, ease, type StockApi } from './parts';
import { ProductForm } from './ProductForm';
import { Scan } from './Scan';
import { StockSheet } from './StockSheet';
import { BuddySheet } from './BuddySheet';
import { DailySummary } from './DailySummary';
import { Plan } from './Plan';
import { NotesProvider } from './notes';
import { PresenceChips, useStockRoom } from './presence';
import { SheetSyncCtx, useSheetSync } from './scan/sheetSync';

type Tab = 'scan' | 'sheet' | 'buddy' | 'summary' | 'plan';
const TABS: { key: Tab; label: string; short: string; icon: typeof Sheet }[] = [
  { key: 'scan', label: 'ยิงสินค้า', short: 'ยิง', icon: ScanBarcode },
  { key: 'sheet', label: 'สต๊อก', short: 'สต๊อก', icon: Sheet },
  { key: 'buddy', label: 'บัดดี้ / Nikke', short: 'บัดดี้', icon: Handshake },
  { key: 'summary', label: 'สรุปรายวัน', short: 'สรุป', icon: BarChart3 },
  { key: 'plan', label: 'วางแผน', short: 'วางแผน', icon: ClipboardList },
];

export function Stock() {
  const { access, branches, user, profile } = useAuth();
  const [tab, setTab] = useState<Tab>(() => {
    const h = window.location.hash.replace('#stk-', '') as Tab;
    if (TABS.some((t) => t.key === h)) return h;
    // Open where you were last time (scan station by default).
    let last: string | null = null;
    try { last = localStorage.getItem('aap:stock:tab'); } catch { /* private mode */ }
    return TABS.some((t) => t.key === last) ? (last as Tab) : 'scan';
  });
  const firstDone = useRef(false);
  const [items, setItems] = useState<SItem[]>([]);
  const [demo, setDemo] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [branch, setBranch] = useState<string | null>(null);
  const [editing, setEditing] = useState<SItem | null | undefined>(undefined); // undefined = closed, null = new

  const branchList = useMemo(() => {
    const live = branches.filter((b) => b.is_active).map((b) => ({ id: b.id, name: b.name }));
    return live.length ? live : [{ id: 'demo-a', name: 'สาขาตัวอย่าง A' }, { id: 'demo-b', name: 'สาขาตัวอย่าง B' }];
  }, [branches]);

  const reload = useCallback(async () => {
    setError('');
    try {
      // First open on this device: show the last copy at once, the fresh load replaces it a moment later.
      if (!firstDone.current) { firstDone.current = true; const c = await readStockCache(); if (c?.length) { setItems(c); setDemo(false); setLoading(false); } }
      const real = await loadStock();
      // No products yet (stock was cleared, waiting for the sheet): show sample data so the screens can be tried.
      if (real.length === 0) { setItems(demoItems(branchList.map((b) => b.id))); setDemo(true); }
      else { setItems(real); setDemo(false); writeStockCache(real); }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'โหลดสต็อกไม่สำเร็จ');
    } finally { setLoading(false); }
  }, [branchList]);
  useEffect(() => { reload(); }, [reload]);

  const go = (t: Tab) => { setTab(t); setHash(`stk-${t}`); try { localStorage.setItem('aap:stock:tab', t); } catch { /* private mode */ } window.scrollTo({ top: 0, behavior: 'smooth' }); };

  const room = useStockRoom({ on: !demo && !loading && access.stock !== 'none', me: user ? { id: user.id, name: profile?.nickname || profile?.full_name || user.email?.split('@')[0] || '', avatar: profile?.avatar_url ?? null } : null, tab, reload });

  const api: StockApi = {
    items, demo, loading, error, branch, setBranch, branchList,
    canEdit: access.stock === 'full',
    branchName: (id) => branchList.find((b) => b.id === id)?.name ?? '—',
    reload,
    saveProduct: async (id: string | null, p: ProductInput) => {
      if (id?.startsWith('demo-')) {
        return setItems((it) => it.map((i) => i.id !== id ? i : { ...i, name: p.name, brand: p.brand, category: p.category, sku: p.sku, barcode: p.barcode, image: p.image || null, unit: p.unit, min: p.min,
          lots: i.lots.map((l) => ({ ...l, cost: p.cost, store: p.store, online: p.online })) }));
      }
      // A real product saved while samples are shown is the first real one: reload swaps samples for real data.
      await saveProductDb(id, p); await reload(); room.changed();
    },
    quickEdit: async (ids, v) => {
      if (demo) {
        setItems((it) => it.map((i) => !ids.includes(i.id) ? i : {
          ...i, min: v.min ?? i.min, brand: v.brand ?? i.brand, category: v.category ?? i.category,
          lots: i.lots.map((l) => ({ ...l, store: v.store ?? l.store, online: { ...l.online, ...v.online } })),
        }));
        return;
      }
      await quickEditDb(ids, v); room.changed();
      setItems((it) => it.map((i) => !ids.includes(i.id) ? i : {
        ...i, min: v.min ?? i.min, brand: v.brand ?? i.brand, category: v.category ?? i.category,
        lots: i.lots.map((l) => ({ ...l, store: v.store ?? l.store, online: { ...l.online, ...v.online } })),
      }));
    },
    mutate: (fn) => { setItems(fn); room.changed(); },
    userName: 'เว็บ:' + (profile?.nickname || profile?.full_name || user?.email?.split('@')[0] || ''),
    edit: (i) => setEditing(i),
  };

  const sheetSync = useSheetSync(false && !demo && !loading && access.stock !== 'none', items, branchList, setItems, user?.id ?? null);

  if (access.stock === 'none') return <NoAccess moduleName="สต็อก" />;

  return (
    <MotionConfig reducedMotion="user">
      <StockCtx.Provider value={api}>
      <SheetSyncCtx.Provider value={sheetSync}>
      <NotesProvider on={!demo && !loading}>
        <div className="space-y-2">
          {/* Tabs: pinned under the page header (57px) so switching never needs scrolling back up · 60px tall with its padding */}
          <div className="sticky top-[calc(env(safe-area-inset-top)+57px)] z-40 -mx-1.5 flex items-center gap-2 bg-[var(--bg)] px-1.5 py-1 lg:-mx-2 lg:px-2">
          <nav role="tablist" aria-label="เมนูสต็อก" className="grid min-w-0 flex-1 grid-cols-5 gap-1 sm:max-w-3xl rounded-2xl bg-[var(--surface)] p-1 ring-1 ring-inset ring-[var(--line)]">
            {TABS.map((t) => {
              const on = t.key === tab;
              return (
                <button key={t.key} role="tab" aria-selected={on} onClick={() => go(t.key)}
                  className={`relative flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl text-sm font-medium transition-colors ${on ? 'text-[var(--brand-600)]' : 'text-[var(--ink-3)] hover:text-[var(--ink)]'}`}>
                  {on && <motion.span layoutId="stock-tab" className="absolute inset-0 rounded-xl bg-[var(--brand-50)]" transition={{ type: 'spring', stiffness: 480, damping: 38 }} />}
                  <t.icon size={17} className="relative hidden shrink-0 sm:block" /><span className="relative truncate px-0.5"><span className="sm:hidden">{t.short}</span><span className="hidden sm:inline">{t.label}</span></span>
                </button>
              );
            })}
          </nav>
          <span className="ml-auto" />
          <span className="hidden md:block"><PresenceChips people={room.people} meId={user?.id} /></span>
          <button onClick={() => { setLoading(true); reload(); }} aria-label="โหลดใหม่" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[var(--ink-3)] hover:bg-[var(--surface)] hover:text-[var(--ink)]">
            <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
          </button>
          </div>

          {demo && (
            <p className="flex items-center gap-2 rounded-xl bg-violet-500/10 px-3 py-2 text-sm text-violet-800 dark:text-violet-200">
              <FlaskConical size={16} className="shrink-0" />
              <span><b className="font-semibold">ข้อมูลตัวอย่าง</b> · ลองกดได้ ไม่บันทึกจริง จะเป็นข้อมูลจริงเมื่อนำเข้าสินค้า (ตั้งค่าระบบ → ชุดสินค้าใหม่)</span>
            </p>
          )}
          {error && <p className="rounded-2xl bg-red-500/10 p-3 text-sm text-[var(--danger)]">โหลดไม่สำเร็จ: {error}</p>}

          {loading && !items.length ? (
            <div className="space-y-2">{Array.from({ length: 6 }, (_, n) => <div key={n} className="sal-skel h-16 rounded-2xl" />)}</div>
          ) : (
            <AnimatePresence mode="wait">
              <motion.div key={tab} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.28, ease }}>
                {tab === 'scan' && <Scan />}
                {tab === 'sheet' && <StockSheet />}
                {tab === 'buddy' && <BuddySheet />}
                {tab === 'summary' && <DailySummary />}
                {tab === 'plan' && <Plan />}
              </motion.div>
            </AnimatePresence>
          )}
        </div>

        {editing !== undefined && <ProductForm item={editing} onClose={() => setEditing(undefined)} />}
      </NotesProvider>
      </SheetSyncCtx.Provider>
      </StockCtx.Provider>
    </MotionConfig>
  );
}
