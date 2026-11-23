import { useState } from 'react';
import { ChevronRight, BadgeCheck, Users, UserRound, History, Receipt, Wallet, Settings, LogOut, Moon, SlidersHorizontal, Palette, Check } from 'lucide-react';
import { motion } from 'framer-motion';
import { useAuth } from '@/lib/auth';
import { useTheme, THEME_PRESETS } from '@/lib/theme';
import { useNav } from '@/components/mobile/Layout';
import { MenuGroup, MenuRow, Sheet } from '@/components/mobile/ui';
import { AccountSwitcher } from '@/components/mobile/AccountSwitcher';
import { setHash } from '@/lib/hash';

const maskPhone = (p: string | null) => (p && p.length >= 6 ? `${p.slice(0, 2)}*-***-${p.slice(-4)}` : p || '-');

export function MePage() {
  const { profile, roles, branches, access, signOut } = useAuth();
  const { theme, toggleTheme, preferences, setPreference } = useTheme();
  const [colorOpen, setColorOpen] = useState(false);
  const preset = THEME_PRESETS.find((p) => p.name === preferences.themePreset) ?? THEME_PRESETS[0];
  const { go } = useNav();
  const [confirm, setConfirm] = useState(false);
  const [switching, setSwitching] = useState(false);
  if (!profile) return null;

  const branch = branches.find((b) => b.id === profile.default_branch_id);
  const openAttendance = (tab: string) => {
    setHash(`att-${tab}`);
    go('attendance');
  };

  return (
    <div className="safe-top">
      <header className="flex items-start gap-4 bg-[var(--surface)] px-4 pb-6 pt-6">
        <button onClick={() => go('my_profile')} aria-label="แก้ไขโปรไฟล์" className="h-20 w-20 shrink-0 overflow-hidden rounded-full bg-[var(--brand-50)]">
          {profile.avatar_url ? (
            <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="grid h-full w-full place-items-center text-3xl font-bold text-[var(--brand)]">{(profile.full_name || '?').charAt(0)}</span>
          )}
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <p className="flex-1 truncate text-[19px] font-bold text-[var(--ink)]">{profile.full_name || 'ไม่ระบุชื่อ'}</p>
            <button onClick={() => go('my_profile')} className="flex min-h-[32px] shrink-0 items-center text-[15px] font-medium text-[var(--link)]">
              ดูโปรไฟล์ <ChevronRight size={18} />
            </button>
          </div>
          <p className="num mt-0.5 text-[15px] text-[var(--ink-2)]">{maskPhone(profile.phone)}</p>
          <span className="mt-2 inline-flex max-w-full items-center gap-1.5 rounded-xl bg-blue-500/10 px-3 py-1.5 text-sm font-semibold text-[var(--link)]">
            <BadgeCheck size={16} className="shrink-0" />
            <span className="truncate">
              {roles.map((r) => r.name).join(', ') || profile.position || 'พนักงาน'}
              {branch ? ` · ${branch.name}` : ''}
            </span>
          </span>
        </div>
      </header>

      <div className="space-y-5 px-4 pt-5">
        <MenuGroup title="บัญชีของฉัน">
          <MenuRow icon={UserRound} label="ดูโปรไฟล์" onClick={() => go('my_profile')} />
          {access.salary !== 'none' && <MenuRow icon={Wallet} label="เงินเดือน" onClick={() => go('salary')} />}
        </MenuGroup>

        <MenuGroup title="ประวัติ">
          <MenuRow icon={History} label="ประวัติเช็คอิน" onClick={() => openAttendance('history')} />
          <MenuRow icon={Receipt} label="ประวัติการบันทึกยอดขาย" onClick={() => go('sales-history')} />
        </MenuGroup>

        <MenuGroup title="การตั้งค่า">
          <MenuRow icon={Settings} label="ตั้งค่าบัญชีและรหัสผ่าน" onClick={() => go('my_profile')} />
          <MenuRow icon={Moon} label="โหมดมืด" hint={theme === 'dark' ? 'เปิด' : 'ปิด'} onClick={toggleTheme} />
          <MenuRow icon={Palette} label="สีธีม" hint={preset.label} onClick={() => setColorOpen(true)} />
          {access.system_settings !== 'none' && <MenuRow icon={SlidersHorizontal} label="ตั้งค่าระบบ" onClick={() => go('system_settings')} />}
        </MenuGroup>

        <MenuGroup>
          <MenuRow icon={Users} label="สลับบัญชี / เพิ่มบัญชี" onClick={() => setSwitching(true)} />
          <MenuRow icon={LogOut} label="ออกจากระบบ" onClick={() => setConfirm(true)} />
        </MenuGroup>
      </div>

      <Sheet open={colorOpen} onClose={() => setColorOpen(false)} title="เลือกสีธีม">
        <p className="-mt-2 mb-4 text-sm text-[var(--ink-2)]">ปุ่ม แถบ และกราฟหลักของทั้งเว็บจะเปลี่ยนตามสีที่เลือก</p>
        {(['main', 'extra'] as const).map((g) => (
          <div key={g} className="mb-4">
            <p className="mb-2 text-sm font-semibold text-[var(--ink-3)]">{g === 'main' ? 'สีหลัก' : 'สีอื่นๆ'}</p>
            <div className={`grid gap-2 ${g === 'main' ? 'grid-cols-3' : 'grid-cols-5'}`}>
              {THEME_PRESETS.filter((p) => p.group === g).map((p) => {
                const on = p.name === preset.name;
                return (
                  <motion.button
                    key={p.name}
                    whileTap={{ scale: 0.92 }}
                    onClick={() => setPreference('themePreset', p.name)}
                    aria-pressed={on}
                    aria-label={`สี${p.label}`}
                    className={`flex flex-col items-center gap-1.5 rounded-2xl p-2 transition ${on ? 'bg-[var(--bg)]' : ''}`}
                  >
                    <span
                      className={`grid place-items-center rounded-full text-white shadow-md ring-offset-2 ring-offset-[var(--surface)] transition ${g === 'main' ? 'h-14 w-14' : 'h-11 w-11'} ${on ? 'ring-2 ring-[var(--ink)]' : ''}`}
                      style={{ background: `linear-gradient(160deg, ${p.color}cc, ${p.color})` }}
                    >
                      {on && <Check size={g === 'main' ? 24 : 18} />}
                    </span>
                    <span className="text-xs font-medium text-[var(--ink-2)]">{p.label}</span>
                  </motion.button>
                );
              })}
            </div>
          </div>
        ))}
      </Sheet>

      <AccountSwitcher open={switching} onClose={() => setSwitching(false)} />
      <Sheet open={confirm} onClose={() => setConfirm(false)} title="ออกจากระบบ?">
        <p className="text-[var(--ink-2)]">บัญชีนี้จะถูกเอาออกจากรายการสลับบัญชีในเครื่องนี้ ครั้งหน้าต้องใส่อีเมลและรหัสผ่านใหม่ · ถ้าแค่อยากเปลี่ยนคน ใช้ "สลับบัญชี" แทน</p>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <button onClick={() => setConfirm(false)} className="m-btn m-btn-ghost">ยกเลิก</button>
          <button onClick={() => signOut()} className="m-btn m-btn-danger">ออกจากระบบ</button>
        </div>
      </Sheet>
    </div>
  );
}
