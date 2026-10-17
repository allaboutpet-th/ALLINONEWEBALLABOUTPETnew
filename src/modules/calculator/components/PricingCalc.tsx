import { useState } from 'react';
import { Card, CardBody } from '@/components/ui';
import { CalcField, ResultRow } from '../Calculator';

export function PricingCalc() {
  const [cost, setCost] = useState('100');
  const [marginPct, setMarginPct] = useState('25');
  const [markupPct, setMarkupPct] = useState('');

  const costNum = parseFloat(cost) || 0;
  const marginNum = parseFloat(marginPct) || 0;
  const markupNum = parseFloat(markupPct) || 0;

  // If margin is set, calculate selling price and markup
  const sellFromMargin = costNum > 0 && marginNum > 0 ? costNum / (1 - marginNum / 100) : 0;
  // If markup is set, calculate selling price and margin
  const sellFromMarkup = costNum > 0 && markupNum > 0 ? costNum * (1 + markupNum / 100) : 0;
  const sellPrice = sellFromMargin > 0 ? sellFromMargin : sellFromMarkup;
  const profit = sellPrice - costNum;
  const effectiveMargin = sellPrice > 0 ? (profit / sellPrice) * 100 : 0;
  const effectiveMarkup = costNum > 0 ? (profit / costNum) * 100 : 0;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card>
        <CardBody>
          <h3 className="font-display text-lg text-primary-900 mb-4">ตั้งราคาขาย</h3>
          <div className="space-y-4">
            <CalcField label="ต้นทุน" value={cost} onChange={setCost} prefix="฿" />
            <div className="grid grid-cols-2 gap-4">
              <CalcField label="Margin %" value={marginPct} onChange={setMarginPct} suffix="%" />
              <CalcField label="หรือ Markup %" value={markupPct} onChange={setMarkupPct} suffix="%" />
            </div>
            <p className="text-xs text-surface-400">กรอกอย่างใดอย่างหนึ่ง — Margin คิดจากราคาขาย, Markup คิดจากต้นทุน</p>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardBody>
          <h3 className="font-display text-lg text-primary-900 mb-4">ผลลัพธ์</h3>
          <div className="space-y-2">
            <ResultRow label="ราคาขาย" value={`฿${sellPrice.toFixed(2)}`} highlight />
            <ResultRow label="กำไรต่อชิ้น" value={`฿${profit.toFixed(2)}`} />
            <ResultRow label="Margin จริง" value={`${effectiveMargin.toFixed(2)}%`} />
            <ResultRow label="Markup จริง" value={`${effectiveMarkup.toFixed(2)}%`} />
            <ResultRow label="กำไร x 100 ชิ้น" value={`฿${(profit * 100).toFixed(2)}`} />
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
