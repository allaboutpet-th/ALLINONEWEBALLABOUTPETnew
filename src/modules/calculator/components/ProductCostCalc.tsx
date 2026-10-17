import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Card, CardBody, Button } from '@/components/ui';
import { ResultRow } from '../Calculator';

interface CostItem {
  label: string;
  qty: number;
  unitCost: number;
}

export function ProductCostCalc() {
  const [items, setItems] = useState<CostItem[]>([
    { label: 'วัตถุดิบ A', qty: 10, unitCost: 50 },
    { label: 'วัตถุดิบ B', qty: 5, unitCost: 30 },
  ]);
  const [sellPrice, setSellPrice] = useState('800');

  const addItem = () => setItems([...items, { label: '', qty: 1, unitCost: 0 }]);
  const removeItem = (idx: number) => setItems(items.filter((_, i) => i !== idx));
  const updateItem = (idx: number, field: keyof CostItem, value: string | number) => {
    setItems(items.map((it, i) => (i === idx ? { ...it, [field]: value } : it)));
  };

  const lineTotals = items.map((it) => it.qty * it.unitCost);
  const totalCost = lineTotals.reduce((s, v) => s + v, 0);
  const totalQty = items.reduce((s, it) => s + it.qty, 0);
  const avgCost = totalQty > 0 ? totalCost / totalQty : 0;

  const sellNum = parseFloat(sellPrice) || 0;
  const profit = sellNum - totalCost;
  const margin = sellNum > 0 ? (profit / sellNum) * 100 : 0;
  const markup = totalCost > 0 ? (profit / totalCost) * 100 : 0;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardBody>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg text-primary-900">รายการต้นทุน</h3>
              <Button size="sm" variant="secondary" onClick={addItem} leftIcon={<Plus className="h-3.5 w-3.5" />}>เพิ่ม</Button>
            </div>
            <div className="space-y-2">
              {items.map((it, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    placeholder="ชื่อ"
                    value={it.label}
                    onChange={(e) => updateItem(idx, 'label', e.target.value)}
                    className="input-field col-span-5 text-sm"
                  />
                  <input
                    type="number"
                    placeholder="จำนวน"
                    value={it.qty}
                    onChange={(e) => updateItem(idx, 'qty', parseInt(e.target.value) || 0)}
                    className="input-field col-span-2 text-sm text-right"
                  />
                  <input
                    type="number"
                    placeholder="ราคา/ชิ้น"
                    value={it.unitCost}
                    onChange={(e) => updateItem(idx, 'unitCost', parseFloat(e.target.value) || 0)}
                    className="input-field col-span-3 text-sm text-right"
                  />
                  <span className="col-span-1 text-right text-sm font-medium text-surface-600">{(it.qty * it.unitCost).toFixed(0)}</span>
                  <button onClick={() => removeItem(idx)} className="col-span-1 text-surface-400 hover:text-error-500">
                    <Trash2 className="h-4 w-4 mx-auto" />
                  </button>
                </div>
              ))}
            </div>
            <div className="mt-4">
              <label className="label-mono">ราคาขาย</label>
              <div className="relative mt-1">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-surface-400">฿</span>
                <input type="number" value={sellPrice} onChange={(e) => setSellPrice(e.target.value)} className="input-field pl-8" />
              </div>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 mb-4">สรุปต้นทุนและกำไร</h3>
            <div className="space-y-2">
              <ResultRow label="ต้นทุนรวม" value={`฿${totalCost.toFixed(2)}`} />
              <ResultRow label="จำนวนรวม" value={`${totalQty} ชิ้น`} />
              <ResultRow label="ต้นทุนเฉลี่ย/ชิ้น" value={`฿${avgCost.toFixed(2)}`} />
              <ResultRow label="กำไร" value={`฿${profit.toFixed(2)}`} highlight />
              <ResultRow label="กำไรขั้นต้น %" value={`${margin.toFixed(1)}%`} />
              <ResultRow label="ส่วนเพิ่ม %" value={`${markup.toFixed(1)}%`} />
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
