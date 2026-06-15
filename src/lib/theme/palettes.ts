export interface PaletteColors { primary: string; accent1: string; accent2: string; neutral?: string }
export interface Palette { id: string; name: string; premium: boolean; light: PaletteColors; dark: PaletteColors }
export interface CustomPalette { light: PaletteColors; dark: PaletteColors }

// Popular schemes. Convention mirrors the intent tokens: light = ~600 shade, dark = ~400 shade.
export const PALETTES: Palette[] = [
  { id: 'ocean',    name: 'Ocean',    premium: false, light: { primary: '#2563EB', accent1: '#0D9488', accent2: '#0891B2' }, dark: { primary: '#60A5FA', accent1: '#2DD4BF', accent2: '#22D3EE' } },
  { id: 'forest',   name: 'Forest',   premium: true,  light: { primary: '#059669', accent1: '#65A30D', accent2: '#0D9488' }, dark: { primary: '#34D399', accent1: '#A3E635', accent2: '#2DD4BF' } },
  { id: 'sunset',   name: 'Sunset',   premium: true,  light: { primary: '#EA580C', accent1: '#D97706', accent2: '#E11D48' }, dark: { primary: '#FB923C', accent1: '#FBBF24', accent2: '#FB7185' } },
  { id: 'grape',    name: 'Grape',    premium: true,  light: { primary: '#7C3AED', accent1: '#C026D3', accent2: '#4F46E5' }, dark: { primary: '#A78BFA', accent1: '#E879F9', accent2: '#818CF8' } },
  { id: 'midnight', name: 'Midnight', premium: true,  light: { primary: '#4F46E5', accent1: '#2563EB', accent2: '#7C3AED' }, dark: { primary: '#818CF8', accent1: '#60A5FA', accent2: '#A78BFA' } },
  { id: 'slate',    name: 'Slate',    premium: true,  light: { primary: '#475569', accent1: '#0891B2', accent2: '#E11D48' }, dark: { primary: '#94A3B8', accent1: '#22D3EE', accent2: '#FB7185' } },
];

export const DEFAULT_CUSTOM: CustomPalette = {
  light: { primary: '#7C3AED', accent1: '#4F46E5', accent2: '#9333EA', neutral: '#FFFFFF' },
  dark: { primary: '#A78BFA', accent1: '#818CF8', accent2: '#C084FC', neutral: '#131316' },
};

export function customToPalette(custom: CustomPalette): Palette {
  return { id: 'custom', name: 'Custom', premium: true, light: custom.light, dark: custom.dark };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function normalizeHex(hex: string): string {
  const value = hex.trim();
  if (/^#[\da-fA-F]{6}$/.test(value)) return value.toLowerCase();
  if (/^#[\da-fA-F]{3}$/.test(value)) {
    const [r, g, b] = value.slice(1).split('');
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return '#000000';
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const normalized = normalizeHex(hex);
  const int = Number.parseInt(normalized.slice(1), 16);
  return {
    r: (int >> 16) & 255,
    g: (int >> 8) & 255,
    b: int & 255,
  };
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const l = (max + min) / 2;

  if (delta === 0) {
    return { h: 0, s: 0, l };
  }

  const s = delta / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (max === rn) h = ((gn - bn) / delta) % 6;
  else if (max === gn) h = (bn - rn) / delta + 2;
  else h = (rn - gn) / delta + 4;
  h *= 60;
  if (h < 0) h += 360;

  return { h, s, l };
}

function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  if (s === 0) {
    const gray = Math.round(l * 255);
    return { r: gray, g: gray, b: gray };
  }

  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;

  if (h < 60) [r1, g1, b1] = [c, x, 0];
  else if (h < 120) [r1, g1, b1] = [x, c, 0];
  else if (h < 180) [r1, g1, b1] = [0, c, x];
  else if (h < 240) [r1, g1, b1] = [0, x, c];
  else if (h < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];

  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (value: number) => clamp(Math.round(value), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/** Derive a dark-mode hex from a light-mode hex by raising lightness (HSL). */
export function deriveDark(hex: string): string {
  const { r, g, b } = hexToRgb(hex);
  const hsl = rgbToHsl(r, g, b);
  const nextL = clamp(hsl.l + 0.16, 0, 0.9);
  const dark = hslToRgb(hsl.h, hsl.s, nextL);
  return rgbToHex(dark.r, dark.g, dark.b);
}

export function getPalette(id: string | null | undefined): Palette | undefined {
  return id ? PALETTES.find((p) => p.id === id) : undefined;
}
