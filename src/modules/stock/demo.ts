import { bangkokToday } from '@/lib/timezone';
import type { SItem } from './data';

/** Sample stock shown while the real product list is empty (before the sheet is linked). Nothing here is saved. */
export function demoItems(branchIds: string[]): SItem[] {
  const [a, b = a] = branchIds.length ? branchIds : ['demo-a', 'demo-b'];
  const day = (n: number) => { const d = new Date(`${bangkokToday()}T00:00:00`); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const ago = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
  let k = 0;
  const lot = (branch: string, name: string, qty: number, cost: number, store: number, online: number, expiry: number | null, age: number) =>
    ({ id: `demo-lot-${++k}`, branch_id: branch, name, qty, cost, store, online: { shopee: online, tiktok: online - 5, lazada: online + 5, line: store }, expiry: expiry == null ? null : day(expiry), created_at: ago(age) });
  const item = (id: number, name: string, brand: string, category: string, min: number, unit: string, lots: SItem['lots']): SItem =>
    ({ id: `demo-${id}`, name, brand, category, sku: `88501${String(1000000 + id * 7919).slice(-7)}`, barcode: '', image: null, unit, min, lots });

  return [
    item(1, 'Royal Canin Kitten 2 kg', 'Royal Canin', 'อาหารแมว', 6, 'bag', [lot(a, '8/2569', 3, 690, 899, 869, 40, 90), lot(a, '10/2569', 14, 710, 929, 899, 300, 25), lot(b, '10/2569', 6, 710, 929, 899, 300, 25)]),
    item(2, 'Royal Canin Indoor 27 400 g', 'Royal Canin', 'อาหารแมว', 10, 'bag', [lot(a, '9/2569', 4, 165, 229, 219, 210, 60)]),
    item(3, 'Me-O Adult รสทูน่า 1.2 kg', 'Perfect Companion', 'อาหารแมว', 12, 'bag', [lot(a, '9/2569', 30, 118, 159, 149, 260, 50), lot(b, '9/2569', 9, 118, 159, 149, 260, 50)]),
    item(4, 'SmartHeart Gold แกะและข้าว 3 kg', 'Perfect Companion', 'อาหารสุนัข', 5, 'bag', [lot(a, '7/2569', 2, 455, 590, 575, 25, 120)]),
    item(5, 'Whiskas เพาช์ ปลาทู 80 g', 'Mars Petcare', 'อาหารเปียก', 48, 'piece', [lot(a, '10/2569', 120, 11.5, 17, 16, 180, 20), lot(b, '10/2569', 60, 11.5, 17, 16, 180, 20)]),
    item(6, 'Pedigree Adult เนื้อวัว 1.3 kg', 'Mars Petcare', 'อาหารสุนัข', 8, 'bag', [lot(a, '6/2569', 0, 128, 169, 159, 12, 150), lot(b, '9/2569', 7, 132, 175, 165, 200, 55)]),
    item(7, 'Jerhigh สติ๊ก ไก่ 70 g', 'Betagro', 'ขนมสุนัข', 20, 'piece', [lot(a, '10/2569', 64, 32, 45, 42, 70, 18)]),
    item(8, 'Kaniva Salmon & Tuna 1.3 kg', 'Thai Union', 'อาหารแมว', 6, 'bag', [lot(a, '9/2569', 11, 249, 329, 315, 230, 45), lot(b, '9/2569', 0, 249, 329, 315, 230, 45)]),
    item(9, 'Catsan ทรายแมว 10 L', 'Mars Petcare', 'ทรายแมว', 6, 'bag', [lot(a, '10/2569', 18, 175, 245, 235, null, 15)]),
    item(10, 'Pramy ขนมแมวเลีย ทูน่า 4 ซอง', 'Perfect Companion', 'ขนมแมว', 24, 'pack', [lot(a, '8/2569', 9, 29, 45, 39, 60, 70), lot(a, '10/2569', 40, 30, 45, 39, 330, 12)]),
    item(11, 'Bearing แชมพูสุนัข 300 ml', 'Bearing', 'ดูแลสัตว์', 4, 'piece', [lot(a, '5/2569', 7, 95, 149, 139, 400, 170)]),
    item(12, 'Royal Canin Mini Adult 2 kg', 'Royal Canin', 'อาหารสุนัข', 5, 'bag', [lot(a, '10/2569', 9, 640, 835, 815, 75, 22), lot(b, '10/2569', 4, 640, 835, 815, 75, 22)]),
    item(13, 'Nekko เพาช์ ทูน่าหน้ากุ้ง 70 g', 'Thai Union', 'อาหารเปียก', 36, 'piece', [lot(a, '9/2569', 26, 13, 20, 19, 55, 40)]),
    item(14, 'Sleeky ขนมขัดฟัน 175 g', 'Bearing', 'ขนมสุนัข', 10, 'pack', [lot(b, '8/2569', 15, 52, 79, 75, 150, 80)]),
  ];
}
