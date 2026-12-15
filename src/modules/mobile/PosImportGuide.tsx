import type { ReactNode } from 'react';
import { ArrowLeft, Lightbulb, TriangleAlert } from 'lucide-react';
import { useNav } from '@/components/mobile/Layout';

const IMG = '/guide/pos';

/** A marked screenshot, phone picture on small screens and computer picture on wide ones; numbers match the notes. */
function Shot({ name, alt }: { name: string; alt: string }) {
  const img = (src: string, cls: string) => (
    <a href={`${IMG}/${src}`} target="_blank" rel="noreferrer" className={`overflow-hidden rounded-2xl ring-1 ring-[var(--line)] ${cls}`}>
      <img src={`${IMG}/${src}`} alt={alt} loading="lazy" className="block h-auto w-full" />
    </a>
  );
  return (
    <>
      {img(`${name}-mobile.jpg`, 'mx-auto block max-w-[420px] lg:hidden')}
      {img(`${name}-desktop.jpg`, 'hidden lg:block')}
    </>
  );
}

function Mark({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="flex gap-2.5">
      <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#e11d48] text-[13px] font-bold text-white">{n}</span>
      <span>{children}</span>
    </li>
  );
}

function Step({ n, title, children, shot }: { n: number; title: string; children: ReactNode; shot?: ReactNode }) {
  return (
    <section className="m-card p-4 lg:p-6">
      <h2 className="flex items-center gap-3 text-[19px] font-bold">
        <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[17px] text-white" style={{ background: 'var(--brand-grad)' }}>{n}</span>
        {title}
      </h2>
      <div className="mt-3 space-y-2 text-[15px] leading-relaxed text-[var(--ink-2)]">{children}</div>
      {shot && <div className="mt-4">{shot}</div>}
    </section>
  );
}

const Tip = ({ children, warn }: { children: ReactNode; warn?: boolean }) => (
  <p className={`flex items-start gap-2 rounded-xl px-3 py-2 text-sm ${warn ? 'bg-amber-50 text-amber-800' : 'bg-[var(--brand-50)] text-[var(--ink)]'}`}>
    {warn ? <TriangleAlert size={16} className="mt-0.5 shrink-0" /> : <Lightbulb size={16} className="mt-0.5 shrink-0 text-[var(--brand-600)]" />}
    <span>{children}</span>
  </p>
);

