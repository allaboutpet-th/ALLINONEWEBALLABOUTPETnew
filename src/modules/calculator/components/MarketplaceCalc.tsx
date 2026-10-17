import { useState, useEffect } from 'react';
import { Card, CardBody, Badge } from '@/components/ui';
import { CalcField, ResultRow } from '../Calculator';
import { supabase } from '@/lib/supabase';
import type { PlatformSetting } from '@/lib/types';

export function MarketplaceCalc() {
  const [platform, setPlatform] = useState('shopee');
  const [sellPrice, setSellPrice] = useState('500');
  const [cost, setCost] = useState('300');
  const [customFee, setCustomFee] = useState('');
  const [settings, setSettings] = useState<PlatformSetting[]>([]);

  useEffect(() => {
    supabase.from('platform_settings').select('*').then(({ data }) => {
      if (data) setSettings(data as PlatformSetting[]);
    });
  }, []);

  const sellNum = parseFloat(sellPrice) || 0;
  const costNum = parseFloat(cost) || 0;
  const setting = settings.find((s) => s.platform === platform);
  const feePct = customFee ? (parseFloat(customFee) || 0) : (setting?.fee_percent ?? 0);
  const marginPct = setting?.margin_percent ?? 0;

  const feeAmount = sellNum * feePct / 100;
  const netRevenue = sellNum - feeAmount;
  const profit = netRevenue - costNum;
  const profitMargin = netRevenue > 0 ? (profit / netRevenue) * 100 : 0;
  const isLowCost = setting ? costNum < setting.low_cost_threshold : false;
  const effectiveMargin = isLowCost ? (setting?.low_cost_margin_percent ?? marginPct) : marginPct;
  const minPrice = costNum > 0 ? costNum / (1 - effectiveMargin / 100) : 0;
  const meetsMargin = profitMargin >= effectiveMargin;

  const PLATFORMS = [
    { key: 'shopee', label: 'Shopee', color: 'bg-orange-500' },
    { key: 'lazada', label: 'Lazada', color: 'bg-blue-500' },
    { key: 'tiktok', label: 'TikTok Shop', color: 'bg-surface-700' },
    { key: 'line', label: 'LINE', color: 'bg-green-500' },
    { key: 'storefront', label: 'หน้าร้าน', color: 'bg-surface-500' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {PLATFORMS.map((p) => (
          <button
            key={p.key}
            onClick={() => { setPlatform(p.key); setCustomFee(''); }}
            className={`flex items-center gap-2 rounded-pill px-4 py-2 text-sm font-medium transition ${
              platform === p.key ? 'bg-primary-900 text-primary-50' : 'bg-surface-100 text-surface-600 hover:bg-surface-200'
            }`}
          >
            <span className={`h-2 w-2 rounded-full ${p.color}`} />
            {p.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 mb-4">คำนวณค่าธรรมเนียม</h3>
            <div className="space-y-4">
              <CalcField label="ราคาขาย" value={sellPrice} onChange={setSellPrice} prefix="฿" />
              <CalcField label="ต้นทุน" value={cost} onChange={setCost} prefix="฿" />
              <CalcField label={`ค่าธรรมเนียม (ว่าง=ใช้ค่าเริ่มต้น ${feePct}%)`} value={customFee} onChange={setCustomFee} suffix="%" />
              {setting && (
                <div className="rounded-card bg-surface-soft p-3 text-xs text-surface-500">
                  <p>Margin ขั้นต่ำ: {effectiveMargin}%</p>
                  {setting.low_cost_threshold > 0 && (
                    <p>ต้นทุนต่ำ (≤฿{setting.low_cost_threshold}): margin {setting.low_cost_margin_percent}%, fee {setting.low_cost_fee_percent}%</p>
                  )}
                </div>
              )}
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 mb-4">ผลลัพธ์</h3>
            <div className="space-y-2">
              <ResultRow label={`ค่าธรรมเนียม (${feePct}%)`} value={`฿${feeAmount.toFixed(2)}`} />
              <ResultRow label="รายได้หลังหัก fee" value={`฿${netRevenue.toFixed(2)}`} />
              <ResultRow label="กำไร" value={`฿${profit.toFixed(2)}`} highlight />
              <ResultRow label="Margin จริง" value={`${profitMargin.toFixed(1)}%`} />
              <ResultRow label="ราคาขั้นต่ำตาม margin" value={`฿${minPrice.toFixed(2)}`} />
              <div className={`rounded-card p-3 text-center text-sm font-medium ${meetsMargin ? 'bg-success-50 text-success-700' : 'bg-error-50 text-error-700'}`}>
                {meetsMargin ? 'ผ่านเกณฑ์ margin' : `ต่ำกว่า margin ขั้นต่ำ (${effectiveMargin}%)`}
              </div>
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
