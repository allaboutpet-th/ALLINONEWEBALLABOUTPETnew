/** Layout of the workbook "2.รายงานยอดขาย_ปี_2569": six branches, then the online shops of two companies. */
export interface Branch { id: string; name: string; bills: boolean }
export interface Shop { key: string; name: string }
export interface Platform { id: string; name: string; shops: Shop[]; /** extra read-only column shown after the shops */ extra?: { name: string; from: string } }
export interface OnlineCo { id: string; name: string; platforms: Platform[] }

export const BRANCHES: Branch[] = [
  { id: 'b1', name: 'จุฬา', bills: true },
  { id: 'b2', name: 'เอกมัย', bills: true },
  { id: 'b3', name: 'แฟชั่น', bills: true },
  { id: 'b4', name: 'กม.9', bills: true },
  { id: 'b5', name: 'พระราม3', bills: false },
  { id: 'b6', name: 'แฟชั่น2', bills: false },
];

export const ONLINE: OnlineCo[] = [
  { id: 'a', name: 'ONLINE ALL ABOUT PET', platforms: [
    { id: 'sh', name: 'SHOPEE', shops: [{ key: 'a.sh.sp', name: 'SP' }, { key: 'a.sh.sm', name: 'SM' }, { key: 'a.sh.best', name: 'Best' }, { key: 'a.sh.pantang', name: 'Pantang' }] },
    { id: 'ln', name: 'Line', shops: [{ key: 'a.ln.oa', name: 'Line OA' }], extra: { name: 'Line OA CU', from: 'b1.o' } },
    { id: 'lz', name: 'LAZADA', shops: [{ key: 'a.lz.sm048', name: 'Sm048' }, { key: 'a.lz.smallpaws', name: 'Small Paws' }, { key: 'a.lz.pantang', name: 'Pantang' }] },
    { id: 'tt', name: 'TIKTOK', shops: [{ key: 'a.tt.allabout', name: 'Allaboutpet' }, { key: 'a.tt.pantang', name: 'Pantang' }] },
  ] },
  { id: 'b', name: 'ONLINE BUDDY', platforms: [
    { id: 'sh', name: 'SHOPEE', shops: [{ key: 'b.sh.236', name: '236' }, { key: 'b.sh.mong', name: 'Mong' }, { key: 'b.sh.doggi', name: 'Doggi' }, { key: 'b.sh.good', name: 'Good' }, { key: 'b.sh.longdoo', name: 'Long Doo' }, { key: 'b.sh.zoo', name: 'Zoo World' }] },
    { id: 'lz', name: 'LAZADA', shops: [{ key: 'b.lz.little', name: 'Little' }] },
    { id: 'tt', name: 'TIKTOK', shops: [{ key: 'b.tt.nami', name: 'Nami Pet' }] },
  ] },
];

export type Vals = Record<string, number>;
const n = (v: Vals | undefined, k: string) => v?.[k] ?? 0;
/** same formulas as the Excel file */
export const branchTotal = (v: Vals | undefined, b: string) => n(v, `${b}.s`) + n(v, `${b}.l`) + n(v, `${b}.o`);
export const ach = (total: number, target: number) => (target ? (total / target) * 100 : 0);
export const shopKeys = () => ONLINE.flatMap((c) => c.platforms.flatMap((p) => p.shops.map((s) => s.key)));
export const coTotal = (v: Vals | undefined, c: OnlineCo) => c.platforms.reduce((t, p) => t + p.shops.reduce((a, s) => a + n(v, s.key), 0), 0);
export const platformTotal = (v: Vals | undefined, p: Platform) => p.shops.reduce((a, s) => a + n(v, s.key), 0);
