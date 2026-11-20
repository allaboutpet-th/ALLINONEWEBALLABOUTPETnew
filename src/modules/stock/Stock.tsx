import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { ArrowDownToLine, ArrowUpFromLine, FlaskConical, LayoutDashboard, Package, RefreshCw, ScanBarcode } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { NoAccess } from '@/components/NoAccess';
import { setHash } from '@/lib/hash';
import type { WithdrawType } from '@/lib/types';
import {
  applyReceive, applyWithdraw, loadStock, quickEditDb, receiveDb, saveProductDb, withdrawDb,
  type ProductInput, type ReceiveLine, type SItem, type WithdrawLine,
} from './data';
import { demoItems } from './demo';
import { StockCtx, ease, type StockApi } from './parts';
import { Overview } from './Overview';
import { Products, type Filter } from './Products';
import { ProductSheet } from './ProductSheet';
import { ProductForm } from './ProductForm';
import { Desk } from './Desk';
import { Scan } from './Scan';

type Tab = 'scan' | 'overview' | 'products' | 'receive' | 'withdraw';
const TABS: { key: Tab; label: string; icon: typeof Package }[] = [
  { key: 'scan', label: 'ยิงสินค้า', icon: ScanBarcode },
  { key: 'overview', label: 'ภาพรวม', icon: LayoutDashboard },
  { key: 'products', label: 'สินค้า', icon: Package },
  { key: 'receive', label: 'รับเข้า', icon: ArrowDownToLine },
  { key: 'withdraw', label: 'เบิกออก', icon: ArrowUpFromLine },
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
  const [items, setItems] = useState<SItem[]>([]);
  const [demo, setDemo] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [branch, setBranch] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<SItem | null | undefined>(undefined); // undefined = closed, null = new
  const [seed, setSeed] = useState<SItem | null>(null);

  const branchList = useMemo(() => {
    const live = branches.filter((b) => b.is_active).map((b) => ({ id: b.id, name: b.name }));
    return live.length ? live : [{ id: 'demo-a', name: 'สาขาตัวอย่าง A' }, { id: 'demo-b', name: 'สาขาตัวอย่าง B' }];
  }, [branches]);

  const reload = useCallback(async () => {
    setError('');
    try {
      const real = await loadStock();
      // No products yet (stock was cleared, waiting for the sheet): show sample data so the screens can be tried.
      if (real.length === 0) { setItems(demoItems(branchList.map((b) => b.id))); setDemo(true); }
      else { setItems(real); setDemo(false); }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'โหลดสต็อกไม่สำเร็จ');
    } finally { setLoading(false); }
  }, [branchList]);
  useEffect(() => { reload(); }, [reload]);

  const go = (t: Tab) => { setTab(t); setHash(`stk-${t}`); try { localStorage.setItem('aap:stock:tab', t); } catch { /* private mode */ } window.scrollTo({ top: 0, behavior: 'smooth' }); };

  const api: StockApi = {
    items, demo, loading, error, branch, setBranch, branchList,
    canEdit: access.stock === 'full',
    branchName: (id) => branchList.find((b) => b.id === id)?.name ?? '—',
    reload,
    receive: async (b: string, lines: ReceiveLine[]) => {
      if (demo) return setItems((it) => applyReceive(it, b, lines));
      await receiveDb(b, lines, user?.id ?? null); await reload();
    },
    withdraw: async (b: string, ch: WithdrawType, lines: WithdrawLine[]) => {
      if (demo) return setItems((it) => applyWithdraw(it, b, lines));
      await withdrawDb(b, ch, lines, user?.id ?? null); await reload();
    },
    saveProduct: async (id: string | null, p: ProductInput) => {
      if (id?.startsWith('demo-')) {
        return setItems((it) => it.map((i) => i.id !== id ? i : { ...i, name: p.name, brand: p.brand, category: p.category, sku: p.sku, barcode: p.barcode, image: p.image || null, unit: p.unit, min: p.min,
          lots: i.lots.map((l) => ({ ...l, cost: p.cost, store: p.store, online: p.online })) }));
      }
      // A real product saved while samples are shown is the first real one: reload swaps samples for real data.
      await saveProductDb(id, p); await reload();
    },
    quickEdit: async (ids, v) => {
      if (demo) {
        setItems((it) => it.map((i) => !ids.includes(i.id) ? i : {
          ...i, min: v.min ?? i.min, brand: v.brand ?? i.brand, category: v.category ?? i.category,
          lots: i.lots.map((l) => ({ ...l, store: v.store ?? l.store, online: { ...l.online, ...v.online } })),
        }));
        return;
      }
      await quickEditDb(ids, v); await reload();
    },
    mutate: (fn) => setItems(fn),
    userName: 'เว็บ:' + (profile?.nickname || profile?.full_name || user?.email?.split('@')[0] || ''),
    open: (i) => setOpenId(i.id),
    edit: (i) => setEditing(i),
  };

  if (access.stock === 'none') return <NoAccess moduleName="สต็อก" />;
  const opened = items.find((i) => i.id === openId) ?? null;

  return (
    <MotionConfig reducedMotion="user">
      <StockCtx.Provider value={api}>
        <div className="space-y-4">
          <header className="flex items-center justify-between gap-3">
            <h1 className="text-2xl font-bold text-[var(--ink)]">สต็อกสินค้า</h1>
            <button onClick={() => { setLoading(true); reload(); }} aria-label="โหลดใหม่" className="grid h-10 w-10 place-items-center rounded-xl text-[var(--ink-3)] hover:bg-[var(--surface)] hover:text-[var(--ink)]">
              <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
            </button>
          </header>

          {/* Tabs */}
          <nav role="tablist" aria-label="เมนูสต็อก" className="grid grid-cols-5 gap-1 rounded-2xl bg-[var(--surface)] p-1 ring-1 ring-inset ring-[var(--line)]">
            {TABS.map((t) => {
              const on = t.key === tab;
              return (
                <button key={t.key} role="tab" aria-selected={on} onClick={() => go(t.key)}
                  className={`relative flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl text-sm font-medium transition-colors ${on ? 'text-[var(--brand-600)]' : 'text-[var(--ink-3)] hover:text-[var(--ink)]'}`}>
                  {on && <motion.span layoutId="stock-tab" className="absolute inset-0 rounded-xl bg-[var(--brand-50)]" transition={{ type: 'spring', stiffness: 480, damping: 38 }} />}
                  <t.icon size={17} className="relative hidden sm:block" /><span className="relative">{t.label}</span>
                </button>
              );
            })}
          </nav>

          {demo && (
            <p className="flex items-center gap-2 rounded-xl bg-violet-500/10 px-3 py-2 text-sm text-violet-800 dark:text-violet-200">
              <FlaskConical size={16} className="shrink-0" />
              <span><b className="font-semibold">ข้อมูลตัวอย่าง</b> · ลองกดได้ ไม่บันทึกจริง จะเป็นข้อมูลจริงเมื่อเชื่อมชีตสินค้า</span>
            </p>
          )}
          {error && <p className="rounded-2xl bg-red-500/10 p-3 text-sm text-[var(--danger)]">โหลดไม่สำเร็จ: {error}</p>}

          {loading && !items.length ? (
            <div className="space-y-2">{Array.from({ length: 6 }, (_, n) => <div key={n} className="sal-skel h-16 rounded-2xl" />)}</div>
          ) : (
            <AnimatePresence mode="wait">
              <motion.div key={tab} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.28, ease }}>
                {tab === 'scan' && <Scan />}
                {tab === 'overview' && <Overview onFilter={(f) => { setFilter(f); go('products'); }} />}
                {tab === 'products' && <Products filter={filter} setFilter={setFilter} />}
                {(tab === 'receive' || tab === 'withdraw') && <Desk key={tab} mode={tab} seed={seed} onSeedUsed={() => setSeed(null)} />}
              </motion.div>
            </AnimatePresence>
          )}
        </div>

        {opened && <ProductSheet item={opened} onClose={() => setOpenId(null)} onMove={(m, i) => { setOpenId(null); setSeed(i); go(m); }} />}
        {editing !== undefined && <ProductForm item={editing} onClose={() => setEditing(undefined)} />}
      </StockCtx.Provider>
    </MotionConfig>
  );
}
