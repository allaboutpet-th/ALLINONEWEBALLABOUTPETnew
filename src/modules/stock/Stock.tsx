import { useState, useEffect } from 'react';
import { Package, Boxes, ArrowLeftRight, ClipboardList, ArrowDownToLine, ArrowUpFromLine, GitCompare, X } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { NoAccess } from '@/components/NoAccess';
import { ProductList } from './components/ProductList';
import { LotManagement } from './components/LotManagement';
import { StockMovements } from './components/StockMovements';
import { ProductDetail } from './components/ProductDetail';
import { StockMoveModal } from './components/StockMoveModal';
import { BranchCompare } from './components/BranchCompare';
import { StockOverview } from './components/StockOverview';
import { setHash } from '@/lib/hash';

type TabKey = 'overview' | 'products' | 'receive' | 'withdraw' | 'lots' | 'movements' | 'compare';
type MoveMode = 'receive' | 'withdraw' | 'transfer';

const TABS: { key: TabKey; label: string; icon: typeof Package }[] = [
  { key: 'overview', label: 'ภาพรวม', icon: ClipboardList },
  { key: 'products', label: 'สินค้า', icon: Package },
  { key: 'receive', label: 'รับเข้า', icon: ArrowDownToLine },
  { key: 'withdraw', label: 'เบิกออก', icon: ArrowUpFromLine },
  { key: 'lots', label: 'ล็อต', icon: Boxes },
  { key: 'movements', label: 'การเคลื่อนไหวสต็อก', icon: ArrowLeftRight },
  { key: 'compare', label: 'เปรียบเทียบสาขา', icon: GitCompare },
];

export function Stock() {
  const { access } = useAuth();
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [moveMode, setMoveMode] = useState<MoveMode | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const hash = window.location.hash.replace('#stk-', '') as TabKey;
    if (hash && TABS.some((t) => t.key === hash)) {
      setActiveTab(hash);
      if (hash === 'receive' || hash === 'withdraw') setMoveMode(hash);
    }
  }, []);

  if (access.stock === 'none') return <NoAccess moduleName="สต็อก" />;

  const handleTabChange = (key: TabKey) => {
    setActiveTab(key);
    setSelectedProductId(null);
    setSelectedVariantId(null);
    setHash(`stk-${key}`);
    if (key === 'receive' || key === 'withdraw') setMoveMode(key);
    else setMoveMode(null);
  };

  const closeMoveMode = () => {
    setMoveMode(null);
    setActiveTab('products');
    setHash('stk-products');
  };

  const closeDetail = () => {
    setSelectedProductId(null);
    setSelectedVariantId(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="label-mono">สต็อก</p>
          <h2 className="section-heading">
            <span className="font-display">สต็อก</span>
          </h2>
        </div>
      </div>

      <div className="flex items-center gap-1 overflow-x-auto border-b border-surface-100 pb-px">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => handleTabChange(tab.key)}
              className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition ${
                isActive ? 'border-primary-900 text-primary-900' : 'border-transparent text-surface-500 hover:text-primary-700'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'overview' && <StockOverview />}
      {activeTab === 'products' && (
        <>
          <ProductList
            key={`p-${refreshKey}`}
            onSelectProduct={(id, variantId) => { setSelectedProductId(id); setSelectedVariantId(variantId ?? null); }}
          />
          {selectedProductId && (
            <div className="fixed inset-0 z-50 overflow-y-auto bg-black/30 backdrop-blur-sm">
              <div className="min-h-screen px-2 py-4 sm:px-4 sm:py-8">
                <div className="mx-auto max-w-6xl rounded-card bg-white shadow-xl">
                  <div className="sticky top-0 z-10 flex items-center justify-between border-b border-surface-100 bg-white px-6 py-3">
                    <button
                      onClick={closeDetail}
                      className="inline-flex items-center gap-1.5 text-sm text-surface-500 transition hover:text-primary-900"
                    >
                      <ClipboardList className="h-4 w-4" />
                      กลับไปยังรายการสินค้า
                    </button>
                    <button
                      onClick={closeDetail}
                      className="rounded-pill p-1.5 text-surface-400 transition hover:bg-surface-100 hover:text-primary-900"
                      title="ปิด"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>
                  <div className="p-4 sm:p-6">
                    <ProductDetail productId={selectedProductId} initialVariantId={selectedVariantId} />
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}
      {activeTab === 'lots' && <LotManagement key={`l-${refreshKey}`} />}
      {activeTab === 'movements' && <StockMovements key={`m-${refreshKey}`} />}
      {activeTab === 'compare' && <BranchCompare key={`c-${refreshKey}`} />}

      {moveMode && (
        <StockMoveModal
          mode={moveMode}
          inline
          onClose={closeMoveMode}
          onSaved={() => setRefreshKey((k) => k + 1)}
        />
      )}
    </div>
  );
}
