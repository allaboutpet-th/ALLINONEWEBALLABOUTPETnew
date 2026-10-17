import { useEffect, useRef, useState, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { Settings, Check, Sun, Moon, Monitor, AlignCenter, Maximize, Pin, ArrowDownUp, PanelLeft, PanelLeftOpen, PanelRight, X, ChevronDown, type LucideIcon } from 'lucide-react';
import { useTheme, THEME_PRESETS, AVAILABLE_FONTS, type ThemeMode, type PageLayout, type NavbarBehavior, type SidebarStyle, type SidebarCollapseMode } from '@/lib/theme';

interface PreferencesPanelProps {
  open: boolean;
  onClose: () => void;
}

export function PreferencesPanel({ open, onClose }: PreferencesPanelProps) {
  const { preferences, setPreference, restoreDefaults, themeMode } = useTheme();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <>
      {/* Mobile backdrop */}
      <div className="fixed inset-0 z-40 bg-black/30 md:hidden" onClick={onClose} />

      {/* Panel: bottom sheet on mobile, dropdown on desktop */}
      <div
        className="fixed bottom-0 left-0 right-0 z-50 max-h-[85vh] overflow-y-auto animate-fade-in-up rounded-t-2xl border border-surface-200 bg-white p-5 shadow-xl dark:border-surface-700 dark:bg-surface-900 md:absolute md:bottom-auto md:left-auto md:right-0 md:top-full md:mt-2 md:max-h-[80vh] md:w-80 md:rounded-xl md:rounded-t-xl"
        role="dialog"
        aria-label="Preferences"
      >
        {/* Mobile drag handle */}
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-surface-200 dark:bg-surface-700 md:hidden" />

        {/* Header */}
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface-100 dark:bg-surface-800">
              <Settings className="h-4 w-4 text-surface-600 dark:text-surface-300" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-primary-900 dark:text-primary-50">Preferences</h3>
              <p className="text-xs text-surface-500">Customize your dashboard layout preferences.</p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-surface-400 transition hover:bg-surface-100 dark:hover:bg-surface-800 md:hidden">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-5">
          {/* Theme Preset */}
          <PrefRow label="Theme Preset">
            <SelectDropdown
              value={preferences.themePreset}
              options={THEME_PRESETS.map((p) => ({ label: p.name, color: p.color }))}
              onChange={(v) => setPreference('themePreset', v)}
            />
          </PrefRow>

          {/* Fonts */}
          <PrefRow label="Fonts">
            <SelectDropdown
              value={preferences.font}
              options={AVAILABLE_FONTS.map((f) => ({ label: f }))}
              onChange={(v) => setPreference('font', v)}
            />
          </PrefRow>

          {/* Theme Mode */}
          <PrefRow label="Theme Mode">
            <SegmentedControl<ThemeMode>
              value={themeMode}
              options={[
                { value: 'light', label: 'Light', icon: Sun },
                { value: 'dark', label: 'Dark', icon: Moon },
                { value: 'system', label: 'System', icon: Monitor },
              ]}
              onChange={(v) => setPreference('themeMode', v)}
            />
          </PrefRow>

          {/* Page Layout */}
          <PrefRow label="Page Layout">
            <SegmentedControl<PageLayout>
              value={preferences.pageLayout}
              options={[
                { value: 'centered', label: 'Centered', icon: AlignCenter },
                { value: 'full', label: 'Full Width', icon: Maximize },
              ]}
              onChange={(v) => setPreference('pageLayout', v)}
            />
          </PrefRow>

          {/* Navbar Behavior */}
          <PrefRow label="Navbar Behavior">
            <SegmentedControl<NavbarBehavior>
              value={preferences.navbarBehavior}
              options={[
                { value: 'sticky', label: 'Sticky', icon: Pin },
                { value: 'scroll', label: 'Scroll', icon: ArrowDownUp },
              ]}
              onChange={(v) => setPreference('navbarBehavior', v)}
            />
          </PrefRow>

          {/* Sidebar Style */}
          <PrefRow label="Sidebar Style">
            <SegmentedControl<SidebarStyle>
              value={preferences.sidebarStyle}
              options={[
                { value: 'inset', label: 'Inset', icon: PanelRight },
                { value: 'sidebar', label: 'Sidebar', icon: PanelLeft },
                { value: 'floating', label: 'Floating', icon: PanelLeftOpen },
              ]}
              onChange={(v) => setPreference('sidebarStyle', v)}
            />
          </PrefRow>

          {/* Sidebar Collapse Mode */}
          <PrefRow label="Sidebar Collapse Mode">
            <SegmentedControl<SidebarCollapseMode>
              value={preferences.sidebarCollapseMode}
              options={[
                { value: 'icon', label: 'Icon', icon: PanelLeft },
                { value: 'offcanvas', label: 'OffCanvas', icon: PanelLeftOpen },
              ]}
              onChange={(v) => setPreference('sidebarCollapseMode', v)}
            />
          </PrefRow>
        </div>

        {/* Restore Defaults */}
        <button
          onClick={restoreDefaults}
          className="mt-5 w-full rounded-lg border border-surface-300 px-3 py-2 text-sm font-medium text-surface-700 transition hover:bg-surface-50 dark:border-surface-600 dark:text-surface-300 dark:hover:bg-surface-800"
        >
          Restore Defaults
        </button>
      </div>
    </>
  );
}

function PrefRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <label className="text-sm font-medium text-surface-700 dark:text-surface-300">{label}</label>
      {children}
    </div>
  );
}

interface SegOption<T> {
  value: T;
  label: string;
  icon?: LucideIcon;
}

function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: SegOption<T>[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1 rounded-lg bg-surface-100 p-0.5 dark:bg-surface-800">
      {options.map((opt) => {
        const Icon = opt.icon;
        const isActive = value === opt.value;
        return (
          <button
            key={opt.value}
            onClick={() => onChange(opt.value)}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
              isActive
                ? 'bg-white text-primary-900 shadow-sm dark:bg-surface-700 dark:text-primary-50'
                : 'text-surface-500 hover:text-surface-700 dark:text-surface-400 dark:hover:text-surface-200'
            }`}
          >
            {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
            <span className="whitespace-nowrap">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function SelectDropdown({
  value,
  options,
  onChange,
}: {
  value: string;
  options: { label: string; color?: string }[];
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number; width: number } | null>(null);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const menuWidth = 200;
    let left = rect.left;
    // Shift left if would overflow right edge
    if (left + menuWidth > window.innerWidth - 8) {
      left = window.innerWidth - menuWidth - 8;
    }
    // Don't go past left edge
    if (left < 8) left = 8;
    setMenuPos({ top: rect.bottom + 4, left, width: Math.max(rect.width, menuWidth) });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (triggerRef.current && !triggerRef.current.contains(e.target as Node)) {
        // Also check if click is inside the portal menu
        const menu = document.getElementById('pref-dropdown-menu');
        if (menu && menu.contains(e.target as Node)) return;
        setOpen(false);
      }
    };
    const onScroll = () => setOpen(false);
    document.addEventListener('mousedown', onClick);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('mousedown', onClick);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);

  const selectedOption = options.find((o) => o.label === value);

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-lg border border-surface-200 bg-white px-3 py-1.5 text-sm text-surface-700 transition hover:border-surface-300 dark:border-surface-600 dark:bg-surface-800 dark:text-surface-300"
      >
        {selectedOption?.color && (
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full"
            style={{ backgroundColor: selectedOption.color }}
          />
        )}
        <span className="truncate">{value}</span>
        <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-surface-400 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && menuPos && createPortal(
        <div
          id="pref-dropdown-menu"
          className="fixed z-[100] animate-fade-in-up rounded-lg border border-surface-200 bg-white p-1 shadow-lg dark:border-surface-600 dark:bg-surface-800"
          style={{ top: menuPos.top, left: menuPos.left, width: menuPos.width }}
        >
          {options.map((opt) => (
            <button
              key={opt.label}
              onClick={() => {
                onChange(opt.label);
                setOpen(false);
              }}
              className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-sm text-surface-700 transition hover:bg-surface-100 dark:text-surface-300 dark:hover:bg-surface-700"
            >
              {opt.color && <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: opt.color }} />}
              <span className="flex-1 text-left">{opt.label}</span>
              {opt.label === value && <Check className="h-3.5 w-3.5 shrink-0 text-surface-500" />}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </div>
  );
}
