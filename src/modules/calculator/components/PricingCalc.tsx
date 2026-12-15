import { useState } from 'react';
import { Card, CardBody } from '@/components/ui';
import { CalcField, ResultRow } from '../Calculator';

export function PricingCalc() {
  const [cost, setCost] = useState('100');
  const [mode, setMode] = useState<'markup' | 'baht' | 'margin'>('margin');
  const [values, setValues] = useState({ markup: '', baht: '', margin: '25' });

  const costNum = Number(cost);
  const amount = Number(values[mode]);
  const profit = mode === 'margin'
    ? costNum * amount / (100 - amount)
    : mode === 'markup' ? costNum * amount / 100 : amount;
  const sellPrice = costNum + profit;
  const valid = costNum > 0 && values[mode] !== '' && amount >= 0
    && (mode !== 'margin' || amount < 100) && Number.isFinite(sellPrice * 100);
  const effectiveMargin = sellPrice > 0 ? (profit / sellPrice) * 100 : 0;
  const effectiveMarkup = costNum > 0 ? (profit / costNum) * 100 : 0;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card>
        <CardBody>
          <h3 className="font-display text-lg text-primary-900 mb-4">ตั้งราคาขาย</h3>
          <div className="space-y-4">
            <CalcField label="ต้นทุน" value={cost} onChange={setCost} prefix="฿" />
            <div className="flex flex-wrap gap-2" role="group" aria-label="วิธีตั้งราคา">
              {([['markup', 'บวกเปอร์เซ็นต์'], ['baht', 'บวกเป็นบาท'], ['margin', 'Margin']] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={mode === key}
                  onClick={() => setMode(key)}
                  className={`rounded-card px-3 py-2 text-sm ${mode === key ? 'bg-primary-900 text-primary-50' : 'bg-surface-soft text-surface-600'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <CalcField
              label={mode === 'margin' ? 'Margin จากราคาขาย' : mode === 'markup' ? 'เปอร์เซ็นต์ที่บวกจากต้นทุน' : 'จำนวนเงินที่บวกต่อชิ้น'}
              value={values[mode]}
              onChange={(value) => setValues({ ...values, [mode]: value })}
              suffix={mode === 'baht' ? 'บาท' : '%'}
            />
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardBody>
          <h3 className="font-display text-lg text-primary-900 mb-4">ผลลัพธ์</h3>
          {!valid ? (
            <p role="status" className="text-sm text-surface-600">
              {costNum <= 0 ? 'กรอกต้นทุนมากกว่า 0 บาท' : mode === 'margin'
                ? 'กรอก Margin ตั้งแต่ 0% แต่น้อยกว่า 100%'
                : 'กรอกค่าที่ต้องการบวกตั้งแต่ 0 ขึ้นไป'}
            </p>
          ) : (
            <div className="space-y-2" aria-live="polite">
              <ResultRow label="ราคาขาย" value={`฿${sellPrice.toFixed(2)}`} highlight />
              <ResultRow label="กำไรที่บวกต่อชิ้น (บาท)" value={`฿${profit.toFixed(2)}`} />
              <ResultRow label="Margin จริง" value={`${effectiveMargin.toFixed(2)}%`} />
              <ResultRow label="Markup จริง" value={`${effectiveMarkup.toFixed(2)}%`} />
              <ResultRow label="กำไร x 100 ชิ้น" value={`฿${(profit * 100).toFixed(2)}`} />
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
