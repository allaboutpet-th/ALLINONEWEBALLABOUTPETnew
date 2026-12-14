/**
 * The chat workbook ("2_บันทึกเวลาตอบแชท_2569") as the web keeps it: a month tab per month,
 * a block per day with each store group's chat-answer rounds and promote rounds (tick → time stamped, who did it).
 */

export interface Round { label: string; done: boolean; time: string; by: string }
export interface Group { name: string; stores: string[][]; chat: Round[]; promo: Round[] }
export interface ChatDay { id: string | null; date: string; groups: Group[] }

const r = (label: string): Round => ({ label, done: false, time: '', by: '' });
const HOURS = ['09.00', '10.00', '11.00', '12.00', '13.00', '14.00', '15.00', '16.00', '17.00', '18.00', '19.00'];
const chat = () => HOURS.map((h) => r(`${h}น.-ตอบแชท`));
const promo = () => ['09.00', '14.00', '18.00'].map((h) => r(`${h}น.โปรโมท`));

/** Layout of the latest month of the file (ธ.ค 2569); used when there is no earlier day to copy. */
export const defaultGroups = (): Group[] => [
  { name: 'ร้านค้าออลอะเบ้าท์', chat: chat(), promo: promo(), stores: [['Shopee', 'Lazada', '', 'TikTok'], ['1.Super', '1.Smart048', '', '1.AllaboutPet TT'], ['2.Smart', '2.Small Paws', '', '2.Pantang TT'], ['3.Best', '', '', '']] },
  { name: 'ร้านค้าบัดดี้', chat: chat(), promo: promo(), stores: [['Shopee', '', 'Lazada', 'TikTok'], ['1.MongMong', '4.long_doo_pet', '1.Little Lazada', '1.Nami TT'], ['2.236Pet', '5.Doggie', '', ''], ['3.Good_health', '6.zoo_world', '', '']] },
  { name: 'ร้านค้าเกตเวย์-เอกมัย', chat: chat(), promo: promo(), stores: [['Shopee', '', 'Lazada', ''], ['1.Shopee Pantang', '', '1. Lazada Pantang', '']] },
];

/** A new day: same groups, stores and rounds as `from`, every tick, time and name cleared. */
export const blankGroups = (from: Group[]): Group[] => from.map((g) => ({
  ...g, stores: g.stores.map((row) => [...row]), chat: g.chat.map((x) => r(x.label)), promo: g.promo.map((x) => r(x.label)),
}));

export const rounds = (d: Pick<ChatDay, 'groups'>) => d.groups.flatMap((g) => [...g.chat, ...g.promo]);
export const doneCount = (d: Pick<ChatDay, 'groups'>) => rounds(d).filter((x) => x.done).length;
export const isEmpty = (d: Pick<ChatDay, 'groups'>) => !rounds(d).some((x) => x.done || x.by);

/** Minutes past the planned hour ("09.00น.-ตอบแชท") the round was ticked; null when unknown. */
export function lateBy(x: Round): number | null {
  const p = x.label.match(/(\d{1,2})[.:](\d{2})/), t = x.time.match(/T(\d{2}):(\d{2})/);
  if (!p || !t || !x.done) return null;
  return (+t[1] * 60 + +t[2]) - (+p[1] * 60 + +p[2]);
}

// Colours of the file per group: [header, rows].
const COLORS: [RegExp, string, string][] = [
  [/ออลอะ|allabout/i, '#B6D7A8', '#D9EAD3'], [/บัดดี้|buddy/i, '#6D9EEB', '#C9DAF8'], [/เกตเวย์|เอกมัย|pantang/i, '#E06666', '#F4CCCC'],
];
const SPARE: [string, string][] = [['#FFD966', '#FFF2CC'], ['#B4A7D6', '#D9D2E9'], ['#76A5AF', '#D0E0E3']];
export const groupColor = (name: string, i: number) => {
  const hit = COLORS.find(([re]) => re.test(name));
  const [head, row] = hit ? [hit[1], hit[2]] : SPARE[i % SPARE.length];
  return { head, row };
};
export const DATE_BG = '#93C47D';
