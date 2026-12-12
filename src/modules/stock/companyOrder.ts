/** Company sheet tabs of the shop's own stock workbook (สต๊อก_สาขากม.9), in tab order: the bottom tabs follow this order. */
export const SHEET_ORDER = [
  // exact tab names first (the stock tool "จัดตามชีต" names companies after them), then older spellings
  "ของแถม", "จีพี เทรดดิ้ง", "ยาเห็บหมัด Advocate", "ยาเห็บหมัด FRONTLINE+Nexgard (บ.เบอริ่งเกอร์)", "ยาเห็บหมัด SIMPARICA+REVOLUTION(บ.Zoetis)", "ผงไข่ขาว", "Hill's แมว-สุนัข PD สูตรรักษา", "Hill's แมว-สุนัข SD", "DR.NOK VHN สุนัข", "DR.NOK VHN แมว", "Royal Canin แมว pets shop", "Royal Canin สุนัข pets shop", "Petfectra Care-Vet สุนัข-แมว", "NEKKOเม็ด Holistic & Grain-Free", "NEKKO เพาท์-กระป๋อง", "TORO เม็ด-เพาท์-ขนมแมวเลีย", "ขนมแมวเลีย TOROPLUS", "Herules ขนมสุนัข เพาท์", "SHG VET สุนัข-แมว smartheart", "Kanivaอาหารเม็ด-Kastyทรายแมวเต้าหู้-เปียก", "บริษัท เพ็ท โพรเทคท์ จำกัด แชมพูKanimal", "Me-O/Me-O Gold อาหารเม็ด+อาหารเปียก", "PROPLAN แมว", "PROPLAN สุนัข", "PURINA ONE เม็ด-เปียก", "Felix อาหารเปียก เฟลิกซ์", "ขนม CAT-DOGSTER", "Intervetta (Maria- Choo Choo-shampoo)", "อาหารกระต่าย/แฮมสเตอร์ SmartHeart", "ภมรชัย_อาหารกระต่าย", "RANDOLPH อาหารกระต่าย+หญ้า", "VETREC อาหารกระต่าย+หญ้า+ขนม", "VF+CORE ขนมแมวเลีย", "DKSH ทรายแมว cat ' best", "แผ่นรองซับ+ทรายแมว(เยี่ยม)", "PT_INTERPET ทรายเเมว", "Sensotop สเปรย์/น้ำยาเช็ดหู", "แชมพูเดอมาติก-แอนตี้ติค", "ผ้าเปียก-สเปรย์ Nano", "ขนม BokBok", "ขนม Pet8", "VIRBAC", "สต็อกรถเข็น", "ของใช้สัตว์เลี้ยง", "ของเล่นสุนัข แมว", "Regalos", "ทูทูเพ็ท(ทราย+แผ่นรอง)", "ยกเลิกขาย-อาหารเปียก VIF+Felina", "ยกเลิกขาย-S-mellow", "ยาบำรุงข้อ Antinol", "DKSH เคลลี่",

  'ของแถม', 'จีพี เทรดดิ้ง', 'ยาบำรุงข้อ Antinol', 'ยาเห็บหมัด Advocate', 'ยาเห็บหมัด FRONTLINE+Nexgard บ.เบอริ่งเกอร์', 'ยาเห็บหมัด SIMPARICA+REVOLUTION บ.Zoetis', 'ผงไข่ขาว',
  "Hill's แมว-สุนัข PD สูตรรักษา", "Hill's แมว-สุนัข SD", 'DR.NOK VHN สุนัข', 'DR.NOK VHN แมว', 'Royal Canin แมว pets shop', 'Royal Canin สุนัข pets shop',
  'Petfectra Care-Vet สุนัข-แมว', 'NEKKO เม็ด Holistic & Grain-Free', 'NEKKO เพาท์-กระป๋อง', 'TORO เม็ด-เพาท์-ขนมแมวเลีย', 'ขนมแมวเลีย TOROPLUS', 'Herules ขนมสุนัข เพาท์',
  'SHG VET สุนัข-แมว smartheart', 'Kaniva อาหารเม็ด Kasty ทรายแมวเต้าหู้ เปียก', 'บริษัท เพ็ท โพรเทคท์ จำกัด แชมพู Kanimal', 'Me-O/Me-O Gold อาหารเม็ด+อาหารเปียก',
  'PROPLAN แมว', 'PROPLAN สุนัข', 'PURINA ONE เม็ด-เปียก', 'Felix อาหารเปียก เฟลิกซ์', 'ขนม CAT-DOGSTER', 'Intervetta Maria Choo Choo shampoo',
  'อาหารกระต่าย/แฮมสเตอร์ SmartHeart', 'ภมรชัย อาหารกระต่าย', 'RANDOLPH อาหารกระต่าย+หญ้า', 'VETREC อาหารกระต่าย+หญ้า+ขนม', 'VF+CORE ขนมแมวเลีย',
  "DKSH ทรายแมว cat's best", 'แผ่นรองซับ+ทรายแมว เยี่ยม', 'PT_INTERPET ทรายแมว', 'Sensotop สเปรย์/น้ำยาเช็ดหู', 'แชมพูเดอมาติก-แอนตี้ติค', 'ผ้าเปียก-สเปรย์ Nano',
  'ขนม BokBok', 'ขนม Pet8', 'VIRBAC', 'สต็อกรถเข็น', 'ของใช้สัตว์เลี้ยง', 'ของเล่นสุนัข แมว', 'Regalos', 'ทูทูเพ็ท ทราย+แผ่นรอง',
];
const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9ก-๙]+/g, '');
const words = (s: string) => s.toLowerCase().split(/[^a-z0-9ก-๙]+/).filter((w) => w.length >= 3);
/** Position of a company among the sheet tabs (best match), or a big number when it is not in the workbook. */
export function sheetRank(company: string): number {
  const f = flat(company), ws = words(company);
  let best = 9999, bestScore = 0;
  SHEET_ORDER.forEach((t, i) => {
    const ft = flat(t);
    let score = 0;
    if (f && (ft === f)) score = 100;
    else if (f.length >= 4 && (ft.includes(f) || f.includes(ft))) score = 60;
    else { const tw = words(t); score = ws.filter((w) => tw.some((x) => x.includes(w) || w.includes(x))).length * 10; }
    if (score > bestScore) { bestScore = score; best = i; }
  });
  return bestScore >= 10 ? best : 9999;
}
