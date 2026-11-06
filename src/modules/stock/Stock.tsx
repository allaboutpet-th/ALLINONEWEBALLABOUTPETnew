import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { ArrowDownToLine, ArrowUpFromLine, FlaskConical, LayoutDashboard, Package, RefreshCw } from 'lucide-react';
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

type Tab = 'overview' | 'products' | 'receive' | 'withdraw';
const TABS: { key: Tab; label: string; icon: typeof Package }[] = [
  { key: 'overview', label: 'ภาพรวม', icon: LayoutDashboard },
  { key: 'products', label: 'สินค้า', icon: Package },
  { key: 'receive', label: 'รับเข้า', icon: ArrowDownToLine },
  { key: 'withdraw', label: 'เบิกออก', icon: ArrowUpFromLine },
];

export function Stock() {
  const { access, branches, user } = useAuth();
  const [tab, setTab] = useState<Tab>(() => {
    const h = window.location.hash.replace('#stk-', '') as Tab;
    return TABS.some((t) => t.key === h) ? h : 'overview';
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

  const go = (t: Tab) => { setTab(t); setHash(`stk-${t}`); window.scrollTo({ top: 0, behavior: 'smooth' }); };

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
    open: (i) => setOpenId(i.id),
    edit: (i) => setEditing(i),
  };

  if (access.stock === 'none') return <NoAccess moduleName="สต็อก" />;
  const opened = items.find((i) => i.id === openId) ?? null;

  return (
    <MotionConfig reducedMotion="user">
      <StockCtx.Provider value={api}>
        <div className="space-y-4">
          <header className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[.12em] text-[var(--brand)]">Inventory</p>
              <h1 className="text-[28px] font-black leading-tight text-[var(--ink)]">สต็อกสินค้า</h1>
            </div>
            <button onClick={() => { setLoading(true); reload(); }} aria-label="โหลดใหม่" className="grid h-11 w-11 place-items-center rounded-full text-[var(--ink-2)] hover:bg-[var(--surface)]">
              <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
            </button>
          </header>

          {/* Tabs */}
          <nav role="tablist" aria-label="เมนูสต็อก" className="m-card grid grid-cols-4 gap-1 p-1.5">
            {TABS.map((t) => {
              const on = t.key === tab;
              return (
                <button key={t.key} role="tab" aria-selected={on} onClick={() => go(t.key)}
                  className={`relative flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-2xl text-[13px] font-bold transition-colors sm:flex-row sm:gap-2 sm:text-sm ${on ? 'text-white' : 'text-[var(--ink-3)] hover:text-[var(--ink)]'}`}>
                  {on && <motion.span layoutId="stock-tab" className="absolute inset-0 rounded-2xl shadow-[0_10px_24px_-10px_rgb(var(--brand-rgb)/.7)]" style={{ background: 'var(--brand-grad)' }} transition={{ type: 'spring', stiffness: 480, damping: 36 }} />}
                  <t.icon size={18} className="relative" /><span className="relative">{t.label}</span>
                </button>
              );
            })}
          </nav>

          {demo && (
            <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="flex items-start gap-3 rounded-2xl bg-violet-500/10 p-3 text-sm text-violet-800 dark:text-violet-200">
              <FlaskConical size={18} className="mt-0.5 shrink-0" />
              <p><b>ข้อมูลตัวอย่าง</b> ยังไม่มีสินค้าจริงในระบบ ลองกดรับเข้า เบิกออก แก้ไขด่วนได้เลย ไม่บันทึกจริง หายเมื่อรีเฟรช เมื่อเชื่อมชีตรายการสินค้าแล้วจะเป็นข้อมูลจริงอัตโนมัติ</p>
            </motion.div>
          )}
          {error && <p className="rounded-2xl bg-red-500/10 p-3 text-sm text-[var(--danger)]">โหลดไม่สำเร็จ: {error}</p>}

          {loading && !items.length ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{Array.from({ length: 8 }, (_, n) => <div key={n} className="sal-skel h-40 rounded-3xl" />)}</div>
          ) : (
            <AnimatePresence mode="wait">
              <motion.div key={tab} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.28, ease }}>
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
