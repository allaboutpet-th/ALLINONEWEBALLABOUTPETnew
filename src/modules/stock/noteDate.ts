/**
 * A date written by hand in a card cell, as "YYYY-MM-DD", or null.
 * Reads 31/12/2027, 31-12-27, 31.12.2570 (Buddhist years), 2027-12-31, and month/year like 12/27 or EXP 12/2570
 * (the last day of that month). Two-digit years 60 and up are Buddhist (69 = 2569 = 2026), lower ones are 20xx.
 */
export function parseExp(text: string): string | null {
  const t = (text || '').trim();
  if (!t) return null;
  const year = (y: number) => (y < 100 ? (y >= 60 ? 2500 + y - 543 : 2000 + y) : y > 2400 ? y - 543 : y);
  const iso = (y: number, m: number, d: number) => {
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (m < 1 || m > 12 || d < 1 || dt.getUTCMonth() !== m - 1 || y < 2000 || y > 2200) return null;
    return dt.toISOString().slice(0, 10);
  };
  let m = t.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return iso(year(+m[1]), +m[2], +m[3]);
  m = t.match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) return iso(year(+m[3]), +m[2], +m[1]);
  m = t.match(/(\d{1,2})[/.-](\d{2,4})(?!\d)/);
  if (m) { const y = year(+m[2]), mo = +m[1]; return mo >= 1 && mo <= 12 ? iso(y, mo, new Date(Date.UTC(y, mo, 0)).getUTCDate()) : null; }
  return null;
}
