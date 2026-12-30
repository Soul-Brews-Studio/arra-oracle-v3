/** #3455: made-up questions that mix Thai with an English word, and the made-up Thai note each one is about. */
export const MIXED_NOTES: Array<[id: string, text: string]> = [
  ['cafe', 'ร้านกาแฟปิดทุกวันจันทร์ เปิดอีกครั้งวันอังคารตอนแปดโมงเช้า'],
  ['printer', 'เครื่องพิมพ์กระดาษติดบ่อย ให้เปิดฝาหลังแล้วดึงกระดาษออกช้า ๆ'],
  ['wifi', 'รหัสผ่านอินเทอร์เน็ตของบ้านเขียนไว้หลังตู้เย็น'],
  ['backup', 'สำรองรูปถ่ายครอบครัวลงฮาร์ดดิสก์ทุกสิ้นเดือน'],
  ['meeting', 'ประชุมทีมย้ายไปวันพฤหัส ห้องใหญ่ชั้นสาม'],
  ['garden', 'ต้นมะนาวออกดอกแล้ว ต้องรดน้ำตอนเช้าอย่าให้ดินแฉะ'],
  ['invoice', 'ใบเสร็จค่าไฟเก็บในลิ้นชักซ้าย จ่ายก่อนวันที่สิบ'],
  ['bike', 'จักรยานยางรั่ว ร้านซ่อมใกล้ตลาดคิดเงินห้าสิบบาท'],
];
export const MIXED_QUESTIONS: Array<[question: string, note: string]> = [
  ['ร้าน coffee หยุดวันจันทร์ไหม', 'cafe'],
  ['printer กระดาษติดต้องทำยังไง', 'printer'],
  ['รหัสผ่าน wifi อยู่ตรงไหน', 'wifi'],
  ['backup รูปถ่ายเมื่อไหร่', 'backup'],
  ['meeting ทีมย้ายไปวันไหน', 'meeting'],
  ['ต้นมะนาวต้อง water ตอนไหน', 'garden'],
  ['bill ค่าไฟเก็บไว้ที่ไหน', 'invoice'],
  ['ซ่อมจักรยาน flat tire ที่ไหน', 'bike'],
];
/** Notes on other subjects. Some hold a question's English word, so the first search has something to put before the right note. */
export const MIXED_OTHERS: Array<[id: string, text: string]> = [
  ['en-coffee', 'Coffee beans: order two bags in March.'],
  ['en-printer', 'The printer driver was updated.'],
  ['en-backup', 'Backup plan for rain: move the party inside.'],
  ['en-meeting', 'Meeting notes template, three headings.'],
  ['en-water', 'Water filter arrives on Friday.'],
  ['th-market', 'ตลาดเช้าขายผักสดทุกวันเสาร์'],
  ['th-cat', 'แมวชอบนอนบนตู้เย็น ต้องปิดประตูห้องครัว'],
  ['th-train', 'รถไฟออกตอนหกโมงเช้า ไปถึงบ่ายสอง'],
  ['th-lamp', 'หลอดไฟห้องนอนเสีย ต้องซื้อใหม่ที่ร้านหน้าปากซอย'],
  ['th-doctor', 'นัดหมอฟันวันอังคารบ่ายสามโมง'],
  ['th-soup', 'ต้มจืดเต้าหู้ใส่ผักกาดขาว'],
  ['th-rent', 'ค่าเช่าบ้านจ่ายทุกวันที่ห้า'],
];
