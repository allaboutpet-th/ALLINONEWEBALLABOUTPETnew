import { useState } from 'react';
import { Card, CardBody } from '@/components/ui';
import { CalcField, ResultRow } from '../Calculator';

export function PromoCalc() {
  const [mode, setMode] = useState<'discount' | 'bundle' | 'flash' | 'vat' | 'installment'>('discount');

  // Discount
  const [origPrice, setOrigPrice] = useState('500');
  const [discountPct, setDiscountPct] = useState('10');
  const [discountFixed, setDiscountFixed] = useState('');

  // Bundle
  const [bundleItems, setBundleItems] = useState('300,200,150');
  const [bundlePrice, setBundlePrice] = useState('550');

  // Flash sale
  const [flashPrice, setFlashPrice] = useState('400');
  const [flashQty, setFlashQty] = useState('50');
  const [flashCost, setFlashCost] = useState('100');

  // VAT
  const [vatBase, setVatBase] = useState('1000');

  // Installment 0%
  const [installPrice, setInstallPrice] = useState('30000');
  const [installMonths, setInstallMonths] = useState('10');

  const origNum = parseFloat(origPrice) || 0;
  const discPctNum = parseFloat(discountPct) || 0;
  const discFixedNum = parseFloat(discountFixed) || 0;
  const totalDiscount = (origNum * discPctNum / 100) + discFixedNum;
  const finalPrice = Math.max(0, origNum - totalDiscount);
  const savedPct = origNum > 0 ? (totalDiscount / origNum) * 100 : 0;

  const items = bundleItems.split(',').map((s) => parseFloat(s.trim()) || 0);
  const itemsTotal = items.reduce((s, v) => s + v, 0);
  const bundleNum = parseFloat(bundlePrice) || 0;
  const bundleSaved = itemsTotal - bundleNum;
  const bundleSavedPct = itemsTotal > 0 ? (bundleSaved / itemsTotal) * 100 : 0;

  const flashNum = parseFloat(flashPrice) || 0;
  const flashQtyNum = parseFloat(flashQty) || 0;
  const flashCostNum = parseFloat(flashCost) || 0;
  const flashRevenue = flashNum * flashQtyNum;
  const flashProfit = flashRevenue - flashCostNum * flashQtyNum;
  const flashMargin = flashRevenue > 0 ? (flashProfit / flashRevenue) * 100 : 0;

  const vatNum = parseFloat(vatBase) || 0;
  const vatAmount = vatNum * 0.07;
  const vatTotal = vatNum + vatAmount;

  const installNum = parseFloat(installPrice) || 0;
  const installMonthsNum = parseFloat(installMonths) || 1;
  const perMonth = installNum / installMonthsNum;

  const MODES = [
    { key: 'discount' as const, label: 'ส่วนลด' },
    { key: 'bundle' as const, label: 'แพ็ครวม' },
    { key: 'flash' as const, label: 'ลดราคาด่วน' },
    { key: 'vat' as const, label: 'ภาษี VAT 7%' },
    { key: 'installment' as const, label: 'ผ่อน 0%' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {MODES.map((m) => (
          <button
            key={m.key}
            onClick={() => setMode(m.key)}
            className={`rounded-pill px-4 py-2 text-sm font-medium transition ${
              mode === m.key ? 'bg-primary-900 text-primary-50' : 'bg-surface-100 text-surface-600 hover:bg-surface-200'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardBody>
            {mode === 'discount' && (
              <>
                <h3 className="font-display text-lg text-primary-900 mb-4">ส่วนลด</h3>
                <div className="space-y-4">
                  <CalcField label="ราคาเดิม" value={origPrice} onChange={setOrigPrice} prefix="฿" />
                  <div className="grid grid-cols-2 gap-4">
                    <CalcField label="ส่วนลด %" value={discountPct} onChange={setDiscountPct} suffix="%" />
                    <CalcField label="ส่วนลดทื่อ" value={discountFixed} onChange={setDiscountFixed} prefix="฿" />
                  </div>
                </div>
              </>
            )}
            {mode === 'bundle' && (
              <>
                <h3 className="font-display text-lg text-primary-900 mb-4">แพ็ครวม</h3>
                <div className="space-y-4">
                  <CalcField label="ราคาแต่ละชิ้น (คั่นด้วยจุลภาค)" value={bundleItems} onChange={setBundleItems} type="text" />
                  <CalcField label="ราคาแพ็ครวม" value={bundlePrice} onChange={setBundlePrice} prefix="฿" />
                </div>
              </>
            )}
            {mode === 'flash' && (
              <>
                <h3 className="font-display text-lg text-primary-900 mb-4">ลดราคาด่วน</h3>
                <div className="space-y-4">
                  <CalcField label="ราคาขาย" value={flashPrice} onChange={setFlashPrice} prefix="฿" />
                  <div className="grid grid-cols-2 gap-4">
                    <CalcField label="จำนวน" value={flashQty} onChange={setFlashQty} suffix="ชิ้น" />
                    <CalcField label="ต้นทุน/ชิ้น" value={flashCost} onChange={setFlashCost} prefix="฿" />
                  </div>
                </div>
              </>
            )}
            {mode === 'vat' && (
              <>
                <h3 className="font-display text-lg text-primary-900 mb-4">ภาษี VAT 7%</h3>
                <CalcField label="ยอดก่อน VAT" value={vatBase} onChange={setVatBase} prefix="฿" />
              </>
            )}
            {mode === 'installment' && (
              <>
                <h3 className="font-display text-lg text-primary-900 mb-4">ผ่อน 0%</h3>
                <div className="space-y-4">
                  <CalcField label="ราคาสินค้า" value={installPrice} onChange={setInstallPrice} prefix="฿" />
                  <CalcField label="จำนวนงวด" value={installMonths} onChange={setInstallMonths} suffix="เดือน" />
                </div>
              </>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 mb-4">ผลลัพธ์</h3>
            <div className="space-y-2">
              {mode === 'discount' && (
                <>
                  <ResultRow label="ส่วนลดรวม" value={`฿${totalDiscount.toFixed(2)}`} />
                  <ResultRow label="ราคาหลังลด" value={`฿${finalPrice.toFixed(2)}`} highlight />
                  <ResultRow label="ประหยัด" value={`${savedPct.toFixed(1)}%`} />
                </>
              )}
              {mode === 'bundle' && (
                <>
                  <ResultRow label="ราคารวมแยกซื้อ" value={`฿${itemsTotal.toFixed(2)}`} />
                  <ResultRow label="ราคาแพ็ครวม" value={`฿${bundleNum.toFixed(2)}`} highlight />
                  <ResultRow label="ประหยัด" value={`฿${bundleSaved.toFixed(2)} (${bundleSavedPct.toFixed(1)}%)`} />
                </>
              )}
              {mode === 'flash' && (
                <>
                  <ResultRow label="ยอดขายรวม" value={`฿${flashRevenue.toFixed(2)}`} />
                  <ResultRow label="กำไรรวม" value={`฿${flashProfit.toFixed(2)}`} highlight />
                  <ResultRow label="อัตรากำไร" value={`${flashMargin.toFixed(1)}%`} />
                </>
              )}
              {mode === 'vat' && (
                <>
                  <ResultRow label="ภาษี VAT 7%" value={`฿${vatAmount.toFixed(2)}`} />
                  <ResultRow label="ยอดรวม" value={`฿${vatTotal.toFixed(2)}`} highlight />
                </>
              )}
              {mode === 'installment' && (
                <>
                  <ResultRow label="ราคาเต็ม" value={`฿${installNum.toFixed(2)}`} />
                  <ResultRow label="ต่อเดือน" value={`฿${perMonth.toFixed(2)}`} highlight />
                  <ResultRow label="ดอกเบี้ย" value="฿0.00 (0%)" />
                </>
              )}
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
