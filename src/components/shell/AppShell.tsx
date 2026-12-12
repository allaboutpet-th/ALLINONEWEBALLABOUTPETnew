import { useState, useRef, useEffect } from 'react';
import {
  Menu, X, Settings, LogOut, Bell, User as UserIcon, Sun, Moon, BookOpen,
  Search, ChevronLeft, Download, MessageSquare, MoreHorizontal,
} from 'lucide-react';
import * as Icons from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme';
import { supabase } from '@/lib/supabase';
import { signOutAndForget } from '@/lib/accounts';
import { BranchSwitcher } from './BranchSwitcher';
import { Sidebar } from './Sidebar';
import { UserGuide } from './UserGuide';
import { PreferencesPanel } from './PreferencesPanel';
import type { ModuleKey, Notification } from '@/lib/types';
import { formatBangkokDateTime } from '@/lib/timezone';

interface AppShellProps {
  activeModule: ModuleKey | null;
  onNavigate: (key: ModuleKey | 'my_profile') => void;
  children: React.ReactNode;
}

const CATEGORY_LABELS: Record<string, string> = {
  overview: 'ภาพรวม',
  finance: 'การเงิน',
  stock: 'สต็อก',
  channels: 'ช่องทางขาย',
  team: 'ทีม',
  tools: 'เครื่องมือ',
};

const CATEGORY_ORDER = ['overview', 'finance', 'stock', 'channels', 'team', 'tools'];

