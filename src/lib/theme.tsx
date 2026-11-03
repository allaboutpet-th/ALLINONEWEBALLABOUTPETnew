import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';

type ThemeMode = 'light' | 'dark' | 'system';
type ResolvedTheme = 'light' | 'dark';

type PageLayout = 'centered' | 'full';
type NavbarBehavior = 'sticky' | 'scroll';
type SidebarStyle = 'inset' | 'sidebar' | 'floating';
type SidebarCollapseMode = 'icon' | 'offcanvas';

export interface ThemePreset {
  name: string;
  label: string;
  /** 'main' = the shop's headline colours; 'extra' = additional choices. */
  group: 'main' | 'extra';
  color: string;
  colorDark: string;
}

// Old stored names (Soft Pop, Ocean Blue…) still resolve, so saved preferences keep working.
export const THEME_PRESETS: ThemePreset[] = [
  { name: 'Soft Pop', label: 'ส้ม', group: 'main', color: '#FF6A13', colorDark: '#FF7A2E' },
  { name: 'Rose', label: 'ชมพู', group: 'main', color: '#E8488B', colorDark: '#F06AA2' },
  { name: 'Honey', label: 'เหลืองทอง', group: 'main', color: '#E0920B', colorDark: '#F2A81D' },
  { name: 'Ocean Blue', label: 'ฟ้า', group: 'extra', color: '#2F7CF6', colorDark: '#4A8EF8' },
  { name: 'Forest Green', label: 'เขียว', group: 'extra', color: '#12A150', colorDark: '#22B862' },
  { name: 'Midnight', label: 'ม่วง', group: 'extra', color: '#7C5CFC', colorDark: '#8F75FD' },
  { name: 'Cherry', label: 'แดง', group: 'extra', color: '#E5383B', colorDark: '#EE5255' },
  { name: 'Teal', label: 'เขียวน้ำทะเล', group: 'extra', color: '#0FA3B1', colorDark: '#20B8C6' },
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
    applyBrand(root, color, theme === 'dark');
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

/* ---- brand colour tokens ---- */
const hexRgb = (hex: string) => {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const rgbStr = (c: number[]) => c.join(' ');
const hexStr = (c: number[]) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;

/** Writes --brand*, the gradient and the tailwind primary-50…700 channels for one base colour. */
export function applyBrand(root: HTMLElement, base: string, dark: boolean) {
  const c = hexRgb(base);
  const W = [255, 255, 255];
  const K = [0, 0, 0];
  const page = [18, 17, 16];
  const steps: Record<string, number[]> = {
    '50': dark ? mix(page, c, 0.22) : mix(W, c, 0.08),
    '100': dark ? mix(page, c, 0.32) : mix(W, c, 0.16),
    '200': mix(W, c, 0.32),
    '300': mix(W, c, 0.55),
    '400': mix(W, c, 0.78),
    '500': c,
    '600': mix(c, K, 0.1),
    '700': mix(c, K, 0.28),
  };
  for (const [k, v] of Object.entries(steps)) root.style.setProperty(`--p-${k}`, rgbStr(v));
  root.style.setProperty('--brand', base);
  root.style.setProperty('--brand-rgb', rgbStr(c));
  root.style.setProperty('--brand-600', hexStr(steps['600']));
  root.style.setProperty('--brand-50', hexStr(steps['50']));
  // Chart categories: give the slot that looks like the theme colour to orange so no two series match.
  const PALETTE: Record<string, string> = { blue: '#2F7CF6', green: '#12A150', violet: '#8B5CF6', amber: '#E5A50A', pink: '#E8488B', teal: '#0FA3B1', lime: '#84CC16' };
  const hue = (rgb: number[]) => {
    const [r, g, b] = rgb.map((v) => v / 255);
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    if (!d) return 0;
    const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return (h * 60 + 360) % 360;
  };
  const hd = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
  const bh = hue(c);
  const orangeTheme = hd(bh, hue(hexRgb('#FF6A13'))) < 12;
  let nearest = '';
  if (!orangeTheme) {
    let best = 999;
    for (const [k, v] of Object.entries(PALETTE)) {
      const dd = hd(bh, hue(hexRgb(v)));
      if (dd < best) { best = dd; nearest = k; }
    }
    if (best > 25) nearest = '';
  }
  for (const [k, v] of Object.entries(PALETTE)) root.style.setProperty(`--c-${k}`, k === nearest ? '#FF6A13' : v);
  root.style.setProperty('--brand-grad', `linear-gradient(160deg, ${hexStr(mix(c, W, 0.14))} 0%, ${base} 45%, ${hexStr(mix(c, K, 0.08))} 100%)`);
}
