/**
 * All About Pet — ระบบยิงบาร์โค้ด เบิกออก / รับเข้า  (v12: ล้างประวัติจากเว็บ · v11: ยิงในชีต → ลงเว็บด้วย · v10.1: บันทึกว่าใครยกเลิก · v10: ยกเลิกในชีต → เว็บยกเลิกตาม · v9: เคาต์เตอร์ตามสาขา + ขายNikkeรอวางบิล (เอกมัย) · v8.1: ยิงบาร์โค้ดที่มี 0 นำหน้าได้ แม้ SKU ไม่มี 0 · v8: + ส่งยอดสต๊อกจากเว็บทับไฟล์สต๊อก · v7: 4 เคาต์เตอร์ต่อสาขา + รับประวัติที่นำเข้าจากเว็บ)
 * ใช้โค้ดชุดเดียวกันทั้งไฟล์ "2-เบิกออก" และ "3-รับเข้า" (ไฟล์รู้เองว่าเป็นโหมดไหนจากชีต ตั้งค่า!B2)
 * แต่ละสาขามีชีตยิงของตัวเอง ชื่อขึ้นต้นว่า "ยิงบาร์โค้ด" (ช่อง C4 = ชื่อสาขาของชีตนั้น)
 *
 * เคาต์เตอร์ (v9): กม.9 = หน้าร้าน · Store · สแปร์ 1 · สแปร์ 2 · สาขาอื่น = หน้าร้าน · สแปร์ (แก้ได้ที่ countersFor_)
 *   ชีตเดิมของสาขา = หน้าร้าน (เคาต์เตอร์ 1) · ตั้งค่าครั้งแรก สร้างชีต "ยิงบาร์โค้ด <สาขา> · Store / สแปร์ …" ให้
 *   ชีตเคาต์เตอร์เก่า (v7 "· เคาต์เตอร์ 2") ถูกเปลี่ยนชื่อให้ · ที่เกินจำนวน เปลี่ยนชื่อเป็น "เลิกใช้ …" (ไม่ลบ ประวัติยังอยู่)
 *   แต่ละเคาต์เตอร์เลือกช่องทาง ล็อต จำนวน และมี "ตัวล่าสุด" ของตัวเอง หลายคนยิงพร้อมกันไม่ตีกัน · ยิงจากเว็บเคาต์เตอร์ไหน ลงชีตเคาต์เตอร์นั้น
 *
 * ช่องทางเฉพาะสาขา (v9): ขายบัดดี้รอวางบิล = กม.9 เท่านั้น · ขายNikkeรอวางบิล = เอกมัย เท่านั้น (CHANNEL_BRANCH)
 *   ขายNikkeรอวางบิล ขึ้นแถวในชีต "Nikke" ของไฟล์ Buddy แบบเดียวกับ Buddy
 *
 * หน้าชีตยิง:
 *   C5 ช่องทาง · C6 ล็อต (ใหม่/เก่า) · C13 จำนวนตัวถัดไป (ตั้งก่อนยิงได้ ยิงแล้วกลับเป็น 1)
 *   C7–C11 ช่องยิง 5 ช่อง: ยิงแล้ว Enter ลงช่องถัดไปได้เลย ไม่ต้องรอ (ระบบทยอยบันทึกเอง) · ช่องที่ 5 Enter แล้วเด้งกลับช่องแรก
 *   ในช่องยิง: บาร์โค้ด = บันทึก · ตัวเลข (ไม่เกิน 4 หลัก) = แก้จำนวนตัวล่าสุด · 0 = ยกเลิกตัวล่าสุด
 *   ยกเลิกแถวเก่า: ติ๊กช่อง "ติ๊ก = ยกเลิก" ท้ายแถวในประวัติ
 *
 * ประวัติที่นำเข้าจากเว็บ (v7): สถานะขึ้นว่า "นำเข้า · <ชื่อไฟล์>" · ไม่แตะยอดคงเหลือ และไม่ลงไฟล์ Buddy
 *   ยกเลิกแถวนำเข้า = ขีดฆ่าอย่างเดียว ไม่คืนสต๊อก · นำเข้าไฟล์เดิมซ้ำ = ลบของเดิมจากไฟล์นั้นก่อน ไม่ซ้ำ
 *
 * ล้างประวัติ (v12): เว็บ ตั้งค่าระบบ → ล้างสต๊อก → ติ๊ก "ลบประวัติยิงทั้งหมด" = ลบแถวประวัติในชีตยิงทุกเคาต์เตอร์ (ทั้งหมด หรือสาขาเดียว)
 *
 * ยิงในชีต (v11): รายการที่ยิงในช่องเหลืองของชีต (ไม่ได้มาจากเว็บ) → เว็บดึงไปตัด/เพิ่มสต๊อกในเว็บด้วย (เฉพาะที่ยิงหลังเปิดใช้)
 *   แก้จำนวนในชีต → เว็บปรับตาม · ยกเลิกในชีต → เว็บยกเลิกตาม (v10)
 *
 * ยกเลิกในชีต (v10): ติ๊ก "ยกเลิก" / พิมพ์ 0 ในชีต → หน้ายิงในเว็บดึงแถวที่ยกเลิก (14 วันล่าสุด) ไปยกเลิกในเว็บด้วย คืนสต๊อก + ขีดฆ่า
 *
 * ยอดสต๊อกตรงกับเว็บ (v8): หน้าสต๊อกในเว็บ → ปุ่ม "ส่งยอดลงชีต" = เขียนยอดคงเหลือทุกสินค้าทุกสาขาจากเว็บ ทับชีต ยอดคงเหลือ ในไฟล์สต๊อก
 *
 * ไฟล์ Buddy (ไฟล์ที่ 4): ทุกครั้งที่เบิกช่องทาง "ขายบัดดี้รอวางบิล" จะขึ้นแถวในไฟล์ "4-Buddy" ให้ติ๊ก ✓ เมื่อวางบิลแล้ว
 *   ลิงก์ไฟล์ Buddy อยู่ที่ชีต ตั้งค่า ช่อง B4 ของไฟล์เบิกออก (ถ้าว่าง จะสร้างชีต Buddy ในไฟล์เบิกออกแทน)
 *
 * ติดตั้ง/อัปเดต: ส่วนขยาย → Apps Script → ลบโค้ดเดิม → วางโค้ดนี้ → บันทึก
 *               → กลับมารีเฟรชชีต → เมนู 📦 ระบบยิง → ตั้งค่าครั้งแรก (กดใหม่ทุกครั้งที่อัปเดตโค้ด)
 * ยิงจากเว็บ: ดูส่วน "รับรายการที่ยิงจากเว็บ" ท้ายไฟล์ (ถ้าเคยทำเว็บแอปไว้แล้ว: ทำให้ใช้งานได้ → จัดการ → แก้ไข ✏ → เวอร์ชัน "ใหม่" → ทำให้ใช้งานได้)
 */

const VERSION = 12; // 12: ล้างประวัติจากเว็บ · 11: ส่งรายการที่ยิงในชีตให้เว็บ · 10.1: ใครยกเลิก (โน้ตในช่องสถานะ) · 10: ส่งแถวที่ยกเลิกในชีตให้เว็บ · 9: เคาต์เตอร์ตามสาขา + Nikke · 8.1: เทียบ SKU ไม่สน 0 นำหน้า
const SCAN = 'ยิงบาร์โค้ด', CFG = 'ตั้งค่า', CH = 'ช่องทาง';
const CNT = ' · ';           // ชื่อชีตเคาต์เตอร์: "ยิงบาร์โค้ด กม.9 · Store"
const cleanName_ = s => String(s).replace(/[\s.]/g, '').toLowerCase();
/** ชื่อเคาต์เตอร์ของสาขา (ตัวแรก = ชีตเดิมของสาขา) */
function countersFor_(branch) { return cleanName_(branch).indexOf('กม9') >= 0 ? ['หน้าร้าน', 'Store', 'สแปร์ 1', 'สแปร์ 2'] : ['หน้าร้าน', 'สแปร์']; }
/** ช่องทางที่ใช้ได้เฉพาะบางสาขา */
const CHANNEL_BRANCH = { 'ขายบัดดี้รอวางบิล': 'กม.9', 'ขายNikkeรอวางบิล': 'เอกมัย' };
const chOk_ = (ch, branch) => !CHANNEL_BRANCH[ch] || cleanName_(CHANNEL_BRANCH[ch]) === cleanName_(branch);
const STOCK_PRODUCTS = 'สินค้า', STOCK_BAL = 'ยอดคงเหลือ', STOCK_CFG = 'ตั้งค่า';
const SLOT1 = 7, SLOT5 = 11;  // ช่องยิง C7–C11
const BOUNCE = 'C12';         // Enter จากช่องที่ 5 มาตรงนี้ → เด้งกลับ C7
const QTY = 'C13';            // จำนวนตัวถัดไป
const LOT = 'C6';             // ล็อต ใหม่/เก่า
const FIRST = 17;             // แถวแรกของประวัติ (ล่าสุดอยู่บนสุด)
const TPL = 14;               // แถวต้นแบบ (ซ่อน) ไว้ก๊อปรูปแบบให้แถวประวัติใหม่ในครั้งเดียว
const BAL_COL = 4;            // ยอดคงเหลือ: คอลัมน์ D = สาขาที่ 1
const MAX_QTY = 9999;         // ตัวเลขไม่เกินนี้ในช่องยิง = แก้จำนวน, ยาวกว่านี้ = บาร์โค้ด
const IMPORTED = 'นำเข้า';     // สถานะแถวที่นำเข้าจากเว็บขึ้นต้นด้วยคำนี้ (ไม่แตะสต๊อก)

