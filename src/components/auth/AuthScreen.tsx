import { useState, type FormEvent } from 'react';
import { ArrowUpRight, Check, LockKeyhole, Mail, Sparkles } from 'lucide-react';
import { supabase, REMEMBER_KEY } from '@/lib/supabase';
import { LogoPlaceholder } from '@/components/ui';

export function AuthScreen() {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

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
      setError(message.toLowerCase().includes('invalid login') ? 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' : message.toLowerCase().includes('already registered') ? 'อีเมลนี้ลงทะเบียนแล้ว' : 'เกิดข้อผิดพลาด กรุณาลองอีกครั้ง');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-shell relative min-h-screen overflow-hidden bg-[#f5f3ef] text-primary-900 dark:bg-[#11100f] dark:text-[#f4ede8]">
      <div className="auth-grid absolute inset-0 opacity-50" />
      <div className="auth-orbit auth-orbit-one absolute" />
      <div className="auth-orbit auth-orbit-two absolute" />
      <div className="relative mx-auto grid min-h-screen w-full max-w-[1440px] items-center gap-12 px-6 py-10 lg:grid-cols-[1fr_480px] lg:px-16 lg:py-14">
        <section className="auth-intro hidden min-h-[680px] flex-col justify-between lg:flex">
          <div className="flex items-center gap-3"><LogoPlaceholder size={42} className="auth-logo" /><span className="font-mono text-[11px] uppercase tracking-[0.28em] text-primary-900/60">A / A / P</span></div>
          <div className="max-w-2xl pb-8">
            <p className="mb-7 flex items-center gap-2 font-mono text-xs uppercase tracking-[0.24em] text-secondary-600"><Sparkles className="h-4 w-4" /> The operating system for your pet business</p>
            <h1 className="font-display text-6xl font-semibold leading-[0.98] tracking-[-0.04em] text-primary-900 xl:text-8xl">Make every<br /><span className="text-[#ff806e]">tail wag.</span></h1>
            <p className="mt-8 max-w-md text-base leading-7 text-primary-900/55">พื้นที่เดียวสำหรับทีมที่ดูแลทุกความสัมพันธ์ ทุกสาขา และทุกช่วงเวลาที่สำคัญ</p>
            <div className="mt-10 flex items-center gap-6 text-sm text-primary-900/65"><span className="flex items-center gap-2"><Check className="h-4 w-4 text-secondary-600" /> Live operations</span><span className="flex items-center gap-2"><Check className="h-4 w-4 text-secondary-600" /> One clear view</span></div>
          </div>
          <div className="flex items-end justify-between border-t border-primary-900/10 pt-5 font-mono text-[10px] uppercase tracking-[0.2em] text-primary-900/35"><span>Bangkok / Thailand</span><span>Est. 2024</span></div>
        </section>
        <main className="auth-card w-full animate-fade-in-up rounded-[28px] border border-surface-200 bg-white/80 p-6 shadow-[0_24px_80px_rgba(82,42,56,0.12)] backdrop-blur-2xl dark:border-[#403934] dark:bg-[#24201e]/90 dark:shadow-[0_24px_80px_rgba(0,0,0,0.35)] sm:p-9">
          <div className="mb-8 flex items-center gap-3 lg:hidden"><LogoPlaceholder size={42} className="auth-logo" /><div><p className="font-display text-lg font-semibold dark:text-[#f4ede8]">All About Pet</p><p className="font-mono text-[9px] uppercase tracking-[0.2em] text-primary-900/45 dark:text-[#b6aaa2]">Business OS</p></div></div>
          <div className="mb-8"><p className="mb-3 font-mono text-[10px] uppercase tracking-[0.24em] text-secondary-600">Welcome back / 01</p><h2 className="font-display text-3xl font-semibold tracking-[-0.03em] text-primary-900 dark:text-[#f4ede8]">เข้าสู่พื้นที่ของคุณ</h2><p className="mt-2 text-sm text-primary-900/45 dark:text-[#b6aaa2]">จัดการธุรกิจให้ลื่นไหล เริ่มจากตรงนี้</p></div>
          <div className="mb-7 flex border-b border-primary-900/10">
            <button type="button" onClick={() => setMode('signin')} className={`relative flex-1 pb-3 text-left text-sm font-medium transition ${mode === 'signin' ? 'text-primary-900 dark:text-[#f4ede8] after:absolute after:bottom-[-1px] after:left-0 after:right-0 after:h-0.5 after:bg-[#ff806e]' : 'text-primary-900/35 dark:text-[#b6aaa2]/60'}`}>เข้าสู่ระบบ</button>
            <button type="button" onClick={() => setMode('signup')} className={`relative flex-1 pb-3 text-left text-sm font-medium transition ${mode === 'signup' ? 'text-primary-900 dark:text-[#f4ede8] after:absolute after:bottom-[-1px] after:left-0 after:right-0 after:h-0.5 after:bg-[#ff806e]' : 'text-primary-900/35 dark:text-[#b6aaa2]/60'}`}>สมัครใหม่</button>
          </div>
          <form onSubmit={onSubmit} className="space-y-4">
            {mode === 'signup' && <div><label className="auth-label mb-2 block">ชื่อ-นามสกุล</label><input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} required className="auth-input" placeholder="ชื่อของคุณ" /></div>}
            <div><label className="auth-label mb-2 block"><Mail className="mr-1.5 inline h-3 w-3" /> อีเมล</label><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className="auth-input" placeholder="you@example.com" /></div>
            <div><label className="auth-label mb-2 block"><LockKeyhole className="mr-1.5 inline h-3 w-3" /> รหัสผ่าน</label><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} className="auth-input" placeholder="อย่างน้อย 6 ตัวอักษร" /></div>
            {error && <p className="rounded-xl border border-[#ff806e]/40 bg-[#ff806e]/10 px-4 py-3 text-sm text-[#b64c40]">{error}</p>}
            {mode === 'signin' && (
              <label className="flex cursor-pointer items-center gap-2.5 pt-1">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="h-4 w-4 rounded border-surface-300 text-[#ff806e] focus:ring-[#ff806e]/30"
                />
                <span className="text-sm text-primary-900/55 dark:text-[#b6aaa2]">จดจำการเข้าสู่ระบบ</span>
              </label>
            )}
            <button type="submit" disabled={loading} className="auth-submit group w-full"><span>{loading ? 'กำลังเชื่อมต่อ...' : mode === 'signin' ? 'เข้าสู่ระบบ' : 'สมัครสมาชิก'}</span><ArrowUpRight className="h-5 w-5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" /></button>
          </form>
          <p className="mt-7 text-center font-mono text-[10px] leading-5 text-primary-900/35 dark:text-[#b6aaa2]/70">ผู้ใช้แรกที่สมัครจะได้รับสิทธิ์ Owner อัตโนมัติ / Your workspace starts here</p>
        </main>
      </div>
    </div>
  );
}