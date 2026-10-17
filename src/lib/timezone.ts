const BANGKOK_TZ = 'Asia/Bangkok';

function toBangkokParts(d: Date): { year: number; month: number; day: number; hours: number; minutes: number; seconds: number } {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: BANGKOK_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '0';
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    hours: Number(get('hour')) === 24 ? 0 : Number(get('hour')),
    minutes: Number(get('minute')),
    seconds: Number(get('second')),
  };
}

export function bangkokToday(): string {
  return toBangkokDate(new Date());
}

export function toBangkokDate(d: Date): string {
  const p = toBangkokParts(d);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

export function bangkokStartOfDay(dateStr: string): string {
  return `${dateStr}T00:00:00+07:00`;
}

export function bangkokNowISO(): string {
  const p = toBangkokParts(new Date());
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}T${String(p.hours).padStart(2, '0')}:${String(p.minutes).padStart(2, '0')}:${String(p.seconds).padStart(2, '0')}+07:00`;
}

export function bangkokEndOfDay(dateStr: string): string {
  return `${dateStr}T23:59:59+07:00`;
}

export function enumerateDates(from: string, to: string): string[] {
  const dates: string[] = [];
  const current = new Date(from + 'T00:00:00+07:00');
  const end = new Date(to + 'T00:00:00+07:00');
  while (current <= end) {
    const p = toBangkokParts(current);
    dates.push(`${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`);
    current.setDate(current.getDate() + 1);
  }
  return dates;
}

export function getDateRange(preset: 'today' | '7d' | '30d' | 'this_week' | 'last_week' | 'custom', customFrom?: string, customTo?: string): { from: string; to: string } {
  const today = bangkokToday();
  if (preset === 'today') return { from: today, to: today };
  if (preset === '7d') {
    const d = new Date();
    const p = toBangkokParts(d);
    const bangkokNow = new Date(p.year, p.month - 1, p.day);
    bangkokNow.setDate(bangkokNow.getDate() - 6);
    return { from: toBangkokDate(bangkokNow), to: today };
  }
  if (preset === '30d') {
    const d = new Date();
    const p = toBangkokParts(d);
    const bangkokNow = new Date(p.year, p.month - 1, p.day);
    bangkokNow.setDate(bangkokNow.getDate() - 29);
    return { from: toBangkokDate(bangkokNow), to: today };
  }
  if (preset === 'this_week' || preset === 'last_week') {
    const d = new Date();
    const p = toBangkokParts(d);
    const bangkokNow = new Date(p.year, p.month - 1, p.day);
    const dayOfWeek = bangkokNow.getDay(); // 0=Sun, 1=Mon, ...
    const mondayThisWeek = new Date(bangkokNow);
    mondayThisWeek.setDate(bangkokNow.getDate() - dayOfWeek + (dayOfWeek === 0 ? -6 : 1));
    if (preset === 'this_week') {
      const sundayThisWeek = new Date(mondayThisWeek);
      sundayThisWeek.setDate(mondayThisWeek.getDate() + 6);
      return { from: toBangkokDate(mondayThisWeek), to: toBangkokDate(sundayThisWeek) };
    }
    const mondayLastWeek = new Date(mondayThisWeek);
    mondayLastWeek.setDate(mondayThisWeek.getDate() - 7);
    const sundayLastWeek = new Date(mondayLastWeek);
    sundayLastWeek.setDate(mondayLastWeek.getDate() + 6);
    return { from: toBangkokDate(mondayLastWeek), to: toBangkokDate(sundayLastWeek) };
  }
  if (customFrom && customTo) return { from: customFrom, to: customTo };
  return { from: today, to: today };
}

export function getPreviousRange(preset: 'today' | '7d' | '30d' | 'this_week' | 'last_week' | 'custom', currentFrom: string, currentTo: string): { from: string; to: string } {
  if (preset === 'today') {
    const d = new Date(currentFrom + 'T00:00:00+07:00');
    d.setDate(d.getDate() - 1);
    const prev = toBangkokDate(d);
    return { from: prev, to: prev };
  }
  const fromMs = new Date(currentFrom + 'T00:00:00+07:00').getTime();
  const toMs = new Date(currentTo + 'T00:00:00+07:00').getTime();
  const diff = toMs - fromMs + 86400000;
  const prevTo = toBangkokDate(new Date(fromMs - 86400000));
  const prevFrom = toBangkokDate(new Date(fromMs - diff));
  return { from: prevFrom, to: prevTo };
}

export function formatBangkokDateTime(isoStr: string): string {
  if (!isoStr) return '—';
  const d = new Date(isoStr);
  const p = toBangkokParts(d);
  return `${String(p.day).padStart(2, '0')}/${String(p.month).padStart(2, '0')}/${p.year} ${String(p.hours).padStart(2, '0')}:${String(p.minutes).padStart(2, '0')}`;
}

export function formatBangkokTime(isoStr: string): string {
  if (!isoStr) return '—';
  const d = new Date(isoStr);
  const p = toBangkokParts(d);
  return `${String(p.hours).padStart(2, '0')}:${String(p.minutes).padStart(2, '0')}`;
}

export function formatDuration(minutes: number): string {
  if (!minutes || minutes <= 0) return '0 นาที';
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h > 0 && m > 0) return `${h} ชม. ${m} นาที`;
  if (h > 0) return `${h} ชม.`;
  return `${m} นาที`;
}

export function formatBangkokDate(isoStr: string): string {
  if (!isoStr) return '—';
  const d = new Date(isoStr);
  const p = toBangkokParts(d);
  return `${String(p.day).padStart(2, '0')}/${String(p.month).padStart(2, '0')}/${p.year}`;
}

export function toBangkokDatetimeLocal(isoStr: string | null): string {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  const p = toBangkokParts(d);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}T${String(p.hours).padStart(2, '0')}:${String(p.minutes).padStart(2, '0')}`;
}

export function fromBangkokDatetimeLocal(dtStr: string): string | null {
  if (!dtStr) return null;
  return new Date(dtStr + '+07:00').toISOString();
}