// คอลัมน์ประวัติ: เบิกออก A–Q ข้อมูล, R ติ๊กยกเลิก, S ล็อต · รับเข้า A–M ข้อมูล (J = ล็อต/EXP), N ติ๊กยกเลิก
const BFIRST = 7; // ชีต Buddy / Nikke: แถวข้อมูลเริ่มแถว 7, คอลัมน์ M = รหัสเชื่อม (ซ่อน)
/** ช่องทางขายรอวางบิล → ชีตในไฟล์ Buddy */
const BILL_SHEETS = { 'ขายบัดดี้รอวางบิล': 'Buddy', 'ขายNikkeรอวางบิล': 'Nikke' };
const layout_ = cf => cf.mode === 'OUT' ? { status: 17, box: 18, lot: 19, width: 19 } : { status: 13, box: 14, lot: 10, width: 14 };

// ---------- เมนู ----------
function onOpen() {
  SpreadsheetApp.getUi().createMenu('📦 ระบบยิง')
    .addItem('ตั้งค่าครั้งแรก (กดใหม่ทุกครั้งที่อัปเดตโค้ด)', 'setup')
    .addItem('ยกเลิกแถวที่เลือก (คืนสต๊อก)', 'cancelSelected')
    .addItem('ไปช่องยิงบาร์โค้ด', 'focusScan')
    .addItem('ล้างความจำ (หลังแก้ชีตสินค้า/ช่องทาง)', 'clearCache')
    .addToUi();
}

// ---------- ค่าตั้งต้น (อ่านครั้งเดียวแล้วจำไว้ ให้ยิงเร็ว) ----------
function conf_() {
  const cache = CacheService.getDocumentCache();
  const hit = cache.get('conf');
  if (hit) return JSON.parse(hit);
  const ss = SpreadsheetApp.getActive();
  const c = ss.getSheetByName(CFG).getRange('B2:B9').getDisplayValues().map(r => r[0].trim());
  const url = c[1], m = url.match(/\/d\/([a-zA-Z0-9_-]+)/);
  const chRows = ss.getSheetByName(CH).getDataRange().getValues().slice(1);
  const ch = {};
  chRows.forEach(r => { const n = String(r[0]).trim(); if (n) ch[n] = { price: String(r[1] || 'หน้าร้าน').trim(), fee: Number(r[2]) || 0 }; });
  const bm = (c[2] || '').match(/\/d\/([a-zA-Z0-9_-]+)/);
  const out = { mode: c[0].toUpperCase() === 'IN' ? 'IN' : 'OUT', stockId: m ? m[1] : url, buddyId: bm ? bm[1] : '', branches: c.slice(4, 8), ch: ch };
  cache.put('conf', JSON.stringify(out), 600);
  return out;
}
function clearCache() { CacheService.getDocumentCache().removeAll(['conf', 'skuMap']); }
function stock_(cf) {
  if (!cf.stockId || cf.stockId.length < 30) throw new Error('ยังไม่ได้วางลิงก์ไฟล์สต๊อกในชีต ตั้งค่า ช่อง B3');
  return SpreadsheetApp.openById(cf.stockId);
}
function isScan_(sh) { return sh.getName().indexOf(SCAN) === 0; }
function scanSheets_() { return SpreadsheetApp.getActive().getSheets().filter(isScan_); }
/** เคาต์เตอร์ของชีต (1 = ชีตเดิมของสาขา) จากชื่อ "ยิงบาร์โค้ด <สาขา> · <ชื่อเคาต์เตอร์>" · ชื่อไม่รู้จัก = 99 */
function counterOf_(sh) {
  const name = sh.getName(), i = name.lastIndexOf(CNT);
  if (i < 0) return 1;
  const label = name.slice(i + CNT.length).trim(), old = label.match(/^เคาต์เตอร์\s*(\d+)$/);
  if (old) return Number(old[1]);
  const k = countersFor_(name.slice(SCAN.length + 1, i)).indexOf(label);
  return k >= 0 ? k + 1 : 99;
}
function lastKey_(sh) { return 'last:' + sh.getSheetId(); }
function norm_(v) { return String(v == null ? '' : v).trim().replace(/\s+/g, '').replace(/^'/, ''); }
/** รหัสที่เป็นตัวเลขล้วน ตัด 0 นำหน้าออก (เครื่องยิงบางตัวเติม 0 เช่น 052742339306 = 52742339306) */
function noZeros_(k) { return /^\d+$/.test(k) ? k.replace(/^0+(?=\d)/, '') : k; }
function focusScan() {
  const a = SpreadsheetApp.getActive().getActiveSheet();
  (isScan_(a) ? a : scanSheets_()[0]).getRange('C7').activate();
}

// ---------- ตั้งค่าครั้งแรก: จัดหน้าชีตยิง + สร้างเคาต์เตอร์ + ติดตั้งตัวจับการยิง ----------
function setup() {
  const ui = SpreadsheetApp.getUi();
  const ss = SpreadsheetApp.getActive();
  clearCache();
  let cf, st;
  try { cf = conf_(); st = stock_(cf); } catch (e) { ui.alert(e.message); return; }
  const names = st.getSheetByName(STOCK_CFG).getRange('B3:B6').getDisplayValues();
  ss.getSheetByName(CFG).getRange('B6:B9').setValues(names);
  clearCache();
  // ชีตหลักของแต่ละสาขา (= เคาต์เตอร์ 1) เรียงตามสาขาในไฟล์สต๊อก
  const bases = scanSheets_().filter(sh => counterOf_(sh) === 1);
  bases.forEach((sh, i) => {
    const b = String(names[i] ? names[i][0] : '').trim();
    if (!b) return;
    if (sh.getName() !== SCAN + ' ' + b) sh.setName(SCAN + ' ' + b);
    sh.getRange('C4').setValue(b);
  });
  // เคาต์เตอร์ 2..N ตามสาขา: เปลี่ยนชื่อชีตเคาต์เตอร์เก่า (v7) ถ้ามี ไม่งั้นก๊อปหน้าตาจากชีตหลัก (ไม่เอาประวัติ)
  bases.forEach(sh => {
    const b = sh.getRange('C4').getDisplayValue().trim();
    if (!b) return;
    const labels = countersFor_(b);
    for (let k = 2; k <= labels.length; k++) {
      const name = SCAN + ' ' + b + CNT + labels[k - 1];
      if (ss.getSheetByName(name)) continue;
      const old = ss.getSheetByName(SCAN + ' ' + b + CNT + 'เคาต์เตอร์ ' + k);
      if (old) { old.setName(name); continue; }
      const c = sh.copyTo(ss).setName(name);
      const last = c.getLastRow();
      if (last >= FIRST) { c.insertRowsAfter(c.getMaxRows(), 1); c.deleteRows(FIRST, last - FIRST + 1); }
      ss.setActiveSheet(c);
      ss.moveActiveSheet(sh.getIndex() + k - 1);
    }
    // เคาต์เตอร์ที่เกินจำนวนของสาขานี้: เลิกใช้ (ไม่ลบ ประวัติยังอยู่ แต่ไม่ใช่ชีตยิงแล้ว)
    scanSheets_().forEach(x => {
      if (x.getName().indexOf(SCAN + ' ' + b + CNT) === 0 && counterOf_(x) > labels.length) x.setName('เลิกใช้ ' + x.getName().slice(SCAN.length + 1));
    });
  });
  // ช่องทาง Nikke ต้องมีในชีต ช่องทาง ของไฟล์เบิกออก
  if (cf.mode === 'OUT' && !cf.ch['ขายNikkeรอวางบิล']) { ss.getSheetByName(CH).appendRow(['ขายNikkeรอวางบิล', 'หน้าร้าน', 0]); clearCache(); cf = conf_(); }
  const chList = ss.getSheetByName(CH).getDataRange().getDisplayValues().slice(1).map(r => r[0].trim()).filter(Boolean);
  const OUT = cf.mode === 'OUT', L = layout_(cf), main = OUT ? '#DC2626' : '#16A34A';
  const thick = SpreadsheetApp.BorderStyle.SOLID_MEDIUM;
  scanSheets_().forEach(sh => {
    const b = sh.getRange('C4').getDisplayValue().trim(), label = countersFor_(b)[counterOf_(sh) - 1] || '';
    if (b) sh.getRange('A1').setValue((OUT ? '🔻 เบิกออก · ' : '🔺 รับเข้า · ') + b + (label ? CNT + label : ''));
    // ช่องทางของสาขานี้ (ตัดช่องทางเฉพาะสาขาอื่นออก)
    if (OUT && b) {
      const mine = chList.filter(c => chOk_(c, b)), c5 = sh.getRange('C5');
      if (mine.length) {
        c5.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(mine, true).setAllowInvalid(false).build());
        if (mine.indexOf(c5.getDisplayValue().trim()) < 0) c5.setValue(mine[0]);
      }
    }
    sh.getRange('A2').setValue('ชีตนี้' + (OUT ? 'ตัด' : 'เพิ่ม') + 'สต๊อกสาขา ' + b + (label ? ' (เคาต์เตอร์ ' + label + ')' : '') + ' · เลือกช่องทาง + ล็อต ครั้งเดียว → ยิงช่องเหลืองได้รัวๆ (Enter ลงช่องถัดไป ไม่ต้องรอ) · พิมพ์ตัวเลข = แก้จำนวนตัวล่าสุด · พิมพ์ 0 = ยกเลิกตัวล่าสุด');
    // ป้ายด้านซ้าย A4:B13
    sh.getRange('A4:B13').breakApart();
    const labels = [['สาขา'], [OUT ? 'ช่องทาง' : 'ประเภทรับเข้า'], ['ล็อต'], ['▶ ยิงบาร์โค้ด'], ['ยิงต่อ ↓'], ['ยิงต่อ ↓'], ['ยิงต่อ ↓'], ['ยิงต่อ ↓'], [''], ['จำนวน (ตัวถัดไป)']];
    for (let r = 4; r <= 13; r++) sh.getRange(r, 1, 1, 2).merge();
    sh.getRange('A4:A13').setValues(labels).setHorizontalAlignment('right').setVerticalAlignment('middle').setFontWeight('bold').setFontSize(12).setFontColor('#111827');
    sh.getRange('A8:A11').setFontSize(9).setFontColor('#9CA3AF').setFontWeight('normal');
    // ล็อต
    const lot = sh.getRange(LOT);
    if (!lot.getDisplayValue()) lot.setValue('ใหม่');
    lot.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['ใหม่', 'เก่า'], true).setAllowInvalid(false).build())
      .setFontSize(16).setFontWeight('bold').setHorizontalAlignment('center').setBackground('#FFFFFF').setBorder(true, true, true, true, false, false, main, thick);
    // 5 ช่องยิง
    sh.getRange('C7:C11').clearContent().clearDataValidations().setBackground('#FFF7D6').setFontSize(15).setFontWeight('bold').setHorizontalAlignment('center').setNumberFormat('@')
      .setBorder(true, true, true, true, true, false, main, thick);
    sh.getRange('C7').setBackground('#FFF2CC');
    sh.getRange(BOUNCE).setValue('↵ Enter ช่องสุดท้าย = กลับช่องแรก').setFontSize(9).setFontColor('#9CA3AF').setFontWeight('normal').setBackground(null).setBorder(false, false, false, false, false, false).setHorizontalAlignment('center');
    sh.getRange(QTY).setValue(1).setNumberFormat('0').setFontSize(16).setFontWeight('bold').setHorizontalAlignment('center').setBackground('#FEF9C3').setBorder(true, true, true, true, false, false, main, thick);
    for (let r = 4; r <= 13; r++) sh.setRowHeight(r, r === 12 ? 18 : 32);
    // หัวคอลัมน์ "ยกเลิก" (+ "ล็อต" ของเบิกออก)
    const head = (col, text, w) => { sh.getRange(16, col).setValue(text).setBackground(main).setFontColor('#FFFFFF').setFontWeight('bold').setHorizontalAlignment('center').setVerticalAlignment('middle').setWrap(true); sh.setColumnWidth(col, w); };
    head(L.box, 'ติ๊ก = ยกเลิก', 70);
    if (OUT) head(L.lot, 'ล็อต', 60); else sh.getRange(16, L.lot).setValue('ล็อต (ใหม่/เก่า) · EXP');
    // แถวต้นแบบ (ซ่อน)
    sh.showRows(TPL);
    const t = sh.getRange(TPL, 1, 1, L.width);
    t.clearContent().clearDataValidations().setBackground(null).setFontColor('#111827').setFontWeight('normal').setFontSize(10).setFontLine('none').setVerticalAlignment('middle')
      .setBorder(false, false, true, false, false, false, '#E5E7EB', SpreadsheetApp.BorderStyle.SOLID);
    sh.getRange(TPL, 1).setNumberFormat('dd/mm/yyyy hh:mm:ss');
    sh.getRange(TPL, 4).setNumberFormat('@');
    sh.getRange(TPL, 6).setFontWeight('bold').setHorizontalAlignment('center');
    if (OUT) {
      sh.getRange(TPL, 7, 1, 8).setNumberFormat('#,##0.00;[Red]-#,##0.00');
      sh.getRange(TPL, 9).setNumberFormat('0.0%');
      sh.getRange(TPL, 13).setFontWeight('bold');
      sh.getRange(TPL, 14).setNumberFormat('#,##0;[Red]-#,##0').setFontWeight('bold');
    } else {
      sh.getRange(TPL, 7, 1, 2).setNumberFormat('#,##0.00');
      sh.getRange(TPL, 9).setNumberFormat('#,##0;[Red]-#,##0').setFontWeight('bold');
    }
    sh.getRange(TPL, L.lot).setHorizontalAlignment('center').setFontWeight('bold');
    sh.getRange(TPL, L.box).insertCheckboxes().setHorizontalAlignment('center');
    sh.hideRows(TPL);
    const last = sh.getLastRow();
    if (last >= FIRST) sh.getRange(FIRST, L.box, last - FIRST + 1, 1).insertCheckboxes();
    sh.getRange('G10').setValue('พร้อมยิง ✅ ยิงช่องเหลืองได้รัวๆ · ตัวเลข = แก้จำนวนตัวล่าสุด · 0 = ยกเลิกตัวล่าสุด').setFontColor('#15803D');
  });
  if (OUT) Object.keys(BILL_SHEETS).forEach(c => ensureBuddy_(buddyBook_(cf), BILL_SHEETS[c]));
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'handleEdit') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('handleEdit').forSpreadsheet(ss).onEdit().create();
  PropertiesService.getDocumentProperties().setProperty('ready', '9');
  ui.alert('พร้อมใช้งานแล้ว ✅\nไฟล์นี้: ' + (OUT ? 'เบิกออก' : 'รับเข้า') + ' · เคาต์เตอร์: กม.9 = 4 · สาขาอื่น = 2\nเชื่อมกับ: ' + st.getName()
    + '\n\nถ้ายิงจากเว็บด้วย: Apps Script → ทำให้ใช้งานได้ → จัดการ → แก้ไข ✏ → เวอร์ชัน "ใหม่" → ทำให้ใช้งานได้');
  focusScan();
}

