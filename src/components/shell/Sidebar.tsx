import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme';
import type { ModuleKey } from '@/lib/types';
import { BookOpen, MoreHorizontal, Plus, Mail, ChevronRight } from 'lucide-react';
import * as Icons from 'lucide-react';

interface SidebarProps {
  activeModule: ModuleKey | null;
  onNavigate: (key: ModuleKey) => void;
  onOpenGuide?: () => void;
}

const CATEGORY_ORDER = ['overview', 'finance', 'stock', 'channels', 'team', 'tools'];

export function Sidebar({ activeModule, onNavigate, onOpenGuide }: SidebarProps) {
  const { modules, access, profile } = useAuth();
  const { preferences, accentColor } = useTheme();

  const collapsed = preferences.sidebarCollapsed;
  const sidebarStyle = preferences.sidebarStyle;
  const collapseMode = preferences.sidebarCollapseMode;

  const visibleModules = modules.filter(
    (m) =>
      access[m.key] !== 'none' &&
      !(m.category === 'tools' && m.key === 'system_settings') &&
      m.key !== 'store_evaluation',
  );

  const grouped = CATEGORY_ORDER.map((cat) => ({
    category: cat,
    items: visibleModules.filter((m) => m.category === cat),
  })).filter((g) => g.items.length > 0);

  const dashboardItems = grouped
    .filter((g) => ['overview', 'finance', 'stock'].includes(g.category))
    .flatMap((g) => g.items);
  const pageItems = grouped
    .filter((g) => ['channels', 'team', 'tools'].includes(g.category))
    .flatMap((g) => g.items);

  // Width: full or icon-only
  const isIconOnly = collapsed && collapseMode === 'icon';
  const width = isIconOnly ? 'w-[68px]' : 'w-[245px]';

  // Style classes
  const styleClasses: Record<string, string> = {
    sidebar: 'border-r border-surface-100 dark:border-surface-800',
    inset: 'm-3 rounded-2xl border border-surface-100 dark:border-surface-800',
    floating: 'm-3 rounded-2xl border border-surface-100 shadow-lg dark:border-surface-700 dark:shadow-black/30',
  };

  const renderNavItem = (item: (typeof dashboardItems)[number]) => {
    const isActive = item.key === activeModule;
    const Icon = (Icons as unknown as Record<string, Icons.LucideIcon>)[item.icon] ?? Icons.Circle;

    return (
      <button
        key={item.id}
        onClick={() => onNavigate(item.key)}
        title={isIconOnly ? item.name : undefined}
        className={`group flex w-full items-center gap-2.5 rounded-full px-3 py-2 text-sm transition ${
          isIconOnly ? 'justify-center' : ''
        } ${
          isActive
            ? 'font-medium text-white'
            : 'text-surface-600 hover:bg-surface-100/60 hover:text-primary-900 dark:text-surface-400 dark:hover:bg-surface-800/60 dark:hover:text-primary-50'
        }`}
        style={isActive ? { backgroundColor: accentColor } : undefined}
      >
        <Icon className="h-[18px] w-[18px] shrink-0" />
        {!isIconOnly && <span className="truncate">{item.name}</span>}
        {!isIconOnly && access[item.key] === 'view' && (
          <span className="ml-auto font-mono text-[10px] text-surface-400">ดู</span>
        )}
      </button>
    );
  };

  return (
    <aside
      className={`fixed left-0 top-0 z-30 hidden h-full flex-col bg-white dark:bg-[#191716] ${width} ${styleClasses[sidebarStyle] ?? styleClasses.sidebar} transition-all duration-200 md:flex`}
    >
      {/* Logo + app name */}
      <div className={`flex items-center gap-2.5 px-5 py-4 ${isIconOnly ? 'justify-center px-0' : ''}`}>
        <div
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
          style={{ backgroundColor: accentColor }}
        >
          <img
            src="/all-about-pet-logo-transparent.png"
            alt="All About Pet"
            className="h-5 w-5 object-contain"
            style={{ filter: 'brightness(0) invert(1)' }}
          />
        </div>
        {!isIconOnly && (
          <span className="font-display text-base font-bold text-primary-900 dark:text-primary-50">All About Pet</span>
        )}
      </div>

      {/* Quick Create button */}
      {!isIconOnly && (
        <div className="flex items-center gap-2 px-4 pb-2">
          <button
            className="flex flex-1 items-center justify-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-white transition"
            style={{ backgroundColor: accentColor }}
          >
            <Plus className="h-4 w-4" />
            Quick Create
          </button>
          <button
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-surface-200 text-surface-500 transition hover:bg-surface-100 dark:border-surface-700 dark:text-surface-400 dark:hover:bg-surface-800"
            aria-label="Mail"
          >
            <Mail className="h-4 w-4" />
          </button>
        </div>
      )}
      {isIconOnly && (
        <div className="flex justify-center px-2 pb-2">
          <button
            className="flex h-9 w-9 items-center justify-center rounded-full text-white transition"
            style={{ backgroundColor: accentColor }}
            aria-label="Quick Create"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Navigation */}
      <nav className="flex flex-1 flex-col gap-4 overflow-y-auto px-3 pb-4 pt-2">
        {dashboardItems.length > 0 && (
          <div>
            {!isIconOnly && (
              <p className="mb-1 px-3 font-mono text-[10px] uppercase tracking-wider text-surface-400">Dashboards</p>
            )}
            <div className="flex flex-col gap-0.5">
              {dashboardItems.map(renderNavItem)}
            </div>
          </div>
        )}
        {pageItems.length > 0 && (
          <div>
            {!isIconOnly && (
              <p className="mb-1 px-3 font-mono text-[10px] uppercase tracking-wider text-surface-400">Pages</p>
            )}
            <div className="flex flex-col gap-0.5">
              {pageItems.map(renderNavItem)}
            </div>
          </div>
        )}
        {!isIconOnly && (
          <div>
            <p className="mb-1 px-3 font-mono text-[10px] uppercase tracking-wider text-surface-400">Help</p>
            <button
              onClick={onOpenGuide}
              className="flex w-full items-center gap-2.5 rounded-full px-3 py-2 text-sm text-surface-600 transition hover:bg-surface-100/60 hover:text-primary-900 dark:text-surface-400 dark:hover:bg-surface-800/60 dark:hover:text-primary-50"
            >
              <BookOpen className="h-[18px] w-[18px] shrink-0" />
              <span>คู่มือการใช้งาน</span>
            </button>
          </div>
        )}
        {isIconOnly && (
          <button
            onClick={onOpenGuide}
            title="คู่มือการใช้งาน"
            className="flex w-full items-center justify-center rounded-full px-3 py-2 text-sm text-surface-600 transition hover:bg-surface-100/60 hover:text-primary-900 dark:text-surface-400 dark:hover:bg-surface-800/60 dark:hover:text-primary-50"
          >
            <BookOpen className="h-[18px] w-[18px] shrink-0" />
          </button>
        )}
      </nav>

      {/* User profile footer */}
      <div className="border-t border-surface-100 px-3 py-3 dark:border-surface-800">
        <button
          onClick={() => onNavigate('my_profile' as ModuleKey)}
          className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 transition hover:bg-surface-100/60 dark:hover:bg-surface-800/60 ${isIconOnly ? 'justify-center px-0' : ''}`}
        >
          {profile?.avatar_url ? (
            <img src={profile.avatar_url} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" />
          ) : (
            <div
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-display text-xs font-medium text-white"
              style={{ backgroundColor: accentColor }}
            >
              {(profile?.full_name ?? 'A').charAt(0)}
            </div>
          )}
          {!isIconOnly && (
            <div className="min-w-0 flex-1 text-left">
              <p className="truncate text-sm font-medium text-primary-900 dark:text-primary-50">{profile?.full_name ?? 'ผู้ใช้งาน'}</p>
              <p className="truncate text-xs text-surface-400">{profile?.email ?? ''}</p>
            </div>
          )}
          {!isIconOnly && <MoreHorizontal className="h-4 w-4 shrink-0 text-surface-400" />}
        </button>
      </div>
    </aside>
  );
}
