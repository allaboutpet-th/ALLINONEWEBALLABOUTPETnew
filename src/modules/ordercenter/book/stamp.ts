/* Date-time stamps of the workbooks: stored as Bangkok local "YYYY-MM-DDTHH:mm:ss", shown like the sheet. */
export const nowStamp = () => new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Bangkok' }).replace(' ', 'T');
/** Stored stamp ⇄ the sheet's "12/12/2026, 8:43:43" (Bangkok time). */
export const isoLocal = (s: string) => {
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s) && !/[zZ+]/.test(s.slice(19))) return s.slice(0, 19);
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('sv-SE', { timeZone: 'Asia/Bangkok' }).replace(' ', 'T');
};
export const showStamp = (s: string) => {
  const m = s ? isoLocal(s).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):?(\d{2})?/) : null;
  return m ? `${+m[3]}/${+m[2]}/${m[1]}, ${+m[4]}:${m[5]}:${m[6] ?? '00'}` : s;
};
export const readStamp = (v: string) => {
  const m = v.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}),?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  const p = (n: string | number) => String(n).padStart(2, '0');
  return m ? `${m[3]}-${p(m[2])}-${p(m[1])}T${p(m[4])}:${m[5]}:${m[6] ?? '00'}` : null;
};