export function AppShell({ activeModule, onNavigate, children }: AppShellProps) {
  const { modules, access, profile } = useAuth();
  const { theme, toggleTheme, preferences, setPreference, accentColor } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  const visibleModules = modules.filter(
    (m) => access[m.key] !== 'none' && !(m.category === 'tools' && m.key === 'system_settings') && m.key !== 'store_evaluation',
  );
  const grouped = CATEGORY_ORDER.map((cat) => ({
    category: cat,
    items: visibleModules.filter((m) => m.category === cat),
  })).filter((g) => g.items.length > 0);

  const handleLogout = async () => {
    await signOutAndForget();
  };

  // Sidebar visibility logic
  const sidebarHidden = preferences.sidebarCollapsed && preferences.sidebarCollapseMode === 'offcanvas';

  // Compute left padding based on sidebar state
  const sidebarPadding = sidebarHidden ? 'md:pl-0' : preferences.sidebarCollapsed && preferences.sidebarCollapseMode === 'icon' ? 'md:pl-[68px]' : 'md:pl-[245px]';

  // Adjust padding for sidebar style (inset/floating have margins)
  const sidebarStylePadding = preferences.sidebarStyle === 'inset' || preferences.sidebarStyle === 'floating'
    ? sidebarHidden ? 'md:pl-0' : 'md:pl-[261px]'
    : sidebarPadding;

  // Navbar behavior
  const headerClass = preferences.navbarBehavior === 'sticky'
    ? 'sticky top-0'
    : 'relative';

  // Page layout
  // The stock page wants the whole width (wide card grid, company tabs), whatever the layout preference says.
  const mainClass = preferences.pageLayout === 'centered' && activeModule !== 'stock'
    ? 'mx-auto max-w-[1280px]'
    : '';

  return (
    <div className="min-h-screen bg-white dark:bg-[#11100f]">
      {!sidebarHidden && <Sidebar activeModule={activeModule} onNavigate={onNavigate} onOpenGuide={() => setGuideOpen(true)} />}
      <UserGuide open={guideOpen} onClose={() => setGuideOpen(false)} />

      {/* Mobile sidebar overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <div className="absolute left-0 top-0 flex h-full w-72 max-w-[85vw] flex-col animate-fade-in-up bg-white dark:bg-surface-900">
            <div className="flex items-center justify-between p-4">
              <span className="font-display text-lg text-primary-900 dark:text-primary-50">เมนู</span>
              <button onClick={() => setMobileOpen(false)} className="rounded-lg p-2 text-surface-500 hover:bg-surface-100 dark:hover:bg-surface-800">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 pb-4">
              {grouped.map((group) => (
                <div key={group.category} className="mb-4">
                  <p className="mb-1.5 px-3 font-mono text-[10px] uppercase tracking-wider text-surface-400">
                    {CATEGORY_LABELS[group.category]}
                  </p>
                  {group.items.map((m) => {
                    const Icon = (Icons as unknown as Record<string, Icons.LucideIcon>)[m.icon] ?? Icons.Circle;
                    const isActive = m.key === activeModule;
                    return (
                      <button
                        key={m.id}
                        onClick={() => {
                          onNavigate(m.key);
                          setMobileOpen(false);
                        }}
                        className={`flex w-full items-center gap-3 rounded-full px-3 py-2.5 text-sm transition ${
                          isActive ? 'font-medium text-white' : 'text-surface-600 hover:bg-surface-100/60 dark:text-surface-400 dark:hover:bg-surface-800'
                        }`}
                        style={isActive ? { backgroundColor: accentColor } : undefined}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{m.name}</span>
                        {access[m.key] === 'view' && (
                          <span className="ml-auto font-mono text-[10px] text-surface-400">ดู</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>

            <div className="border-t border-surface-100 p-4 dark:border-surface-800">
              <button
                onClick={() => {
                  onNavigate('my_profile');
                  setMobileOpen(false);
                }}
                className="mb-3 flex w-full items-center gap-3 rounded-lg bg-surface-soft px-3 py-2.5 transition hover:bg-surface-100 dark:bg-surface-800 dark:hover:bg-surface-700"
              >
                <div
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-display text-sm text-white"
                  style={{ backgroundColor: accentColor }}
                >
                  {(profile?.full_name ?? 'A').charAt(0)}
                </div>
                <div className="min-w-0 text-left">
                  <p className="truncate text-sm font-medium text-primary-900 dark:text-primary-50">{profile?.full_name ?? 'ผู้ใช้งาน'}</p>
                  <p className="truncate font-mono text-[10px] text-surface-400">โปรไฟล์ของฉัน</p>
                </div>
              </button>

              <button
                onClick={() => { setGuideOpen(true); setMobileOpen(false); }}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-surface-600 transition hover:bg-surface-100/60 dark:text-surface-400 dark:hover:bg-surface-800"
              >
                <BookOpen className="h-4 w-4 shrink-0" />
                <span>คู่มือการใช้งาน</span>
              </button>

              <button
                onClick={() => {
                  onNavigate('system_settings');
                  setMobileOpen(false);
                }}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-surface-600 transition hover:bg-surface-100/60 dark:text-surface-400 dark:hover:bg-surface-800"
              >
                <Settings className="h-4 w-4 shrink-0" />
                <span>ตั้งค่า</span>
              </button>

              <button
                onClick={handleLogout}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-red-500 transition hover:bg-red-50 dark:hover:bg-red-950/30"
              >
                <LogOut className="h-4 w-4 shrink-0" />
                <span>ออกจากระบบ</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main content area */}
      <div className={sidebarStylePadding}>
        {/* Top header */}
        <header className={`${headerClass} z-30 flex h-16 items-center justify-between gap-2 border-b border-surface-100 bg-white px-3 dark:border-surface-800 dark:bg-[#191716] sm:px-4 md:px-6`}>
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="flex items-center gap-2 rounded-lg px-2 py-2 text-sm font-medium text-surface-600 transition hover:bg-surface-100 dark:text-surface-400 dark:hover:bg-surface-800 md:hidden"
              aria-label="เปิดเมนู"
              title="เปิดเมนู"
            >
              <Menu className="h-5 w-5" />
              <span>เมนู</span>
            </button>

            {/* Collapse toggle — desktop only */}
            <button
              onClick={() => setPreference('sidebarCollapsed', !preferences.sidebarCollapsed)}
              className="hidden rounded-lg p-2 text-surface-500 transition hover:bg-surface-100 dark:text-surface-400 dark:hover:bg-surface-800 md:block"
              aria-label="Toggle sidebar"
              title="Toggle sidebar"
            >
              <ChevronLeft className={`h-5 w-5 transition-transform ${preferences.sidebarCollapsed ? 'rotate-180' : ''}`} />
            </button>

            {/* Search bar — desktop */}
            <div className="relative hidden w-full max-w-md md:block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-surface-400" />
              <input
                type="text"
                placeholder="Search..."
                className="w-full rounded-lg border border-surface-200 bg-white py-2 pl-9 pr-12 text-sm text-primary-900 placeholder:text-surface-400 transition focus:border-surface-400 focus:outline-none focus:ring-2 focus:ring-surface-200 dark:border-surface-700 dark:bg-surface-900 dark:text-primary-50 dark:placeholder:text-surface-500 dark:focus:ring-surface-700"
              />
              <kbd className="absolute right-3 top-1/2 -translate-y-1/2 rounded border border-surface-200 bg-surface-50 px-1.5 py-0.5 font-mono text-[10px] text-surface-400 dark:border-surface-700 dark:bg-surface-800">
                ⌘K
              </kbd>
            </div>

            {/* Mobile search icon */}
            <button
              onClick={() => setMobileSearchOpen(true)}
              className="rounded-lg p-2 text-surface-500 transition hover:bg-surface-100 dark:text-surface-400 dark:hover:bg-surface-800 md:hidden"
              aria-label="Search"
            >
              <Search className="h-5 w-5" />
            </button>

            {/* Mobile search overlay */}
            {mobileSearchOpen && (
              <div className="fixed inset-0 z-50 md:hidden">
                <div className="absolute inset-0 bg-black/20" onClick={() => setMobileSearchOpen(false)} />
                <div className="absolute left-0 right-0 top-0 bg-white p-3 dark:bg-surface-900">
                  <div className="flex items-center gap-2">
                    <Search className="h-4 w-4 shrink-0 text-surface-400" />
                    <input
                      type="text"
                      autoFocus
                      placeholder="Search..."
                      className="flex-1 rounded-lg border border-surface-200 bg-white py-2 px-3 text-sm text-primary-900 placeholder:text-surface-400 focus:outline-none dark:border-surface-700 dark:bg-surface-800 dark:text-primary-50"
                    />
                    <button onClick={() => setMobileSearchOpen(false)} className="rounded-lg p-2 text-surface-500">
                      <X className="h-5 w-5" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right side icon buttons */}
          <div className="flex items-center gap-1 sm:gap-2">
            {/* Notifications */}
            <NotificationIconButton
              open={notifOpen}
              onToggle={() => setNotifOpen((v) => !v)}
            />

            {/* Download — hidden on small screens */}
            <IconButton
              icon={<Download className="h-[18px] w-[18px]" />}
              label="ดาวน์โหลด"
              onClick={() => onNavigate('system_settings')}
              className="hidden sm:flex"
            />

            {/* Chat — hidden on small screens */}
            <IconButton
              icon={<MessageSquare className="h-[18px] w-[18px]" />}
              label="แชท"
              onClick={() => {}}
              className="hidden sm:flex"
            />

            {/* Theme toggle */}
            <IconButton
              icon={theme === 'dark' ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
              label={theme === 'dark' ? 'โหมดสว่าง' : 'โหมดมืด'}
              onClick={toggleTheme}
            />

            {/* Help guide — hidden on small screens */}
            <IconButton
              icon={<BookOpen className="h-[18px] w-[18px]" />}
              label="คู่มือการใช้งาน"
              onClick={() => setGuideOpen(true)}
              className="hidden sm:flex"
            />

            {/* Preferences (gear) — opens dropdown panel */}
            <div className="relative">
              <button
                onClick={() => setPrefsOpen((v) => !v)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-white transition"
                style={{ backgroundColor: accentColor }}
                aria-label="Preferences"
                title="Preferences"
              >
                <Settings className="h-[18px] w-[18px]" />
              </button>
              <PreferencesPanel open={prefsOpen} onClose={() => setPrefsOpen(false)} />
            </div>

            {/* Profile avatar */}
            <button
              onClick={() => onNavigate('my_profile')}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-display text-xs font-medium text-white transition"
              style={{ backgroundColor: accentColor }}
              aria-label="โปรไฟล์"
            >
              {profile?.avatar_url ? (
                <img src={profile.avatar_url} alt="" className="h-9 w-9 rounded-full object-cover" />
              ) : (
                (profile?.full_name ?? 'A').charAt(0)
              )}
            </button>

            {/* Logout — desktop */}
            <button
              onClick={handleLogout}
              className="hidden h-9 w-9 items-center justify-center rounded-lg text-surface-500 transition hover:bg-red-50 hover:text-red-500 dark:text-surface-400 dark:hover:bg-red-950/30 md:flex"
              aria-label="ออกจากระบบ"
              title="ออกจากระบบ"
            >
              <LogOut className="h-[18px] w-[18px]" />
            </button>

            <div className="hidden lg:block">
              <BranchSwitcher onManageBranches={() => onNavigate('branch_management')} />
            </div>
          </div>
        </header>

        {/* Mobile branch switcher */}
        <div className="px-4 py-3 md:hidden">
          <BranchSwitcher />
        </div>

        {/* Page content */}
        <main className={`px-4 py-6 pb-24 dark:text-primary-50 md:px-8 md:py-8 md:pb-8 ${mainClass}`}>
          {children}
        </main>
      </div>

      {/* Mobile bottom navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-surface-200 bg-white/95 backdrop-blur-md dark:border-surface-800 dark:bg-surface-900/95 md:hidden">
        {grouped.map((group) => {
          const Icon = (Icons as unknown as Record<string, Icons.LucideIcon>)[group.items[0].icon] ?? Icons.Circle;
          const isActive = group.items.some((m) => m.key === activeModule);
          return (
            <button
              key={group.category}
              onClick={() => onNavigate(group.items[0].key)}
              className={`flex flex-1 flex-col items-center gap-0.5 py-2 transition ${
                isActive ? 'text-primary-900 dark:text-primary-50' : 'text-surface-400'
              }`}
              aria-label={CATEGORY_LABELS[group.category]}
            >
              <Icon className="h-5 w-5" />
              <span className="font-mono text-[8px]">{CATEGORY_LABELS[group.category]}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

function IconButton({
  icon,
  label,
  onClick,
  className = '',
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex h-9 w-9 items-center justify-center rounded-lg text-surface-500 transition hover:bg-surface-100 dark:text-surface-400 dark:hover:bg-surface-800 ${className}`}
      aria-label={label}
      title={label}
    >
      {icon}
    </button>
  );
}

function NotificationIconButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { user } = useAuth();
  const [items, setItems] = useState<Notification[]>([]);
  const [unread, setUnread] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel('notifications-topbar')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` },
        (payload) => {
          setItems((prev) => [payload.new as Notification, ...prev].slice(0, 30));
          setUnread((u) => u + 1);
        },
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user]);

  useEffect(() => {
    if (!user) return;
    (async () => {
      const { data } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(30);
      if (data) setItems(data as Notification[]);
      const { count } = await supabase
        .from('notifications')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('is_read', false);
      setUnread(count ?? 0);
    })();
  }, [user]);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onToggle();
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [open, onToggle]);

  const markAllRead = async () => {
    if (!user) return;
    await supabase.from('notifications').update({ is_read: true }).eq('user_id', user.id).eq('is_read', false);
    setUnread(0);
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
  };

  const markOneRead = async (id: string) => {
    await supabase.from('notifications').update({ is_read: true }).eq('id', id);
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    setUnread((u) => Math.max(0, u - 1));
  };

  return (
    <div ref={ref} className="relative">
      <button
        onClick={onToggle}
        className="relative flex h-9 w-9 items-center justify-center rounded-lg text-surface-500 transition hover:bg-surface-100 dark:text-surface-400 dark:hover:bg-surface-800"
        aria-label="การแจ้งเตือน"
        title="การแจ้งเตือน"
      >
        <Bell className="h-[18px] w-[18px]" />
        {unread > 0 && (
          <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 font-mono text-[10px] text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-[calc(100vw-2rem)] max-w-80 animate-fade-in-up rounded-xl border border-surface-200 bg-white p-2 shadow-xl dark:border-surface-700 dark:bg-surface-900 sm:w-80">
          <div className="flex items-center justify-between px-3 py-2">
            <span className="text-sm font-semibold text-primary-900 dark:text-primary-50">การแจ้งเตือน</span>
            {unread > 0 && (
              <button onClick={markAllRead} className="font-mono text-xs text-primary-500 hover:underline">
                อ่านทั้งหมด
              </button>
            )}
          </div>
          <div className="max-h-80 overflow-y-auto">
            {items.length === 0 ? (
              <p className="px-3 py-8 text-center text-sm text-surface-400">ไม่มีการแจ้งเตือน</p>
            ) : (
              items.map((n) => (
                <a
                  key={n.id}
                  href={n.link ?? '#'}
                  onClick={() => { if (!n.is_read) markOneRead(n.id); }}
                  className={`block rounded-lg px-3 py-2.5 transition hover:bg-surface-50 dark:hover:bg-surface-800 ${
                    !n.is_read ? 'bg-primary-50/30 dark:bg-primary-900/20' : ''
                  }`}
                >
                  <div className="flex items-start gap-2">
                    {!n.is_read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary-500" />}
                    <div className="flex-1">
                      <p className="text-sm font-medium text-primary-900 dark:text-primary-50">{n.title}</p>
                      {n.body && <p className="mt-0.5 text-xs text-surface-500 dark:text-surface-400">{n.body}</p>}
                      <p className="mt-1 font-mono text-[10px] text-surface-400">{formatBangkokDateTime(n.created_at)}</p>
                    </div>
                  </div>
                </a>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
