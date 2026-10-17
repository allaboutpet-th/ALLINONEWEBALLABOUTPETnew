import { useState } from 'react';
import { Card, CardBody } from '@/components/ui';
import { CalcField, ResultRow } from '../Calculator';

export function BusinessCalc() {
  const [mode, setMode] = useState<'roi' | 'roas' | 'cac' | 'breakeven' | 'profit'>('roi');

  // ROI
  const [invest, setInvest] = useState('50000');
  const [returnAmt, setReturnAmt] = useState('75000');

  // ROAS
  const [adSpend, setAdSpend] = useState('5000');
  const [adRevenue, setAdRevenue] = useState('20000');

  // CAC
  const [marketingCost, setMarketingCost] = useState('10000');
  const [newCustomers, setNewCustomers] = useState('50');

  // Break-even
  const [fixedCost, setFixedCost] = useState('30000');
  const [varCost, setVarCost] = useState('50');
  const [unitPrice, setUnitPrice] = useState('150');

  // Profit
  const [revenue, setRevenue] = useState('100000');
  const [cogs, setCogs] = useState('40000');
  const [opex, setOpex] = useState('20000');

  const investNum = parseFloat(invest) || 0;
  const returnNum = parseFloat(returnAmt) || 0;
  const roiProfit = returnNum - investNum;
  const roi = investNum > 0 ? (roiProfit / investNum) * 100 : 0;

  const adSpendNum = parseFloat(adSpend) || 0;
  const adRevNum = parseFloat(adRevenue) || 0;
  const roas = adSpendNum > 0 ? adRevNum / adSpendNum : 0;
  const roasPct = adSpendNum > 0 ? ((adRevNum - adSpendNum) / adSpendNum) * 100 : 0;

  const mktNum = parseFloat(marketingCost) || 0;
  const custNum = parseFloat(newCustomers) || 0;
  const cac = custNum > 0 ? mktNum / custNum : 0;

  const fixedNum = parseFloat(fixedCost) || 0;
  const varNum = parseFloat(varCost) || 0;
  const priceNum = parseFloat(unitPrice) || 0;
  const contribution = priceNum - varNum;
  const breakevenUnits = contribution > 0 ? fixedNum / contribution : 0;
  const breakevenRevenue = breakevenUnits * priceNum;

  const revNum = parseFloat(revenue) || 0;
  const cogsNum = parseFloat(cogs) || 0;
  const opexNum = parseFloat(opex) || 0;
  const grossProfit = revNum - cogsNum;
  const grossMargin = revNum > 0 ? (grossProfit / revNum) * 100 : 0;
  const netProfit = grossProfit - opexNum;
  const netMargin = revNum > 0 ? (netProfit / revNum) * 100 : 0;

  const MODES = [
    { key: 'roi' as const, label: 'ROI' },
    { key: 'roas' as const, label: 'ROAS' },
    { key: 'cac' as const, label: 'CAC' },
    { key: 'breakeven' as const, label: 'จุดคุ้มทุน' },
    { key: 'profit' as const, label: 'กำไร' },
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
            {mode === 'roi' && (
              <>
                <h3 className="font-display text-lg text-primary-900 mb-4">ROI (ผลตอบแทนการลงทุน)</h3>
                <div className="space-y-4">
                  <CalcField label="เงินลงทุน" value={invest} onChange={setInvest} prefix="฿" />
                  <CalcField label="ผลตอบแทน" value={returnAmt} onChange={setReturnAmt} prefix="฿" />
                </div>
              </>
            )}
            {mode === 'roas' && (
              <>
                <h3 className="font-display text-lg text-primary-900 mb-4">ROAS (ผลตอบแทนโฆษณา)</h3>
                <div className="space-y-4">
                  <CalcField label="ค่าโฆษณา" value={adSpend} onChange={setAdSpend} prefix="฿" />
                  <CalcField label="ยอดขายจากโฆษณา" value={adRevenue} onChange={setAdRevenue} prefix="฿" />
                </div>
              </>
            )}
            {mode === 'cac' && (
              <>
                <h3 className="font-display text-lg text-primary-900 mb-4">CAC (ต้นทุนต่อลูกค้าใหม่)</h3>
                <div className="space-y-4">
                  <CalcField label="ค่าการตลาดรวม" value={marketingCost} onChange={setMarketingCost} prefix="฿" />
                  <CalcField label="ลูกค้าใหม่" value={newCustomers} onChange={setNewCustomers} suffix="คน" />
                </div>
              </>
            )}
            {mode === 'breakeven' && (
              <>
                <h3 className="font-display text-lg text-primary-900 mb-4">จุดคุ้มทุน</h3>
                <div className="space-y-4">
                  <CalcField label="ต้นทุนคงที่" value={fixedCost} onChange={setFixedCost} prefix="฿" />
                  <div className="grid grid-cols-2 gap-4">
                    <CalcField label="ต้นทุนตัวแปร/ชิ้น" value={varCost} onChange={setVarCost} prefix="฿" />
                    <CalcField label="ราคาขาย/ชิ้น" value={unitPrice} onChange={setUnitPrice} prefix="฿" />
                  </div>
                </div>
              </>
            )}
            {mode === 'profit' && (
              <>
                <h3 className="font-display text-lg text-primary-900 mb-4">กำไรขั้นต้น/สุทธิ</h3>
                <div className="space-y-4">
                  <CalcField label="ยอดขาย" value={revenue} onChange={setRevenue} prefix="฿" />
                  <CalcField label="ต้นทุนสินค้า (COGS)" value={cogs} onChange={setCogs} prefix="฿" />
                  <CalcField label="ค่าใช้จ่ายดำเนินการ" value={opex} onChange={setOpex} prefix="฿" />
                </div>
              </>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 mb-4">ผลลัพธ์</h3>
            <div className="space-y-2">
              {mode === 'roi' && (
                <>
                  <ResultRow label="กำไรจากการลงทุน" value={`฿${roiProfit.toFixed(2)}`} />
                  <ResultRow label="ROI" value={`${roi.toFixed(1)}%`} highlight />
                </>
              )}
              {mode === 'roas' && (
                <>
                  <ResultRow label="ROAS" value={`${roas.toFixed(2)}x`} highlight />
                  <ResultRow label="กำไรสุทธิจากโฆษณา" value={`฿${(adRevNum - adSpendNum).toFixed(2)}`} />
                  <ResultRow label="ผลตอบแทน %" value={`${roasPct.toFixed(1)}%`} />
                </>
              )}
              {mode === 'cac' && (
                <>
                  <ResultRow label="CAC" value={`฿${cac.toFixed(2)}`} highlight />
                  <ResultRow label="ต่อลูกค้า" value={`${custNum} คน`} />
                </>
              )}
              {mode === 'breakeven' && (
                <>
                  <ResultRow label="ส่วนเพิ่ม/ชิ้น" value={`฿${contribution.toFixed(2)}`} />
                  <ResultRow label="จุดคุ้มทุน" value={`${Math.ceil(breakevenUnits)} ชิ้น`} highlight />
                  <ResultRow label="ยอดขายคุ้มทุน" value={`฿${breakevenRevenue.toFixed(2)}`} />
                </>
              )}
              {mode === 'profit' && (
                <>
                  <ResultRow label="กำไรขั้นต้น" value={`฿${grossProfit.toFixed(2)}`} />
                  <ResultRow label="กำไรขั้นต้น %" value={`${grossMargin.toFixed(1)}%`} />
                  <ResultRow label="กำไรสุทธิ" value={`฿${netProfit.toFixed(2)}`} highlight />
                  <ResultRow label="กำไรสุทธิ %" value={`${netMargin.toFixed(1)}%`} />
                </>
              )}
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
