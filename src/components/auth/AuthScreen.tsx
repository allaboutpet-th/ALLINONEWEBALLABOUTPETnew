import { useState, type FormEvent } from 'react';
import { AlertCircle, ArrowLeft, Eye, EyeOff, LockKeyhole, Mail, User } from 'lucide-react';
import { supabase, REMEMBER_KEY } from '@/lib/supabase';

const NEW_SITE = 'https://allaboutpet-th.bolt.host';
/** shown only on the old address, so everyone who opens the old link is told where to go */
const MOVED = typeof window !== 'undefined' && !/bolt\.host$|localhost|127\.0\.0\.1/.test(window.location.hostname);

export function AuthScreen() {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'signup') {
        const { error: signUpError } = await supabase.auth.signUp({ email, password, options: { data: { full_name: fullName } } });
        if (signUpError) throw signUpError;
      } else {
        localStorage.setItem(REMEMBER_KEY, remember ? 'local' : 'session');
        const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
        if (signInError) throw signInError;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Something went wrong';
      const m = message.toLowerCase();
      setError(
        m.includes('invalid login') ? 'อีเมลหรือรหัสผ่านไม่ถูกต้อง'
        : m.includes('already registered') ? 'อีเมลนี้ลงทะเบียนแล้ว'
        : m.includes('not confirmed') ? 'ยังไม่ได้ยืนยันอีเมล — เปิดอีเมลแล้วกดลิงก์ยืนยัน หรือให้ผู้ดูแลยืนยันให้'
        : m.includes('restricted') || m.includes('egress') || m.includes('quota') ? 'ระบบฐานข้อมูลถูกระงับชั่วคราว (โควตาข้อมูลของ Supabase เต็ม) — แจ้งเจ้าของระบบให้อัปเกรดแพ็กเกจ Supabase'
        : m.includes('rate limit') || m.includes('too many') || m.includes('security purposes') ? 'ลองบ่อยเกินไป รอสักครู่แล้วลองใหม่'
        : m.includes('banned') || m.includes('disabled') ? 'บัญชีนี้ถูกระงับ ติดต่อผู้ดูแล'
        : m.includes('fetch') || m.includes('network') || m.includes('timeout') || m.includes('load failed') ? 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ — ตรวจอินเทอร์เน็ต หรือฐานข้อมูลอาจหยุดทำงานชั่วคราว'
        : `เกิดข้อผิดพลาด: ${message}`,
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-[100dvh] flex-col overflow-hidden" style={{ background: 'var(--brand-grad)' }}>
      <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/10" />
      <div className="pointer-events-none absolute -left-20 top-40 h-52 w-52 rounded-full bg-white/10" />

      <div className="safe-top relative flex flex-1 flex-col items-center justify-center px-6 pb-10 pt-12 text-white">
        <div className="grid h-24 w-24 animate-fade-in-up place-items-center rounded-[28px] bg-white shadow-[0_12px_30px_rgba(0,0,0,.15)]">
          <img src="/all-about-pet-logo-transparent.png" alt="" className="h-20 w-20 object-contain" />
        </div>
        <h1 className="mt-4 text-[26px] font-extrabold tracking-tight">All About Pet</h1>
        <p className="text-[15px] text-white/85">ระบบพนักงาน</p>
      </div>

      <main className="relative mx-auto w-full max-w-md animate-fade-in-up rounded-t-[32px] bg-[var(--surface)] px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-7 text-[var(--ink)] sm:mb-10 sm:rounded-[32px]">
        <div className="mb-6 flex items-center gap-2">
          {mode === 'signup' && (
            <button type="button" onClick={() => { setMode('signin'); setError(null); }} aria-label="กลับ" className="-ml-2 grid h-11 w-11 place-items-center rounded-full active:bg-black/5">
              <ArrowLeft size={22} />
            </button>
          )}
          <div>
            <h2 className="text-[22px] font-bold">{mode === 'signin' ? 'เข้าสู่ระบบ' : 'สมัครสมาชิก'}</h2>
            <p className="text-sm text-[var(--ink-2)]">{mode === 'signin' ? 'ใช้อีเมลและรหัสผ่านของคุณ' : 'สร้างบัญชีพนักงานใหม่ (รอผู้ดูแลอนุมัติ)'}</p>
          </div>
        </div>

        {MOVED && (
          <a href={NEW_SITE} className="mb-4 block rounded-2xl bg-amber-100 p-3.5 text-sm text-amber-900 ring-1 ring-amber-300">
            <b className="block text-[15px]">📢 ระบบย้ายไปใช้ลิงก์ใหม่แล้ว</b>
            กรุณาเปลี่ยนมาเข้าที่ <u className="font-bold">{NEW_SITE.replace('https://', '')}</u> (แตะที่นี่) แล้วบันทึกลิงก์ใหม่แทนลิงก์เดิม ใช้อีเมลและรหัสผ่านเดิม
          </a>
        )}
        {error && (
          <p role="alert" className="mb-4 flex items-start gap-2 rounded-2xl bg-red-50 p-3 text-sm text-[var(--danger)]">
            <AlertCircle size={18} className="mt-0.5 shrink-0" /> {error}
          </p>
        )}

        <form onSubmit={onSubmit} className="space-y-4">
          {mode === 'signup' && (
            <Field label="ชื่อ-นามสกุล" icon={User}>
              <input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} required autoComplete="name" className="m-input !pl-12" placeholder="ชื่อ นามสกุล" />
            </Field>
          )}
          <Field label="อีเมล" icon={Mail}>
            <input type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required className="m-input !pl-12" placeholder="you@example.com" />
          </Field>
          <Field label="รหัสผ่าน" icon={LockKeyhole}>
            <input
              type={showPassword ? 'text' : 'password'}
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              className="m-input !pl-12 !pr-12"
              placeholder="อย่างน้อย 6 ตัวอักษร"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
              className="absolute right-1 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center text-[var(--ink-3)]"
            >
              {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
            </button>
          </Field>

          {mode === 'signin' && (
            <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-5 w-5 rounded border-[var(--line)] text-[var(--brand)] focus:ring-[var(--brand)]/30" />
              <span className="text-sm text-[var(--ink-2)]">จดจำการเข้าสู่ระบบ</span>
            </label>
          )}

          <button type="submit" disabled={loading} className="m-btn h-[52px] w-full text-[17px]">
            {loading ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" /> : mode === 'signin' ? 'เข้าสู่ระบบ' : 'สมัครสมาชิก'}
          </button>
        </form>

        {mode === 'signin' && (
          <p className="mt-6 text-center text-sm text-[var(--ink-2)]">
            ยังไม่มีบัญชี?{' '}
            <button type="button" onClick={() => { setMode('signup'); setError(null); }} className="min-h-[44px] font-bold text-[var(--brand)]">
              สมัครสมาชิก
            </button>
          </p>
        )}
      </main>
    </div>
  );
}

function Field({ label, icon: Icon, children }: { label: string; icon: typeof Mail; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold text-[var(--ink-2)]">{label}</span>
      <span className="relative block">
        <Icon size={20} className="pointer-events-none absolute left-4 top-1/2 z-10 -translate-y-1/2 text-[var(--ink-3)]" />
        {children}
      </span>
    </label>
  );
}
