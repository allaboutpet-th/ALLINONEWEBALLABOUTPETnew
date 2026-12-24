import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Search, Receipt, Fingerprint, Wallet, ChevronRight, X } from 'lucide-react';
import { useFavourites, useMenu } from '@/lib/menu';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { useNav } from '@/components/mobile/Layout';
import { isoDate, weekDays } from './lib';
import { SalaryCard } from './SalaryCard';
import { MissingReminder } from './MissingReminder';
import { Notices } from './Notices';
import { setHash } from '@/lib/hash';

const DAY = ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'];

export function HomePage() {
  const { user, profile } = useAuth();
  const { go } = useNav();
  const [q, setQ] = useState('');
  const [week, setWeek] = useState<{ date: string; late: boolean; in: string; out: string | null }[]>([]);

  const days = useMemo(() => weekDays(new Date()), []);
  const today = isoDate(new Date());

  const quick = [
    { key: 'sales', label: 'บันทึกยอดขาย\nหน้าร้าน', icon: Receipt, tint: '' },
    { key: 'checkin', label: 'เช็คอิน', icon: Fingerprint, tint: '' },
    { key: 'salary', label: 'เงินเดือน', icon: Wallet, tint: '' },
  ];

  const menu = useMenu();
  const [favs] = useFavourites(menu);

  useEffect(() => {
    if (!user) return;
    supabase
      .from('attendance')
      .select('check_in_at, check_out_at, is_late')
      .eq('user_id', user.id)
      .gte('check_in_at', days[0].toISOString())
      .order('check_in_at')
      .then(({ data }) =>
        setWeek(
          ((data ?? []) as { check_in_at: string; check_out_at: string | null; is_late: boolean }[]).map((r) => ({
            date: isoDate(new Date(r.check_in_at)),
            late: r.is_late,
            in: r.check_in_at,
            out: r.check_out_at,
          })),
        ),
      );
  }, [user, days]);

  const list = q.trim() ? menu.filter((s) => s.label.includes(q.trim())) : favs;
  const todayRec = week.filter((a) => a.date === today).pop();
  const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });

  return (
    <div>
      {/* Orange header */}
      <div className="relative overflow-hidden rounded-b-[32px] pb-24 text-white safe-top lg:rounded-[32px]" style={{ background: 'var(--brand-grad)' }}>
        <div className="pointer-events-none absolute -right-10 -top-10 h-48 w-48 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute -left-12 top-24 h-40 w-40 rounded-full bg-white/[.07]" />

        <div className="relative flex items-center gap-3 px-4 pt-4">
          <label className="flex h-12 flex-1 items-center gap-2 rounded-full bg-white/20 px-4 backdrop-blur-sm focus-within:bg-white/30">
            <Search size={20} className="shrink-0" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="ค้นหาเมนู"
              aria-label="ค้นหาเมนู"
              className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[16px] text-white placeholder:text-white/80 outline-none focus:ring-0"
            />
            {q && (
              <button onClick={() => setQ('')} aria-label="ล้างคำค้นหา" className="grid h-8 w-8 place-items-center">
                <X size={18} />
              </button>
            )}
          </label>
          <button onClick={() => go('me')} aria-label="บัญชีของฉัน" className="h-12 w-12 shrink-0 overflow-hidden rounded-full bg-white/25 ring-2 ring-white/60">
            {profile?.avatar_url ? (
              <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" />
            ) : (
              <span className="grid h-full w-full place-items-center text-lg font-bold">{(profile?.full_name ?? '?').charAt(0)}</span>
            )}
          </button>
        </div>

        <div className="relative mt-6 grid grid-cols-3 px-2">
          {quick.map((s) => (
            <motion.button whileTap={{ scale: 0.94 }} key={s.key} onClick={() => go(s.key)} className="flex min-h-[88px] flex-col items-center gap-2 px-1">
              <span className="grid h-12 w-12 place-items-center">
                <s.icon size={34} strokeWidth={1.7} />
              </span>
              <span className="whitespace-pre-line text-center text-[14px] font-medium leading-tight">{s.label}</span>
            </motion.button>
          ))}
        </div>
      </div>

      {/* My salary so far this month, hidden until the owner taps the eye */}
      <div className="relative z-10 -mt-[72px] px-4">
        <SalaryCard onOpen={() => go('salary')} />
        <div className="mt-3 space-y-3"><Notices /><MissingReminder /></div>
      </div>

      <div className="lg:mt-2 lg:grid lg:grid-cols-[1.35fr_1fr] lg:items-start lg:gap-5">
      {/* Favourite shortcuts */}
      <section className="mt-6 px-4 lg:m-card lg:mt-4 lg:p-5">
        <div className="mb-1 flex items-center justify-between">
          <h2 className="text-[17px] font-bold text-[var(--ink)]">{q ? `ผลการค้นหา "${q}"` : 'รายการโปรด'}</h2>
          {!q && <button onClick={() => go('services')} className="min-h-[40px] px-1 text-sm font-semibold text-[var(--link)]">แก้ไข</button>}
        </div>
        {list.length === 0 && q ? (
          <p className="py-8 text-center text-[var(--ink-3)]">ไม่พบเมนูที่ค้นหา</p>
        ) : (
          <div className="grid grid-cols-4 gap-y-2 sm:grid-cols-8 lg:grid-cols-4">
            {list.map((s, i) => (
              <motion.button
                key={s.key}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.015 }}
                whileTap={{ scale: 0.92 }}
                onClick={() => go(s.key)}
                className="flex min-h-[92px] flex-col items-center gap-2 rounded-2xl px-1 pt-2"
              >
                <span className="grid h-[52px] w-[52px] place-items-center rounded-2xl" style={{ background: `${s.tint}14`, color: s.tint }}>
                  <s.icon size={26} strokeWidth={1.9} />
                </span>
                <span className="line-clamp-2 text-center text-[13px] leading-tight text-[var(--ink-2)]">{s.label}</span>
              </motion.button>
            ))}
            {!q && (
              <motion.button whileTap={{ scale: 0.92 }} onClick={() => go('services')} className="flex min-h-[92px] flex-col items-center gap-2 rounded-2xl px-1 pt-2">
                <span className="grid h-[52px] w-[52px] grid-cols-2 place-items-center gap-1 p-2.5" aria-hidden>
                  <span className="h-[13px] w-[13px] rounded-full border-2 border-[var(--link)]" />
                  <span className="h-[13px] w-[13px] rounded-full border-2 border-[var(--ink-3)]" />
                  <span className="h-[13px] w-[13px] rounded-full border-2 border-[var(--ink-3)]" />
                  <span className="h-[13px] w-[13px] rounded-[4px]" style={{ background: 'var(--brand)' }} />
                </span>
                <span className="text-center text-[13px] leading-tight text-[var(--ink-2)]">ดูทั้งหมด</span>
              </motion.button>
            )}
          </div>
        )}
      </section>

      {/* Daily check-in card */}
      {!q && (
        <section className="mt-5 px-4 lg:mt-4 lg:px-0">
          <div className="m-card overflow-hidden">
            <div className="flex items-center gap-3 bg-[var(--brand-50)] px-4 py-4">
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-white text-[var(--brand)] shadow-sm">
                <Fingerprint size={26} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[17px] font-bold text-[var(--ink)]">เช็คอินทุกวัน</p>
                <p className="truncate text-sm text-[var(--ink-2)]">
                  {todayRec?.out ? `เลิกงานแล้ว ${hhmm(todayRec.out)}` : todayRec ? `เข้างานแล้ว ${hhmm(todayRec.in)}` : 'วันนี้ยังไม่ได้เช็คอิน'}
                </p>
              </div>
              <button onClick={() => go('checkin')} className="m-btn shrink-0 px-5">
                {todayRec && !todayRec.out ? 'เช็คเอาท์' : 'เช็คอิน'}
              </button>
            </div>
            <div className="grid grid-cols-7 px-2 py-4">
              {days.map((d, i) => {
                const rec = week.find((a) => a.date === isoDate(d));
                const isToday = isoDate(d) === today;
                return (
                  <div key={i} className="flex flex-col items-center gap-1">
                    <span
                      className={`num grid h-9 w-9 place-items-center rounded-full text-sm font-bold ${
                        rec
                          ? rec.late
                            ? 'bg-amber-100 text-amber-600'
                            : 'bg-green-100 text-[var(--success)]'
                          : isToday
                            ? 'text-[var(--brand)] ring-2 ring-[var(--brand)]'
                            : 'bg-[var(--bg)] text-[var(--ink-3)]'
                      }`}
                    >
                      {d.getDate()}
                    </span>
                    <span className={`text-xs ${isToday ? 'font-bold text-[var(--brand)]' : 'text-[var(--ink-2)]'}`}>{DAY[i]}</span>
                  </div>
                );
              })}
            </div>
            <button
              onClick={() => {
                setHash('att-history');
                go('attendance');
              }}
              className="flex min-h-[48px] w-full items-center justify-between border-t border-[var(--line)] px-4 text-sm"
            >
              <span className="text-[var(--ink-2)]">เขียว = ตรงเวลา · เหลือง = สาย</span>
              <span className="flex items-center gap-1 font-semibold text-[var(--link)]">
                ประวัติ <ChevronRight size={16} />
              </span>
            </button>
          </div>
        </section>
      )}
      </div>
    </div>
  );
}