/** คู่มือ: how to import the POS order files on the บันทึกยอดขาย page, step by step with marked screenshots. */
export function PosImportGuidePage() {
  const { back } = useNav();
  const backBtn = (
    <button type="button" onClick={back} className="m-btn-ghost inline-flex h-11 items-center gap-2 rounded-full px-4 text-[15px] font-semibold">
      <ArrowLeft size={18} />กลับหน้าบันทึกยอดขาย
    </button>
  );

  return (
    <div className="mx-auto max-w-4xl space-y-4 px-4 pb-10 pt-4">
      {backBtn}
      <header>
        <h1 className="text-[26px] font-bold leading-tight lg:text-[30px]">คู่มือนำเข้าออเดอร์ขายหน้าร้าน</h1>
        <p className="mt-1 text-[15px] text-[var(--ink-2)]">
          เอาไฟล์ออเดอร์จากเครื่องขายหน้าร้านส่งเข้าเว็บคุมคูปอง ใช้ได้ทั้งมือถือและคอม · ตัวเลขสีแดงในรูปตรงกับข้อในแต่ละขั้น
        </p>
        <div className="mt-3"><Tip warn><b>นำเข้าไฟล์ ไม่ใช่การบันทึกยอดขาย</b> · ยอดขายประจำวันยังต้องบันทึกในช่อง “บันทึกยอดวันนี้” เหมือนเดิม · ไฟล์นี้แยกไว้เก็บออเดอร์ของยอดนั้น ๆ</Tip></div>
      </header>

      <Step n={1} title="ตั้งชื่อไฟล์ให้ถูกก่อน">
        <p>เว็บอ่าน <b>สาขา</b> และ <b>วันที่</b> จากชื่อไฟล์ ไม่ต้องแก้ข้างในไฟล์ ใช้ไฟล์ .xls / .xlsx ที่ดึงจากเครื่องขายได้เลย (จุฬาใช้ไฟล์ .XLS ของระบบจุฬา)</p>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] lg:text-sm">
            <thead>
              <tr className="border-b border-[var(--line)] text-left text-[var(--ink-3)]">
                <th className="py-1.5 pr-2 font-semibold">แบบ</th><th className="py-1.5 pr-2 font-semibold">ชื่อไฟล์</th><th className="py-1.5 font-semibold">เว็บอ่านได้ว่า</th>
              </tr>
            </thead>
            <tbody className="text-[var(--ink)]">
              <tr className="border-b border-[var(--line)]"><td className="whitespace-nowrap py-1.5 pr-2">1 วัน</td><td className="break-all py-1.5 pr-2 font-semibold">จุฬา_111269.XLS</td><td className="py-1.5">จุฬา · 11 ธ.ค. 69</td></tr>
              <tr className="border-b border-[var(--line)]"><td className="whitespace-nowrap py-1.5 pr-2">1 วัน</td><td className="break-all py-1.5 pr-2 font-semibold">แฟชั่น_141269.xlsx</td><td className="py-1.5">แฟชั่น · 14 ธ.ค. 69</td></tr>
              <tr className="border-b border-[var(--line)]"><td className="whitespace-nowrap py-1.5 pr-2">หลายวัน</td><td className="break-all py-1.5 pr-2 font-semibold">เอกมัย_01-141269.xlsx</td><td className="py-1.5">เอกมัย · 1–14 ธ.ค. 69</td></tr>
              <tr><td className="whitespace-nowrap py-1.5 pr-2">หลายวัน</td><td className="break-all py-1.5 pr-2 font-semibold">แฟชั่น_01_141269.xlsx</td><td className="py-1.5">แฟชั่น · 1–14 ธ.ค. 69</td></tr>
            </tbody>
          </table>
        </div>
        <p>รูปแบบ: <b>ชื่อสาขา _ วัน เดือน ปี</b> (ปี พ.ศ. 2 หลัก เช่น 69 = 2569) · หลายวันใส่ <b>วันเริ่ม-วันจบ</b> ขีด (-) หรือขีดล่าง (_) ก็ได้</p>
        <Tip>ไฟล์หลายวัน เว็บจะแยกลงทีละวันตามวันที่ในบิลให้เอง</Tip>
      </Step>

      <Step
        n={2}
        title="เปิดหน้าบันทึกยอดขาย แล้วหากล่องนำเข้าไฟล์"
        shot={<Shot name="g1" alt="หน้าบันทึกยอดขาย" />}
      >
        <ol className="space-y-2">
          <Mark n={1}>มือถือ: กดแท็บ <b>ยอดขาย</b> ด้านล่าง · คอม: กดเมนู <b>ยอดขาย</b> ด้านซ้าย</Mark>
          <Mark n={2}>ปุ่ม <b>คู่มือ</b> มุมขวาบน เปิดหน้านี้ได้ทุกคน ทุกเมื่อ</Mark>
          <Mark n={3}>เลื่อนลงใต้ช่องบันทึกยอด จะเจอกล่อง <b>นำเข้าออเดอร์ขายหน้าร้าน</b></Mark>
          <Mark n={4}>ในกล่องก็มีลิงก์ <b>คู่มือ</b> เหมือนกัน</Mark>
        </ol>
        <Tip>กล่องนำเข้าไฟล์เห็นเฉพาะคนที่มีสิทธิ์ยอดขายแบบเต็ม ถ้าไม่เห็นกล่อง ให้แจ้งแอดมินเปิดสิทธิ์</Tip>
      </Step>

      <Step n={3} title="กด “เลือกไฟล์”" shot={<Shot name="g2" alt="ปุ่มเลือกไฟล์" />}>
        <ol className="space-y-2">
          <Mark n={1}>กดปุ่ม <b>เลือกไฟล์</b> แล้วเลือกไฟล์ยอดขาย</Mark>
        </ol>
        <p>เลือกได้หลายไฟล์พร้อมกัน หลายสาขาก็ได้</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>คอม: กด <b>Ctrl</b> (Mac กด <b>⌘</b>) ค้างแล้วคลิกทีละไฟล์</li>
          <li>มือถือ: เลือกจากแอป <b>ไฟล์ / Files</b> หรือ Google Drive (กดค้างที่ไฟล์เพื่อเลือกหลายไฟล์)</li>
        </ul>
      </Step>

      <Step n={4} title="ตรวจไฟล์ 1 วัน ก่อนบันทึก" shot={<Shot name="g3" alt="ตรวจไฟล์ 1 วัน" />}>
        <ol className="space-y-2">
          <Mark n={1}><b>ชื่อไฟล์</b> ที่เลือกมา</Mark>
          <Mark n={2}><b>สาขา</b> เว็บเลือกให้จากชื่อไฟล์ ถ้าผิดกดเปลี่ยนได้</Mark>
          <Mark n={3}><b>วันที่ขาย</b> อ่านจากชื่อไฟล์ ถ้าผิดกดแก้ได้</Mark>
          <Mark n={4}><b>ยอดขายสุทธิ</b> · จำนวนบิล · จำนวนสินค้า · แยกช่องทางจ่าย (เงินสด / บัตร / โอน) ให้เทียบกับใบสรุปของเครื่องขาย</Mark>
          <Mark n={5}>กด <b>✕</b> เพื่อเอาไฟล์นี้ออก (เลือกผิดไฟล์)</Mark>
        </ol>
      </Step>

      <Step n={5} title="ไฟล์หลายวัน (นำเข้าหลายวัน)" shot={<Shot name="g4" alt="ไฟล์หลายวัน" />}>
        <ol className="space-y-2">
          <Mark n={1}>ป้าย <b>นำเข้าหลายวัน · 14 วัน</b> บอกว่าไฟล์นี้มีกี่วัน</Mark>
          <Mark n={2}><b>ช่วงวันที่</b> อ่านจากชื่อไฟล์ (แก้ไม่ได้ ถ้าผิดให้แก้ชื่อไฟล์แล้วเลือกใหม่)</Mark>
          <Mark n={3}>ยอดรวมทั้งช่วง · บิลรวม</Mark>
          <Mark n={4}>กด <b>ยอดรายวัน</b> เพื่อดูยอดแยกทีละวันก่อนบันทึก</Mark>
        </ol>
      </Step>

      <Step n={6} title="ถ้ากรอบสาขาเป็นสีเหลือง" shot={<Shot name="g5" alt="หาสาขาไม่เจอ" />}>
        <ol className="space-y-2">
          <Mark n={1}>กรอบสาขาเป็น <b>สีเหลือง</b> = หาสาขาจากชื่อไฟล์ไม่เจอ เว็บใส่สาขาที่เลือกไว้ด้านบนให้ก่อน</Mark>
          <Mark n={2}>อ่านข้อความสีเหลือง แล้ว <b>เลือกสาขาให้ถูก</b> ก่อนกดบันทึก</Mark>
        </ol>
        <Tip warn>ข้อความสีเหลืองอื่น ๆ เช่น “วันที่ในไฟล์ไม่ตรงกับชื่อไฟล์” หรือ “มีบิลนอกช่วงวัน” ให้เช็คชื่อไฟล์ก่อนบันทึก</Tip>
      </Step>

      <Step n={7} title="กดบันทึก" shot={<Shot name="g6" alt="ปุ่มบันทึก" />}>
        <ol className="space-y-2">
          <Mark n={1}>กด <b>บันทึก … ไฟล์ (… วัน)</b> บันทึกทุกไฟล์ที่เลือกในครั้งเดียว</Mark>
          <Mark n={2}><b>ยกเลิก</b> = ล้างไฟล์ที่เลือกทั้งหมด ยังไม่บันทึกอะไร</Mark>
        </ol>
        <p>ออเดอร์ไปลง <b>เว็บคุมคูปอง</b> หัวข้อ ยอดขายหน้าร้าน (ไม่แตะยอดที่บันทึกในหน้าบันทึกยอดขาย)</p>
        <Tip>นำเข้าไฟล์วันเดิมซ้ำ จะแทนออเดอร์เดิมของวันนั้น ไม่บวกเพิ่ม</Tip>
      </Step>

      <Step n={8} title="บันทึกเสร็จ / นำเข้าผิด กดย้อน" shot={<Shot name="g7" alt="บันทึกเสร็จและปุ่มย้อน" />}>
        <ol className="space-y-2">
          <Mark n={1}>ขึ้นข้อความ <b>สีเขียว</b> = บันทึกเรียบร้อย</Mark>
          <Mark n={2}>รายการ <b>นำเข้าล่าสุด</b> บอกสาขา · วัน · ยอด · ชื่อไฟล์ · เวลา · คนนำเข้า</Mark>
          <Mark n={3}>นำเข้าผิดวัน / ผิดสาขา / ผิดไฟล์ กด <b>ย้อน</b> แล้วกด <b>ตกลง (OK)</b> ออเดอร์ในเว็บคุมคูปองจะกลับเป็นเหมือนก่อนนำเข้า</Mark>
        </ol>
        <Tip>ปุ่มย้อนมีเฉพาะการนำเข้าครั้งล่าสุดของสาขาและวันนั้น · ย้อนแล้วค่อยนำเข้าไฟล์ที่ถูกใหม่</Tip>
      </Step>

      <div className="pt-2">{backBtn}</div>
    </div>
  );
}
