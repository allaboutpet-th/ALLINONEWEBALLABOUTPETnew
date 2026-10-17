import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';

type ThemeMode = 'light' | 'dark' | 'system';
type ResolvedTheme = 'light' | 'dark';

type PageLayout = 'centered' | 'full';
type NavbarBehavior = 'sticky' | 'scroll';
type SidebarStyle = 'inset' | 'sidebar' | 'floating';
type SidebarCollapseMode = 'icon' | 'offcanvas';

export interface ThemePreset {
  name: string;
  color: string;
  colorDark: string;
}

export const THEME_PRESETS: ThemePreset[] = [
  { name: 'Soft Pop', color: '#F97316', colorDark: '#FB923C' },
  { name: 'Ocean Blue', color: '#3B82F6', colorDark: '#60A5FA' },
  { name: 'Forest Green', color: '#10B981', colorDark: '#34D399' },
  { name: 'Midnight', color: '#6C5CE7', colorDark: '#7C6DF7' },
  { name: 'Rose', color: '#EC4899', colorDark: '#F472B6' },
];

export const AVAILABLE_FONTS = ['Noto Sans Thai', 'Inter', 'IBM Plex Sans Thai', 'Sarabun'];

interface Preferences {
  themeMode: ThemeMode;
  themePreset: string;
  font: string;
  pageLayout: PageLayout;
  navbarBehavior: NavbarBehavior;
  sidebarStyle: SidebarStyle;
  sidebarCollapseMode: SidebarCollapseMode;
  sidebarCollapsed: boolean;
}

interface ThemeContextValue {
  theme: ResolvedTheme;
  themeMode: ThemeMode;
  setThemeMode: (m: ThemeMode) => void;
  toggleTheme: () => void;
  setTheme: (t: ResolvedTheme) => void;
  preferences: Preferences;
  setPreference: <K extends keyof Preferences>(key: K, value: Preferences[K]) => void;
  restoreDefaults: () => void;
  accentColor: string;
}

const DEFAULT_PREFERENCES: Preferences = {
  themeMode: 'system',
  themePreset: 'Soft Pop',
  font: 'Noto Sans Thai',
  pageLayout: 'centered',
  navbarBehavior: 'sticky',
  sidebarStyle: 'sidebar',
  sidebarCollapseMode: 'icon',
  sidebarCollapsed: false,
};

const STORAGE_KEY = 'aap-theme';
const PREFS_KEY = 'aap-preferences';

function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function getInitialThemeMode(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored === 'dark' || stored === 'light' || stored === 'system') return stored;
  return 'system';
}

function getInitialPreferences(): Preferences {
  if (typeof window === 'undefined') return DEFAULT_PREFERENCES;
  try {
    const stored = localStorage.getItem(PREFS_KEY);
    if (stored) return { ...DEFAULT_PREFERENCES, ...JSON.parse(stored) };
  } catch {
    // ignore
  }
  return DEFAULT_PREFERENCES;
}

function resolveTheme(mode: ThemeMode): ResolvedTheme {
  return mode === 'system' ? getSystemTheme() : mode;
}

function getPresetColor(name: string, resolved: ResolvedTheme): string {
  const preset = THEME_PRESETS.find((p) => p.name === name) ?? THEME_PRESETS[0];
  return resolved === 'dark' ? preset.colorDark : preset.color;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState<Preferences>(getInitialPreferences);
  const [themeMode, setThemeModeState] = useState<ThemeMode>(() => getInitialThemeMode());
  const [theme, setResolvedTheme] = useState<ResolvedTheme>(() => resolveTheme(getInitialThemeMode()));

  const accentColor = getPresetColor(preferences.themePreset, theme);

  // Apply theme class + accent CSS variables to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const color = getPresetColor(preferences.themePreset, theme);
    root.style.setProperty('--app-accent', color);
    root.style.setProperty('--app-accent-hover', shadeColor(color, -15));
    root.style.setProperty('--app-accent-light', shadeColor(color, 40));
  }, [theme, preferences.themePreset]);

  // Listen for system theme changes when in system mode
  useEffect(() => {
    if (themeMode !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => setResolvedTheme(getSystemTheme());
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [themeMode]);

  // Persist theme mode + resolve
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, themeMode);
    setResolvedTheme(resolveTheme(themeMode));
  }, [themeMode]);

  // Persist preferences
  useEffect(() => {
    localStorage.setItem(PREFS_KEY, JSON.stringify(preferences));
  }, [preferences]);

  // Apply font to document
  useEffect(() => {
    document.documentElement.style.fontFamily = `"${preferences.font}", "Noto Sans", sans-serif`;
  }, [preferences.font]);

  const setThemeMode = useCallback((m: ThemeMode) => setThemeModeState(m), []);
  const setTheme = useCallback((t: ResolvedTheme) => {
    setThemeModeState(t);
  }, []);
  const toggleTheme = useCallback(() => {
    setThemeModeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const setPreference = useCallback(<K extends keyof Preferences>(key: K, value: Preferences[K]) => {
    if (key === 'themeMode') {
      setThemeModeState(value as ThemeMode);
    }
    setPreferences((prev) => ({ ...prev, [key]: value }));
  }, []);

  const restoreDefaults = useCallback(() => {
    setPreferences(DEFAULT_PREFERENCES);
    setThemeModeState(DEFAULT_PREFERENCES.themeMode);
  }, []);

  return (
    <ThemeContext.Provider
      value={{ theme, themeMode, setThemeMode, toggleTheme, setTheme, preferences, setPreference, restoreDefaults, accentColor }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

function shadeColor(hex: string, percent: number): string {
  const num = parseInt(hex.replace('#', ''), 16);
  const r = Math.min(255, Math.max(0, (num >> 16) + Math.round((percent / 100) * 255)));
  const g = Math.min(255, Math.max(0, ((num >> 8) & 0xff) + Math.round((percent / 100) * 255)));
  const b = Math.min(255, Math.max(0, (num & 0xff) + Math.round((percent / 100) * 255)));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}

export type { ThemeMode, ResolvedTheme, Preferences, PageLayout, NavbarBehavior, SidebarStyle, SidebarCollapseMode };
