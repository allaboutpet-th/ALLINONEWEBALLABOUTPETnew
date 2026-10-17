import { useState } from 'react';
import { Calculator, DollarSign, Percent, ShoppingCart, TrendingUp, Boxes } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { NoAccess } from '@/components/NoAccess';
import { Card, CardBody } from '@/components/ui';
import { PricingCalc } from './components/PricingCalc';
import { PromoCalc } from './components/PromoCalc';
import { MarketplaceCalc } from './components/MarketplaceCalc';
import { BusinessCalc } from './components/BusinessCalc';
import { ProductCostCalc } from './components/ProductCostCalc';

type TabKey = 'pricing' | 'promo' | 'marketplace' | 'business' | 'product_cost';

const TABS: { key: TabKey; label: string; icon: typeof Calculator }[] = [
  { key: 'pricing', label: 'ตั้งราคา', icon: DollarSign },
  { key: 'promo', label: 'ส่วนลด/โปร', icon: Percent },
  { key: 'marketplace', label: 'ตลาดออนไลน์', icon: ShoppingCart },
  { key: 'business', label: 'วิเคราะห์ธุรกิจ', icon: TrendingUp },
  { key: 'product_cost', label: 'ต้นทุนสินค้า', icon: Boxes },
];

export function CalculatorModule() {
  const { access } = useAuth();
  const [activeTab, setActiveTab] = useState<TabKey>('pricing');

  if (access.calculator === 'none') return <NoAccess moduleName="เครื่องคิดเลข" />;

  return (
    <div className="space-y-6">
      <div>
        <p className="label-mono">เครื่องคิดเลข</p>
        <h2 className="section-heading">
          <span className="font-display">เครื่องคิดเลข</span>
        </h2>
      </div>

      <div className="flex items-center gap-1 overflow-x-auto border-b border-surface-100 pb-px">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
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

      {activeTab === 'pricing' && <PricingCalc />}
      {activeTab === 'promo' && <PromoCalc />}
      {activeTab === 'marketplace' && <MarketplaceCalc />}
      {activeTab === 'business' && <BusinessCalc />}
      {activeTab === 'product_cost' && <ProductCostCalc />}
    </div>
  );
}

export function CalcField({ label, value, onChange, type = 'number', suffix, prefix }: {
  label: string;
  value: string | number;
  onChange: (v: string) => void;
  type?: 'number' | 'text';
  suffix?: string;
  prefix?: string;
}) {
  return (
    <div>
      <label className="label-mono">{label}</label>
      <div className="relative mt-1">
        {prefix && <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-surface-400">{prefix}</span>}
        <input
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`input-field ${prefix ? 'pl-8' : ''} ${suffix ? 'pr-10' : ''}`}
        />
        {suffix && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-surface-400">{suffix}</span>}
      </div>
    </div>
  );
}

export function ResultRow({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className={`flex items-center justify-between rounded-card p-3 ${highlight ? 'bg-primary-900 text-primary-50' : 'bg-surface-soft'}`}>
      <span className={`text-sm ${highlight ? 'text-primary-50' : 'text-surface-600'}`}>{label}</span>
      <span className={`font-display text-lg ${highlight ? 'text-primary-50' : 'text-primary-900'}`}>{value}</span>
    </div>
  );
}