/** ตัวเตือน (ทำงานได้โดยไม่ต้องขอสิทธิ์): ยังไม่ได้ตั้งค่า / แก้ชีตช่องทาง-ตั้งค่า แล้วล้างความจำให้ */
function onEdit(e) {
  try {
    const sh = e.range.getSheet(), name = sh.getName();
    if (name === CH || name === CFG) { CacheService.getDocumentCache().remove('conf'); return; }
    if (!isScan_(sh) || e.range.getColumn() !== 3 || e.range.getRow() < SLOT1 || e.range.getRow() > SLOT5) return;
    if (PropertiesService.getDocumentProperties().getProperty('ready') === '9') return;
    sh.getRange('G10').setValue('⚠️ โค้ดเพิ่งอัปเดต: กดเมนู 📦 ระบบยิง → ตั้งค่าครั้งแรก ก่อน แล้วยิงใหม่').setFontColor('#B91C1C');
  } catch (err) { /* ignore */ }
}

/** Enter จากช่องยิงช่องสุดท้าย → เด้งกลับช่องแรก */
function onSelectionChange(e) {
  const r = e.range;
  if (isScan_(r.getSheet()) && r.getA1Notation() === BOUNCE) r.getSheet().getRange('C7').activate();
}

// ---------- ตัวจับการยิง (ติดตั้งตอนตั้งค่าครั้งแรก) ----------
function handleEdit(e) {
  const sh = e.range.getSheet();
  if (!isScan_(sh) || e.range.getNumRows() > 1 || e.range.getNumColumns() > 1) return;
  const row = e.range.getRow(), col = e.range.getColumn();
  const cf = conf_(), L = layout_(cf);
  const isSlot = col === 3 && row >= SLOT1 && row <= SLOT5;
  const isQty = col === 3 && e.range.getA1Notation() === QTY;
  const isBox = col === L.box && row >= FIRST;
  if (!isSlot && !isQty && !isBox) return;
  // ล้างช่องยิงทันที (ก่อนรอคิว) ให้เห็นว่ารับแล้ว และยิงช่องนี้ซ้ำได้เลย
  const raw = e.value != null ? e.value : e.range.getDisplayValue();
  if (isSlot) e.range.clearContent();
  if (isQty) {
    const q = Number(raw);
    if (!(q > 0) || Math.floor(q) !== q || q > MAX_QTY) { e.range.setValue(1); sh.getRange('G10').setValue('❌ จำนวนต้องเป็นเลขเต็ม 1 ขึ้นไป').setFontColor('#B91C1C'); return; }
    sh.getRange('G10').setValue('ตัวถัดไปที่ยิงจะบันทึก ' + q + ' ชิ้น (จากนั้นกลับเป็น 1)').setFontColor('#1D4ED8');
    sh.getRange('C7').activate();
    return;
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    if (isBox) {
      if (e.value === 'TRUE' || e.range.getValue() === true) cancelRow_(sh, row, cf, false);
      return;
    }
    const v = norm_(raw);
    if (!v) return;
    if (/^\d+$/.test(v) && Number(v) <= MAX_QTY) {
      if (Number(v) === 0) undoLast_(sh, cf); else setQty_(sh, Number(v), cf);
    } else {
      scan_(sh, v, cf);
    }
  } catch (err) {
    sh.getRange('G10').setValue('❌ ' + err.message).setFontColor('#B91C1C');
  } finally { lock.releaseLock(); }
}

