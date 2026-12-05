import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { useStore } from '@/store/useStore';
import { DEFAULT_THEME, LIGHT_THEME, THEME_PALETTES, themeToneOf } from '@shared/constants';
import type { ThemeMode, ThemePalette, ThemeTone } from '@shared/types';

const QUERY = '(prefers-color-scheme: light)';

/** Palette + tone are stored separately: `data-theme` names the colours,
 *  `data-tone` carries the dark/light semantics (color-scheme, autofill). */
export const THEME_STORAGE_KEY = 'loom-theme';
export const TONE_STORAGE_KEY = 'loom-tone';

function prefersLight(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia(QUERY).matches;
}

export function isThemePalette(value: unknown): value is ThemePalette {
  return typeof value === 'string' && THEME_PALETTES.some((item) => item.id === value);
}

/** Accepts legacy `dark` / `light` values from pre-1.1 databases. */
export function normalizeThemeMode(value: unknown): ThemeMode {
  if (value === 'system') return 'system';
  if (value === 'dark') return DEFAULT_THEME;
  if (value === 'light') return LIGHT_THEME;
  if (isThemePalette(value)) return value;
  return 'system';
}

export function resolvePalette(mode: ThemeMode, light: boolean): ThemePalette {
  if (mode === 'system') return light ? LIGHT_THEME : DEFAULT_THEME;
  return isThemePalette(mode) ? mode : DEFAULT_THEME;
}

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}

function hexToRgb(hex: string): [number, number, number] {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

/** Lightens a colour towards white — used for hover / strong text on accent. */
function lighten([r, g, b]: [number, number, number], amount: number): string {
  const mix = (channel: number) => Math.round(channel + (255 - channel) * amount);
  return `rgb(${mix(r)} ${mix(g)} ${mix(b)})`;
}

/**
 * Applies a user-picked accent on top of the active palette. Only the accent
 * family is overridden — every derived token in theme.css is expressed through
 * `--accent-rgb`, so soft/ring/bubble variants follow for free.
 */
export function applyCustomAccent(hex: string | null | undefined): void {
  const root = document.documentElement;
  const props = ['--accent-rgb', '--accent-color', '--accent-strong'];
  if (!isHexColor(hex)) {
    for (const prop of props) root.style.removeProperty(prop);
    return;
  }
  const rgb = hexToRgb(hex);
  root.style.setProperty('--accent-rgb', rgb.join(' '));
  root.style.setProperty('--accent-color', hex.toLowerCase());
  root.style.setProperty('--accent-strong', lighten(rgb, 0.42));
}

/**
 * Resolves the stored preference onto `<html data-theme / data-tone>` and keeps
 * system mode in sync with OS changes.
 */
export function useTheme() {
  const mode: ThemeMode = normalizeThemeMode(useStore((state) => state.settings.theme));
  const customAccent = useStore((state) => state.settings.customAccent);
  const [systemLight, setSystemLight] = useState<boolean>(prefersLight);

  useEffect(() => {
    const media = window.matchMedia?.(QUERY);
    if (!media) return;
    const onChange = (event: MediaQueryListEvent) => setSystemLight(event.matches);
    setSystemLight(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const palette = resolvePalette(mode, systemLight);
  const tone: ThemeTone = themeToneOf(palette);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = palette;
    root.dataset.tone = tone;
    root.style.colorScheme = tone;
    applyCustomAccent(customAccent);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, palette);
      window.localStorage.setItem(TONE_STORAGE_KEY, tone);
    } catch {
      /* storage can be unavailable in sandboxed previews */
    }
  }, [palette, tone, customAccent]);

  return { mode, palette, tone, isLight: tone === 'light', customAccent };
}

/** Dark ⇄ light toggle. Leaves an explicit "system" preference untouched. */
export function useThemeToggle() {
  const { tone } = useTheme();
  const updateSettings = useStore((state) => state.updateSettings);
  return useCallback(() => {
    // A system preference stays a system preference until the user picks a side.
    void updateSettings({ theme: tone === 'dark' ? LIGHT_THEME : DEFAULT_THEME });
  }, [tone, updateSettings]);
}