/** SKU → แถวในไฟล์สต๊อก (จำไว้ 6 ชม.) */
function skuRow_(st, sku) {
  const cache = CacheService.getDocumentCache();
  const raw = cache.get('skuMap');
  let map = raw ? JSON.parse(raw) : null;
  const z = noZeros_(sku), find = m => m[sku] || m['~' + z] || 0;
  if (!map || !find(map)) {
    const sh = st.getSheetByName(STOCK_PRODUCTS);
    const vals = sh.getRange(2, 1, Math.max(1, sh.getLastRow() - 1), 1).getDisplayValues();
    map = {};
    vals.forEach((v, i) => {
      const k = norm_(v[0]);
      if (!k) return;
      if (!(k in map)) map[k] = i + 2;
      if (!(('~' + noZeros_(k)) in map)) map['~' + noZeros_(k)] = i + 2; // คีย์ไม่มี 0 นำหน้า
    });
    try { cache.put('skuMap', JSON.stringify(map), 21600); } catch (e) { /* ใหญ่เกิน */ }
  }
  return find(map);
}

function scan_(sh, sku, cf) {
  const ctx = sh.getRange('C4:C6').getDisplayValues();
  const branch = ctx[0][0].trim(), ch = ctx[1][0].trim(), lot = ctx[2][0].trim();
  const bi = cf.branches.indexOf(branch);
  if (bi < 0) throw new Error('ชื่อสาขาในช่อง C4 ไม่ตรงกับไฟล์สต๊อก ให้กดเมนู ตั้งค่าครั้งแรก ใหม่');
  if (!ch) throw new Error('เลือกช่องทางก่อน (ช่อง C5)');
  if (!chOk_(ch, branch)) throw new Error(ch + ' ใช้ได้เฉพาะสาขา ' + CHANNEL_BRANCH[ch]);
  const st = stock_(cf);
  const row = skuRow_(st, sku);
  if (!row) {
    sh.getRange('E4').setValue('');
    sh.getRange('G4:N11').setValues(blank_('❌ ไม่พบสินค้า SKU ' + sku + ' (เพิ่มในชีต สินค้า ของไฟล์สต๊อกก่อน แล้วกดเมนู ล้างความจำ)', cf));
    sh.getRange('G10').setFontColor('#B91C1C');
    return;
  }
  const qc = sh.getRange(QTY), q = Math.max(1, Math.floor(Number(qc.getValue()) || 1));
  if (q !== 1) qc.setValue(1);
  const rec = addRecord_(sh, cf, st, row, bi, branch, ch, q, lot, (Session.getActiveUser().getEmail() || '').split('@')[0], Date.now());
  PropertiesService.getDocumentProperties().setProperty(lastKey_(sh), JSON.stringify(rec));
  preview_(sh, rec, cf, rec.buddyErr ? '⚠️ บันทึกแล้ว แต่' + rec.buddyErr : '✅ ' + (cf.mode === 'OUT' ? 'ตัดออก ' : 'รับเข้า ') + q + ' ชิ้น · ล็อต' + (lot || '-') + ' · ' + Utilities.formatDate(new Date(), 'Asia/Bangkok', 'HH:mm:ss') + '   (ตัวเลข = แก้จำนวน · 0 = ยกเลิก)', rec.buddyErr ? '#B45309' : '#15803D');
}

/** บันทึกรายการใหม่ 1 แถว: ตัด/เพิ่มสต๊อกในไฟล์สต๊อก + แทรกแถวประวัติบนสุด (ใช้ทั้งยิงในชีตและยิงจากเว็บ) */
function addRecord_(sh, cf, st, row, bi, branch, ch, qty, lot, user, ts) {
  const p = st.getSheetByName(STOCK_PRODUCTS).getRange(row, 1, 1, 9).getValues()[0];
  const balSh = st.getSheetByName(STOCK_BAL);
  const bal = balSh.getRange(row, BAL_COL, 1, 4).getValues()[0].map(x => Number(x) || 0);
  bal[bi] += (cf.mode === 'OUT' ? -1 : 1) * qty;
  balSh.getRange(row, BAL_COL + bi).setValue(bal[bi]);
  const rec = calc_(base_(p, row, bi, branch, ch, lot, user, Math.floor(ts / 1000) * 1000), qty, bal[bi], bal.reduce((s, x) => s + x, 0), cf);
  const L = layout_(cf);
  sh.insertRowBefore(FIRST);
  sh.getRange(TPL, 1, 1, L.width).copyTo(sh.getRange(FIRST, 1, 1, L.width));
  sh.getRange(FIRST, 1, 1, L.width).setValues([histRow_(rec, cf)]);
  if (cf.mode === 'OUT' && BILL_SHEETS[rec.ch]) {
    try { buddyAdd_(rec); } catch (e) { rec.buddyErr = 'ลงชีต ' + BILL_SHEETS[rec.ch] + ' ไม่สำเร็จ: ' + e.message; }
  }
  return rec;
}

function base_(p, row, bi, branch, ch, lot, user, ts) {
  return {
    ts: ts, sku: norm_(p[0]), name: p[1], company: p[2], cost: Number(p[3]) || 0,
    prices: { 'หน้าร้าน': Number(p[4]) || 0, 'Shopee': Number(p[5]) || 0, 'Lazada': Number(p[6]) || 0, 'TikTok': Number(p[7]) || 0, 'ทุน': Number(p[3]) || 0, 'ไม่คิดราคา': 0 },
    img: p[8] || '', row: row, bi: bi, branch: branch, ch: ch, lot: lot || '', user: user,
  };
}

function setQty_(sh, q, cf) {
  const props = PropertiesService.getDocumentProperties();
  const raw = props.getProperty(lastKey_(sh));
  if (!raw) throw new Error('ยังไม่มีรายการล่าสุดให้แก้จำนวน');
  const last = JSON.parse(raw);
  checkTop_(sh, last);
  if (q === last.qty) return;
  const st = stock_(cf);
  const balSh = st.getSheetByName(STOCK_BAL);
  const bal = balSh.getRange(last.row, BAL_COL, 1, 4).getValues()[0].map(x => Number(x) || 0);
  bal[last.bi] += (cf.mode === 'OUT' ? -1 : 1) * (q - last.qty);
  balSh.getRange(last.row, BAL_COL + last.bi).setValue(bal[last.bi]);
  const rec = calc_(last, q, bal[last.bi], bal.reduce((s, x) => s + x, 0), cf);
  rewrite_(sh, FIRST, rec, cf);
  if (cf.mode === 'OUT' && BILL_SHEETS[rec.ch]) buddyQty_(rec);
  props.setProperty(lastKey_(sh), JSON.stringify(rec));
  preview_(sh, rec, cf, '✅ แก้จำนวนเป็น ' + q + ' ชิ้นแล้ว', '#15803D');
}

/** เขียนแถวเดิมใหม่ (เก็บช่องติ๊กและล็อต/EXP ที่พิมพ์ไว้) */
function rewrite_(sh, row, rec, cf) {
  const L = layout_(cf), vals = histRow_(rec, cf);
  vals[L.lot - 1] = sh.getRange(row, L.lot).getValue() || vals[L.lot - 1];
  vals[L.box - 1] = sh.getRange(row, L.box).getValue() === true;
  sh.getRange(row, 1, 1, L.width).setValues([vals]);
}

function undoLast_(sh, cf) {
  const raw = PropertiesService.getDocumentProperties().getProperty(lastKey_(sh));
  if (!raw) throw new Error('ไม่มีรายการล่าสุดให้ยกเลิก (ใช้ติ๊กช่องยกเลิกท้ายแถวแทน)');
  checkTop_(sh, JSON.parse(raw));
  cancelRow_(sh, FIRST, cf, false);
}

function checkTop_(sh, last) {
  const t = sh.getRange(FIRST, 1).getValue(), s = sh.getRange(FIRST, 4).getDisplayValue();
  if (!(t instanceof Date) || t.getTime() !== last.ts || norm_(s) !== norm_(last.sku)) throw new Error('รายการบนสุดไม่ใช่ตัวล่าสุดแล้ว ให้ติ๊กช่องยกเลิกท้ายแถวแทน');
}

/** ยกเลิกแถวประวัติ: คืนสต๊อก + ขีดฆ่าแถว (ไม่ลบ เก็บไว้เป็นหลักฐาน) · แถวที่นำเข้าจากเว็บ = ขีดฆ่าอย่างเดียว (ไม่เคยตัดสต๊อก) */
/** ชื่อคนที่ใช้ชีตอยู่ (ไม่รู้ = "ชีต") */
function sheetUser_() { try { return (Session.getActiveUser().getEmail() || '').split('@')[0] || 'ชีต'; } catch (e) { return 'ชีต'; } }

/** by = ใครยกเลิก (จากเว็บส่งชื่อมา · ในชีต = คนที่ใช้ชีต) เก็บเป็นโน้ตในช่องสถานะ */
function cancelRow_(sh, row, cf, ask, by) {
  const OUT = cf.mode === 'OUT', L = layout_(cf);
  const v = sh.getRange(row, 1, 1, L.status).getDisplayValues()[0];
  const box = sh.getRange(row, L.box);
  if (!v[0]) { box.setValue(false); return; }
  if (v[L.status - 1] === 'ยกเลิกแล้ว') { box.setValue(true); return; }
  if (ask) {
    const ui = SpreadsheetApp.getUi();
    if (ui.alert('ยกเลิกรายการนี้?', v[2] + '\nจำนวน ' + v[5] + ' · ' + v[1] + ' · ' + v[0], ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  }
  const imported = String(v[L.status - 1]).indexOf(IMPORTED) === 0;
  const qty = Number(String(v[5]).replace(/,/g, '')) || 0;
  let after = null;
  if (!imported) {
    const st = stock_(cf);
    const r = skuRow_(st, norm_(v[3])), bi = cf.branches.indexOf(v[1].trim());
    if (!r || bi < 0) { box.setValue(false); throw new Error('หา SKU หรือสาขาของแถวนี้ไม่เจอ'); }
    const cell = st.getSheetByName(STOCK_BAL).getRange(r, BAL_COL + bi);
    after = (Number(cell.getValue()) || 0) + (OUT ? qty : -qty);
    cell.setValue(after);
  }
  sh.getRange(row, L.status).setValue('ยกเลิกแล้ว')
    .setNote('ยกเลิกโดย ' + (by || sheetUser_()) + ' · ' + Utilities.formatDate(new Date(), 'Asia/Bangkok', 'dd/MM/yyyy HH:mm'));
  if (!imported && OUT && BILL_SHEETS[v[4]]) { const tt = sh.getRange(row, 1).getValue(); if (tt instanceof Date) buddyCancel_(tt.getTime() + '|' + norm_(v[3]), BILL_SHEETS[v[4]]); }
  sh.getRange(row, 1, 1, L.status).setFontLine('line-through').setFontColor('#9CA3AF');
  box.setValue(true);
  const props = PropertiesService.getDocumentProperties(), last = props.getProperty(lastKey_(sh));
  const t = sh.getRange(row, 1).getValue();
  if (last && t instanceof Date && JSON.parse(last).ts === t.getTime()) props.deleteProperty(lastKey_(sh));
  sh.getRange('G10').setValue(imported
    ? '↩️ ยกเลิกแล้ว: ' + v[2] + ' (แถวนำเข้า ไม่แตะสต๊อก)'
    : '↩️ ยกเลิกแล้ว: ' + v[2] + ' · คืนสต๊อก ' + qty + ' ชิ้น (คงเหลือสาขานี้ ' + after + ')').setFontColor('#B45309');
}

function cancelSelected() {
  const sh = SpreadsheetApp.getActive().getActiveSheet();
  const row = sh.getActiveRange().getRow();
  if (!isScan_(sh) || row < FIRST) { SpreadsheetApp.getUi().alert('คลิกเลือกแถวในประวัติการยิงก่อน แล้วค่อยกดเมนูนี้'); return; }
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try { cancelRow_(sh, row, conf_(), true); } finally { lock.releaseLock(); }
}

// ---------- คำนวณ + แสดงผล ----------
function calc_(b, qty, after, total, cf) {
  const c = cf.ch[b.ch] || { price: 'หน้าร้าน', fee: 0 };
  let unit = b.prices[c.price] || 0;
  if (!unit && c.price !== 'ไม่คิดราคา' && c.price !== 'ทุน') unit = b.prices['หน้าร้าน'] || 0; // ไม่มีราคาแพลตฟอร์ม → ใช้ราคาหน้าร้าน
  const sales = unit * qty, feeAmt = Math.round(sales * c.fee) / 100, net = sales - feeAmt, costAll = b.cost * qty;
  return Object.assign({}, b, { qty: qty, unit: unit, sales: sales, feePct: c.fee, fee: feeAmt, net: net, costAll: costAll, profit: net - costAll, after: after, total: total });
}

/** ทั้งแถว (รวมช่องติ๊ก = false และล็อต) */
function histRow_(r, cf) {
  return cf.mode === 'OUT'
    ? [new Date(r.ts), r.branch, r.name, r.sku, r.ch, r.qty, r.unit, r.sales, r.feePct / 100, r.fee, r.net, r.costAll, r.profit, r.after, r.company, r.user, 'บันทึกแล้ว', false, r.lot || '']
    : [new Date(r.ts), r.branch, r.name, r.sku, r.ch, r.qty, r.cost, r.costAll, r.after, r.lot || '', r.company, r.user, 'บันทึกแล้ว', false];
}

/** แผงด้านขวา G4:N11 เขียนครั้งเดียว (ต้องครอบช่องที่รวมไว้ทั้งหมด) */
function blank_(msg, cf) {
  const OUT = cf.mode === 'OUT', e = () => ['', '', '', '', '', '', '', ''];
  const labs = OUT ? ['จำนวน', 'ราคา/ชิ้น', 'ยอดขาย', 'ค่าธรรมเนียม', 'รับสุทธิ', 'กำไร', 'คงเหลือสาขานี้', 'คงเหลือรวม'] : ['จำนวน', 'ทุน/ชิ้น', 'ทุนรวม', 'ราคาหน้าร้าน', 'คงเหลือสาขานี้', 'คงเหลือรวม', '', ''];
  return [e(), e(), e(), labs, e(), e(), [msg, '', '', '', '', '', '', ''], e()];
}
function preview_(sh, r, cf, msg, color) {
  const OUT = cf.mode === 'OUT';
  const g = blank_(msg, cf);
  g[0][0] = r.name;
  g[1][0] = 'SKU ' + r.sku + '   •   บริษัท ' + r.company + '   •   ' + r.branch + '   •   ' + r.ch + (r.lot ? '   •   ล็อต' + r.lot : '');
  if (OUT) g[3][3] = 'ค่าธรรมเนียม ' + r.feePct + '%';
  g[4] = OUT ? [r.qty, r.unit, r.sales, r.fee, r.net, r.profit, r.after, r.total] : [r.qty, r.cost, r.costAll, r.prices['หน้าร้าน'], r.after, r.total, '', ''];
  sh.getRange('G4:N11').setValues(g);
  sh.getRange('G10').setFontColor(color);
  sh.getRange('E4').setFormula(r.img ? '=IMAGE("' + r.img + '",1)' : '=""');
}

// ================= รับรายการที่ยิงจากเว็บ (เว็บแอป) =================
// ทำให้ใช้งานได้ → การทำให้ใช้งานได้รายการใหม่ → เว็บแอป · เรียกใช้ในฐานะ: ฉัน · ผู้มีสิทธิ์: ทุกคน → คัดลอก URL ไปวางในเว็บ (หน้า ยิงสินค้า → ⚙)
// ทุกคำขอต้องมีการล็อกอินเว็บของพนักงาน (ตรวจกับ Supabase) ถึงจะบันทึกได้
const SUPABASE_URL = 'https://qtkxnczgdodnlrwowqaq.supabase.co';
const SUPABASE_KEY = 'sb_publishable_qC-OmIFUE2-WME5MclsbiQ_wMBWQefy'; // publishable key (คีย์สาธารณะ ไม่ใช่คีย์ลับ)

function doGet() { return json_({ ok: true, sheet: SpreadsheetApp.getActive().getName(), version: VERSION }); }

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    checkLogin_(body.token);
    const cf = conf_();
    if (body.act === 'ping') return json_({ ok: true, sheet: SpreadsheetApp.getActive().getName(), mode: cf.mode, version: VERSION });
    if (body.act === 'cancelled') return json_(cancelled_(body, cf)); // อ่านอย่างเดียว ไม่ต้องรอคิว
    if (body.act === 'sheetScans') return json_(sheetScans_(body, cf));
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      if (body.act === 'bulk') return json_(bulk_(body, cf));
      if (body.act === 'bulkClear') return json_(bulkClear_(body, cf));
      if (body.act === 'syncStock') return json_(syncStock_(body, cf));
      if (body.act === 'clearHistory') return json_(clearHistory_(body));
      const sh = branchSheet_(String(body.branch || ''), body.counter);
      if (!sh) throw new Error('ไม่พบชีตยิงของสาขา "' + body.branch + '" (ชื่อสาขาในเว็บกับในชีตต้องตรงกัน)');
      const sku = norm_(body.sku), ts = Number(body.ts) || Date.now();
      const found = findWebRow_(sh, ts, sku);
      const qty = Math.max(0, Math.floor(Number(body.qty) || 0));
      if (body.act === 'cancel' || !qty) { if (found) cancelRow_(sh, found, cf, false, String(body.user || 'เว็บ')); return json_({ ok: true }); }
      const st = stock_(cf);
      const row = skuRow_(st, sku);
      if (!row) throw new Error('ไม่พบ SKU ' + sku + ' ในไฟล์สต๊อก');
      const branch = sh.getRange('C4').getDisplayValue().trim(), bi = cf.branches.indexOf(branch);
      if (bi < 0) throw new Error('ชื่อสาขาในชีตไม่ตรงกับไฟล์สต๊อก ให้กด ตั้งค่าครั้งแรก ใหม่');
      const ch = String(body.ch || '').trim() || sh.getRange('C5').getDisplayValue().trim();
      const lot = String(body.lot || '').trim(), user = String(body.user || 'เว็บ');
      if (!found) {
        const rec = addRecord_(sh, cf, st, row, bi, branch, ch, qty, lot, user, ts);
        return json_({ ok: true, after: rec.after });
      }
      // มีแถวนี้แล้ว (แก้จำนวนจากเว็บ): ปรับสต๊อกตามส่วนต่าง แล้วเขียนแถวเดิมใหม่
      const L = layout_(cf);
      if (sh.getRange(found, L.status).getDisplayValue() === 'ยกเลิกแล้ว') return json_({ ok: true });
      const old = Number(String(sh.getRange(found, 6).getDisplayValue()).replace(/,/g, '')) || 0;
      const balSh = st.getSheetByName(STOCK_BAL);
      const bal = balSh.getRange(row, BAL_COL, 1, 4).getValues()[0].map(x => Number(x) || 0);
      bal[bi] += (cf.mode === 'OUT' ? -1 : 1) * (qty - old);
      balSh.getRange(row, BAL_COL + bi).setValue(bal[bi]);
      const p = st.getSheetByName(STOCK_PRODUCTS).getRange(row, 1, 1, 9).getValues()[0];
      const t = sh.getRange(found, 1).getValue();
      const rec = calc_(base_(p, row, bi, branch, ch, lot, user, t instanceof Date ? t.getTime() : ts), qty, bal[bi], bal.reduce((s, x) => s + x, 0), cf);
      rewrite_(sh, found, rec, cf);
      if (cf.mode === 'OUT' && BILL_SHEETS[rec.ch]) buddyQty_(rec);
      return json_({ ok: true, after: rec.after });
    } finally { lock.releaseLock(); }
  } catch (err) {
    return json_({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/** ตรวจว่าเป็นพนักงานที่ล็อกอินเว็บอยู่ (จำผลไว้ 10 นาที) */
function checkLogin_(token) {
  if (!token) throw new Error('กรุณาเข้าสู่ระบบเว็บใหม่');
  const cache = CacheService.getScriptCache();
  const key = 'tok:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token)).slice(0, 40);
  if (cache.get(key)) return;
  const res = UrlFetchApp.fetch(SUPABASE_URL + '/auth/v1/user', { headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + token }, muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('กรุณาเข้าสู่ระบบเว็บใหม่');
  cache.put(key, '1', 600);
}

/** ชีตยิงของสาขา + เคาต์เตอร์: หาชีตของสาขาก่อน (ชื่อตรง → C4 ตรง → C4 คล้าย) แล้วเลือกเคาต์เตอร์ (ไม่มี = เคาต์เตอร์ 1) */
function branchSheet_(name, counter) {
  const clean = s => String(s).replace(/[\s.]/g, '').toLowerCase();
  const all = scanSheets_(), want = clean(name), c4 = sh => clean(sh.getRange('C4').getDisplayValue());
  let cands = all.filter(sh => sh.getName() === SCAN + ' ' + name || sh.getName().indexOf(SCAN + ' ' + name + CNT) === 0);
  if (!cands.length) cands = all.filter(sh => c4(sh) === want);
  if (!cands.length) cands = all.filter(sh => { const c = c4(sh); return c && want && (c.indexOf(want) >= 0 || want.indexOf(c) >= 0); });
  const n = Number(counter) || 1;
  return cands.find(sh => counterOf_(sh) === n) || cands.find(sh => counterOf_(sh) === 1) || cands[0] || null;
}

/** หาแถวที่เว็บส่งมาก่อนหน้า (เวลาเดียวกัน ±1.5 วิ และ SKU เดียวกัน) ใน 800 แถวล่าสุด */
function findWebRow_(sh, ts, sku) {
  const last = Math.min(sh.getLastRow(), FIRST + 800);
  if (last < FIRST) return 0;
  const t = sh.getRange(FIRST, 1, last - FIRST + 1, 1).getValues();
  const s = sh.getRange(FIRST, 4, last - FIRST + 1, 1).getDisplayValues();
  for (let i = 0; i < t.length; i++) {
    if (t[i][0] instanceof Date && Math.abs(t[i][0].getTime() - ts) < 1500 && norm_(s[i][0]) === sku) return FIRST + i;
  }
  return 0;
}

// ================= ประวัติที่นำเข้าจากเว็บ (ทีละชุด) =================
const importStatus_ = tag => IMPORTED + ' · ' + String(tag || '').slice(0, 80);

/**
 * body.rows = [{ ts, branch, sku, ch, qty, unit?, lot, user }] · ลงชีตหลักของสาขา (เคาต์เตอร์ 1)
 * แทรกตามวันเวลา (ใหม่อยู่บน) · ข้ามแถวที่ชีตมีอยู่แล้ว (เวลา ±1 วิ + SKU เดียวกัน) · ไม่แตะยอดคงเหลือ · ไม่ลงไฟล์ Buddy
 */
function bulk_(body, cf) {
  const st = stock_(cf), L = layout_(cf), OUT = cf.mode === 'OUT', status = importStatus_(body.tag);
  const ps = st.getSheetByName(STOCK_PRODUCTS), pv = ps.getRange(1, 1, ps.getLastRow(), 9).getValues();
  const groups = {};
  let noSku = 0, noBranch = 0, dup = 0, added = 0;
  (body.rows || []).forEach(r => {
    const sh = branchSheet_(String(r.branch || ''), 1);
    if (!sh) { noBranch++; return; }
    const sku = norm_(r.sku), row = skuRow_(st, sku);
    if (!row) { noSku++; return; }
    const id = sh.getSheetId();
    if (!groups[id]) groups[id] = { sh: sh, branch: sh.getRange('C4').getDisplayValue().trim(), list: [] };
    groups[id].list.push({ r: r, row: row, sku: sku });
  });
  Object.keys(groups).forEach(id => {
    const g = groups[id], sh = g.sh, bi = cf.branches.indexOf(g.branch);
    const last = sh.getLastRow(), n = Math.max(0, last - FIRST + 1);
    const T = n ? sh.getRange(FIRST, 1, n, 1).getValues().map(x => x[0] instanceof Date ? x[0].getTime() : 0) : [];
    const S = n ? sh.getRange(FIRST, 4, n, 1).getDisplayValues().map(x => norm_(x[0])) : [];
    const Z = n ? sh.getRange(FIRST, L.status, n, 1).getDisplayValues().map(x => x[0]) : [];
    // แถวที่มีอยู่แล้วในชีต (ไม่นับแถวจากไฟล์เดียวกันที่เพิ่งลงในชุดก่อน) นับเป็นจำนวน: วัน+SKU เดียวกันหลายแถวได้
    // แถวในไฟล์ที่มีแต่วันที่ (เวลา 00:00:00) เทียบแค่ วันเดียวกัน + SKU เดียวกัน
    const tz = SpreadsheetApp.getActive().getSpreadsheetTimeZone(), day = t => Utilities.formatDate(new Date(t), tz, 'yyyy-MM-dd');
    const have = {}, haveDay = {};
    for (let i = 0; i < n; i++) if (T[i] && Z[i] !== status) {
      const k = Math.round(T[i] / 1000) + '|' + S[i], d = day(T[i]) + '|' + S[i];
      have[k] = (have[k] || 0) + 1; haveDay[d] = (haveDay[d] || 0) + 1;
    }
    const seen = (ts, sku) => {
      if (Utilities.formatDate(new Date(ts), tz, 'HH:mm:ss') === '00:00:00') { const d = day(ts) + '|' + sku; if (haveDay[d] > 0) { haveDay[d]--; return true; } return false; }
      const b = Math.round(ts / 1000);
      for (const x of [0, -1, 1]) { const k = (b + x) + '|' + sku; if (have[k] > 0) { have[k]--; const d = day(ts) + '|' + sku; if (haveDay[d] > 0) haveDay[d]--; return true; } }
      return false;
    };
    const items = [];
    g.list.forEach(x => {
      const ts = Math.floor((Number(x.r.ts) || 0) / 1000) * 1000;
      if (!ts) return;
      if (seen(ts, x.sku)) { dup++; return; }
      const qty = Math.max(1, Math.floor(Math.abs(Number(x.r.qty)) || 1));
      const rec = calc_(base_(pv[x.row - 1], x.row, bi, g.branch, String(x.r.ch || '').trim(), String(x.r.lot || '').trim(), String(x.r.user || IMPORTED), ts), qty, '', '', cf);
      if (x.r.unit != null && x.r.unit !== '' && isFinite(Number(x.r.unit))) setUnit_(rec, Number(x.r.unit), OUT);
      const vals = histRow_(rec, cf);
      vals[L.status - 1] = status;
      items.push({ ts: ts, vals: vals });
    });
    // ตำแหน่งแทรก: ประวัติเรียงใหม่→เก่า · แทรกก่อนแถวแรกที่เก่ากว่า
    const pos = ts => { let lo = 0, hi = T.length; while (lo < hi) { const m = (lo + hi) >> 1; if (T[m] >= ts) lo = m + 1; else hi = m; } return lo; };
    const at = {};
    items.forEach(it => { const p = pos(it.ts); (at[p] = at[p] || []).push(it); });
    const tpl = sh.getRange(TPL, 1, 1, L.width);
    Object.keys(at).map(Number).sort((a, b) => b - a).forEach(p => { // จากล่างขึ้นบน ตำแหน่งข้างบนจะได้ไม่เลื่อน
      const list = at[p].sort((a, b) => b.ts - a.ts);
      sh.insertRowsAfter(FIRST + p - 1, list.length);
      const dest = sh.getRange(FIRST + p, 1, list.length, L.width);
      tpl.copyTo(dest);
      dest.setValues(list.map(x => x.vals));
      added += list.length;
    });
  });
  return { ok: true, added: added, dup: dup, noSku: noSku, noBranch: noBranch };
}

function setUnit_(rec, unit, OUT) {
  if (OUT) { rec.unit = unit; rec.sales = unit * rec.qty; rec.fee = Math.round(rec.sales * rec.feePct) / 100; rec.net = rec.sales - rec.fee; rec.profit = rec.net - rec.costAll; }
  else { rec.cost = unit; rec.costAll = unit * rec.qty; }
}

/** ลบแถวที่นำเข้าจากไฟล์นี้ครั้งก่อน (ทุกชีตยิง) เพื่อนำเข้าใหม่ได้ไม่ซ้ำ */
function bulkClear_(body, cf) {
  const L = layout_(cf), status = importStatus_(body.tag);
  let removed = 0;
  scanSheets_().forEach(sh => {
    const last = sh.getLastRow();
    if (last < FIRST) return;
    const z = sh.getRange(FIRST, L.status, last - FIRST + 1, 1).getDisplayValues().map(x => x[0]);
    if (z.indexOf(status) < 0) return;
    if (sh.getMaxRows() === last) sh.insertRowsAfter(last, 1); // ลบแถวสุดท้ายของชีตหมดไม่ได้
    for (let i = z.length - 1; i >= 0;) {
      if (z[i] !== status) { i--; continue; }
      let j = i;
      while (j > 0 && z[j - 1] === status) j--;
      sh.deleteRows(FIRST + j, i - j + 1);
      removed += i - j + 1;
      i = j - 1;
    }
  });
  return { ok: true, removed: removed };
}

// ================= แถวที่ยกเลิกในชีต → เว็บ =================
/** แถวสถานะ "ยกเลิกแล้ว" ที่ยิงภายใน body.days วัน (ค่าตั้งต้น 14) จากทุกชีตยิง: [{ ts, branch, sku, qty, by }] */
function cancelled_(body, cf) {
  const days = Math.min(60, Math.max(1, Number(body.days) || 14)), cutoff = Date.now() - days * 864e5, L = layout_(cf), rows = [];
  scanSheets_().forEach(sh => {
    const last = sh.getLastRow();
    if (last < FIRST) return;
    const n = Math.min(last - FIRST + 1, 1500);
    const t = sh.getRange(FIRST, 1, n, 1).getValues(), d = sh.getRange(FIRST, 1, n, L.status).getDisplayValues(), notes = sh.getRange(FIRST, L.status, n, 1).getNotes();
    for (let i = 0; i < n; i++) {
      const tt = t[i][0];
      if (!(tt instanceof Date)) continue;
      if (tt.getTime() < cutoff) break; // ประวัติเรียงใหม่→เก่า
      if (d[i][L.status - 1] !== 'ยกเลิกแล้ว') continue;
      const by = (String(notes[i][0]).match(/ยกเลิกโดย (.+?) ·/) || [])[1] || '';
      rows.push({ ts: tt.getTime(), branch: d[i][1].trim(), sku: norm_(d[i][3]), qty: Number(String(d[i][5]).replace(/,/g, '')) || 0, by: by });
    }
  });
  return { ok: true, mode: cf.mode, rows: rows };
}

// ================= รายการที่ยิงในชีต → เว็บ =================
/**
 * แถว "บันทึกแล้ว" ที่ยิงในชีตเอง (ผู้ยิงไม่ได้ขึ้นต้นว่า "เว็บ") ตั้งแต่ body.since (ms) และไม่เกิน 3 วัน
 * [{ ts, branch, sku, ch, qty, unit, lot, user, counter }] · unit = ราคา/ชิ้น (เบิกออก) หรือ ทุน/ชิ้น (รับเข้า) ตามที่ชีตคิด
 */
function sheetScans_(body, cf) {
  const OUT = cf.mode === 'OUT', L = layout_(cf), uIdx = OUT ? 15 : 11, rows = [];
  const cutoff = Math.max(Number(body.since) || 0, Date.now() - 3 * 864e5);
  scanSheets_().forEach(sh => {
    const last = sh.getLastRow();
    if (last < FIRST) return;
    const n = Math.min(last - FIRST + 1, 1500);
    const t = sh.getRange(FIRST, 1, n, 1).getValues(), v = sh.getRange(FIRST, 1, n, L.width).getValues(), d = sh.getRange(FIRST, 1, n, L.width).getDisplayValues();
    const label = countersFor_(sh.getRange('C4').getDisplayValue().trim())[counterOf_(sh) - 1] || '';
    for (let i = 0; i < n; i++) {
      const tt = t[i][0];
      if (!(tt instanceof Date)) continue;
      if (tt.getTime() < cutoff) break; // ประวัติเรียงใหม่→เก่า
      const r = d[i];
      if (r[L.status - 1] !== 'บันทึกแล้ว' || /^เว็บ/.test(r[uIdx])) continue;
      rows.push({ ts: tt.getTime(), branch: r[1].trim(), sku: norm_(r[3]), ch: r[4].trim(), qty: Number(String(r[5]).replace(/,/g, '')) || 0,
        unit: Number(v[i][6]) || 0, lot: String(r[L.lot - 1]).trim(), user: r[uIdx].trim(), counter: label });
    }
  });
  return { ok: true, mode: cf.mode, rows: rows };
}

// ================= ล้างประวัติจากเว็บ =================
/** ลบแถวประวัติทั้งหมดในชีตยิง (ทุกเคาต์เตอร์) · body.branch = ชื่อสาขา (ว่าง = ทุกสาขา) · ไม่แตะยอดคงเหลือ (เว็บส่งยอดมาเอง) */
function clearHistory_(body) {
  const want = body.branch ? cleanName_(body.branch) : '', props = PropertiesService.getDocumentProperties();
  let removed = 0, sheets = 0;
  scanSheets_().forEach(sh => {
    if (want && cleanName_(sh.getRange('C4').getDisplayValue()) !== want) return;
    const last = sh.getLastRow();
    if (last >= FIRST) {
      if (sh.getMaxRows() === last) sh.insertRowsAfter(last, 1); // ลบแถวสุดท้ายของชีตหมดไม่ได้
      sh.deleteRows(FIRST, last - FIRST + 1);
      removed += last - FIRST + 1;
    }
    props.deleteProperty(lastKey_(sh));
    sh.getRange('G10').setValue('🧹 ล้างประวัติจากเว็บแล้ว ' + Utilities.formatDate(new Date(), 'Asia/Bangkok', 'dd/MM/yyyy HH:mm')).setFontColor('#6B7280');
    sheets++;
  });
  return { ok: true, removed: removed, sheets: sheets };
}

// ================= ยอดสต๊อกจากเว็บ =================
/**
 * body.rows = [{ sku, alt (บาร์โค้ด), qty: { "<ชื่อสาขา>": จำนวน } }] · เขียนทับชีต ยอดคงเหลือ (คอลัมน์ D–G ตามสาขาในไฟล์สต๊อก) ทีเดียวทั้งก้อน
 * สินค้าที่เว็บไม่ได้ส่งมา = ไม่แตะ · SKU ที่ไม่มีในชีต สินค้า / สาขาที่ไม่มีในไฟล์สต๊อก = แจ้งกลับ
 */
function syncStock_(body, cf) {
  const st = stock_(cf), ps = st.getSheetByName(STOCK_PRODUCTS), bs = st.getSheetByName(STOCK_BAL);
  const n = ps.getLastRow() - 1;
  if (n < 1) return { ok: true, updated: 0, changed: 0, missing: 0, missingSample: [], unknownBranch: [] };
  const clean = s => String(s).replace(/[\s.]/g, '').toLowerCase();
  const col = {};
  cf.branches.forEach((b, i) => { if (b) col[clean(b)] = i; });
  const want = {};
  const key = v => noZeros_(norm_(v));
  (body.rows || []).forEach(r => { const k = key(r.sku); if (k) want[k] = r.qty || {}; });
  (body.rows || []).forEach(r => { const a = key(r.alt); if (a && !(a in want)) want[a] = r.qty || {}; }); // ชีตบางแถวใช้บาร์โค้ดแทน SKU
  const skus = ps.getRange(2, 1, n, 1).getDisplayValues().map(r => key(r[0]));
  const cur = bs.getRange(2, BAL_COL, n, 4).getValues();
  const unknown = {};
  let updated = 0, changed = 0;
  skus.forEach((s, i) => {
    const q = want[s];
    if (!q) return;
    updated++;
    Object.keys(q).forEach(bn => {
      const c = col[clean(bn)];
      if (c == null) { if (Number(q[bn])) unknown[bn] = 1; return; }
      const v = Number(q[bn]) || 0;
      if (Number(cur[i][c]) !== v || cur[i][c] === '') { cur[i][c] = v; changed++; }
    });
  });
  bs.getRange(2, BAL_COL, n, 4).setValues(cur);
  const have = {};
  skus.forEach(s => { have[s] = 1; });
  const missing = (body.rows || []).filter(r => !have[key(r.sku)] && !(r.alt && have[key(r.alt)])).map(r => norm_(r.sku));
  return { ok: true, updated: updated, changed: changed, missing: missing.length, missingSample: missing.slice(0, 10), unknownBranch: Object.keys(unknown) };
}

// ================= ชีต Buddy / Nikke (ขายรอวางบิล) =================
function buddyKey_(r) { return r.ts + '|' + norm_(r.sku); }

/** สร้างชีต Buddy / Nikke หน้าตาแบบเดิม: หัวสีเขียว · สรุป 3 ช่อง · ตาราง (ติ๊ก ✓ = dropdown) · สรุปรายเดือน (ปีที่ Q5) */
function ensureBuddy_(ss, name) {
  name = name || 'Buddy';
  let b = ss.getSheetByName(name);
  if (!b) {
    // ไฟล์ใหม่เปล่าๆ: ใช้ชีตแรกที่ว่างอยู่ แทนการเพิ่มชีต
    const first = ss.getSheets()[0];
    if (ss.getSheets().length === 1 && first.getLastRow() === 0) { first.setName(name); b = first; } else b = ss.insertSheet(name);
  }
  if (b.getRange('A6').getDisplayValue() === '#') return b; // มีแล้ว ไม่แตะข้อมูลเดิม
  const G = '#38A169', DG = '#2F855A', PALE = '#EEF5EF', Y = '#FFF2CC';
  b.getRange('A1:L1').merge().setValue(name + ' — รายการเบิกออกที่เลือกประเภท ' + name + ' (ขึ้นอัตโนมัติ)').setBackground(G).setFontColor('#FFFFFF').setFontSize(18).setFontWeight('bold').setVerticalAlignment('middle');
  b.setRowHeight(1, 42);
  b.getRange('A3:I4').setBackground(PALE);
  [['A3:C3', 'A4:C4', 'จำนวนรายการ', '=COUNTIFS(B7:B,"<>",L7:L,"<>ยกเลิก")'], ['D3:F3', 'D4:F4', 'จำนวนชิ้นรวม', '=SUMIFS(F7:F,L7:L,"<>ยกเลิก")'], ['G3:I3', 'G4:I4', 'มูลค่ารวม (บาท)', '=SUMIFS(H7:H,L7:L,"<>ยกเลิก")']]
    .forEach(([a, c, t, f]) => {
      b.getRange(a).merge().setValue(t).setHorizontalAlignment('center').setFontSize(8).setFontColor('#4A5568');
      b.getRange(c).merge().setFormula(f).setHorizontalAlignment('center').setFontSize(18).setFontWeight('bold').setFontColor('#2C7A5B').setNumberFormat('#,##0');
    });
  b.setRowHeight(4, 34);
  const head = ['#', 'วันที่', 'SKU', 'ชื่อสินค้า', 'ล็อต', 'จำนวน', 'ราคา', 'มูลค่า', 'ปีเดือน', 'หมายเหตุ', 'ติ๊ก ✓', 'สถานะบิล', 'รหัส'];
  b.getRange(6, 1, 1, head.length).setValues([head]).setBackground(DG).setFontColor('#FFFFFF').setFontWeight('bold').setHorizontalAlignment('center').setVerticalAlignment('middle');
  b.setRowHeight(6, 30);
  b.setFrozenRows(6);
  [45, 110, 110, 300, 65, 60, 65, 65, 75, 120, 55, 105, 20].forEach((w, i) => b.setColumnWidth(i + 1, w));
  b.hideColumns(13);
  // ติ๊ก ✓ (dropdown) + สถานะบิล: พื้นเหลืองตลอดคอลัมน์
  b.getRange('K7:K5000').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['✓'], true).setAllowInvalid(false).build()).setBackground(Y).setHorizontalAlignment('center');
  b.getRange('L7:L5000').setBackground(Y).setHorizontalAlignment('center');
  // สรุปรายเดือน N5:Q18
  b.getRange('N5:O5').merge().setValue('สรุป ' + name + ' รายเดือน').setFontWeight('bold').setFontColor('#276749').setFontSize(11);
  b.getRange('P5').setValue('ปี →').setHorizontalAlignment('right').setFontColor('#4A5568');
  b.getRange('Q5').setValue(new Date().getFullYear()).setBackground('#FFFF00').setFontWeight('bold').setFontColor('#1A3DD8').setHorizontalAlignment('center');
  b.getRange('N6:Q6').setValues([['เดือน', 'ชิ้น', 'มูลค่า (บาท)', 'รหัส']]).setBackground(DG).setFontColor('#FFFFFF').setFontWeight('bold').setHorizontalAlignment('center').setVerticalAlignment('middle');
  const f = [];
  for (let m = 1; m <= 12; m++) {
    const r = 6 + m;
    f.push(['=$Q$5&"-"&TEXT(' + m + ',"00")', '=SUMIFS($F$7:$F,$I$7:$I,N' + r + ',$L$7:$L,"<>ยกเลิก")', '=SUMIFS($H$7:$H,$I$7:$I,N' + r + ',$L$7:$L,"<>ยกเลิก")']);
  }
  b.getRange('N7:P18').setFormulas(f).setHorizontalAlignment('center');
  b.getRange('O7:P18').setNumberFormat('#,##0');
  b.getRange('N7:Q18').setBorder(true, true, true, true, true, true, '#CBD5E0', SpreadsheetApp.BorderStyle.SOLID);
  [95, 60, 105, 70].forEach((w, i) => b.setColumnWidth(14 + i, w));
  b.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('วางบิลแล้ว').setBackground('#C6F6D5').setFontColor('#22543D').setRanges([b.getRange('L7:L5000')]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=$J7="ยกเลิก"').setFontColor('#A0AEC0').setStrikethrough(true).setRanges([b.getRange('A7:L5000')]).build(),
  ]);
  b.getRange('A6:L6').createFilter();
  return b;
}

/** ไฟล์ Buddy (ไฟล์ที่ 4) ถ้าใส่ลิงก์ไว้ที่ ตั้งค่า!B4 ไม่งั้นใช้ไฟล์นี้ */
function buddyBook_(cf) { return (cf || conf_()).buddyId ? SpreadsheetApp.openById((cf || conf_()).buddyId) : SpreadsheetApp.getActive(); }

function buddyAdd_(r) {
  const b = ensureBuddy_(buddyBook_(), BILL_SHEETS[r.ch] || 'Buddy');
  // แถวถัดไปนับจากคอลัมน์ A (สรุปรายเดือนที่ N7:Q18 ทำให้ getLastRow ใช้ไม่ได้)
  const n = Math.max(1, b.getLastRow() - BFIRST + 1), a = b.getRange(BFIRST, 1, n, 1).getValues();
  let row = BFIRST;
  for (let i = a.length - 1; i >= 0; i--) if (a[i][0] !== '') { row = BFIRST + i + 1; break; }
  const d = new Date(r.ts);
  b.getRange(row, 1, 1, 13).setValues([[row - BFIRST + 1, d, r.sku, r.name, r.lot || '', r.qty, r.unit, r.sales, Utilities.formatDate(d, 'Asia/Bangkok', 'yyyy-MM'), '', '',
    '=IF(J' + row + '="ยกเลิก","ยกเลิก",IF(K' + row + '="✓","วางบิลแล้ว","' + (BILL_SHEETS[r.ch] || 'Buddy') + ' รอวางบิล"))', buddyKey_(r)]]);
  b.getRange(row, 2).setNumberFormat('dd/mm/yyyy');
  b.getRange(row, 3).setNumberFormat('@');
  b.getRange(row, 1, 1, 12).setHorizontalAlignment('center').setFontSize(9).setBorder(null, true, true, true, true, null, '#E2E8F0', SpreadsheetApp.BorderStyle.SOLID);
  b.getRange(row, 4).setHorizontalAlignment('left');
}

function buddyRow_(key, name) {
  const b = buddyBook_().getSheetByName(name || 'Buddy');
  if (!b || b.getLastRow() < BFIRST) return null;
  const keys = b.getRange(BFIRST, 13, b.getLastRow() - BFIRST + 1, 1).getDisplayValues();
  for (let i = keys.length - 1; i >= 0; i--) if (keys[i][0] === key) return { b: b, row: BFIRST + i };
  return null;
}
function buddyQty_(r) {
  const f = buddyRow_(buddyKey_(r), BILL_SHEETS[r.ch]);
  if (f) f.b.getRange(f.row, 6, 1, 3).setValues([[r.qty, r.unit, r.sales]]);
}
function buddyCancel_(key, name) {
  const f = buddyRow_(key, name);
  if (f) f.b.getRange(f.row, 10).setValue('ยกเลิก');
}
