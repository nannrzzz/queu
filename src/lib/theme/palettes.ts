export interface PaletteColors { primary: string; accent1: string; accent2: string }
export interface Palette { id: string; name: string; premium: boolean; light: PaletteColors; dark: PaletteColors }

// Popular schemes. Convention mirrors the intent tokens: light = ~600 shade, dark = ~400 shade.
export const PALETTES: Palette[] = [
  { id: 'ocean',    name: 'Ocean',    premium: false, light: { primary: '#2563EB', accent1: '#0D9488', accent2: '#0891B2' }, dark: { primary: '#60A5FA', accent1: '#2DD4BF', accent2: '#22D3EE' } },
  { id: 'forest',   name: 'Forest',   premium: true,  light: { primary: '#059669', accent1: '#65A30D', accent2: '#0D9488' }, dark: { primary: '#34D399', accent1: '#A3E635', accent2: '#2DD4BF' } },
  { id: 'sunset',   name: 'Sunset',   premium: true,  light: { primary: '#EA580C', accent1: '#D97706', accent2: '#E11D48' }, dark: { primary: '#FB923C', accent1: '#FBBF24', accent2: '#FB7185' } },
  { id: 'grape',    name: 'Grape',    premium: true,  light: { primary: '#7C3AED', accent1: '#C026D3', accent2: '#4F46E5' }, dark: { primary: '#A78BFA', accent1: '#E879F9', accent2: '#818CF8' } },
  { id: 'midnight', name: 'Midnight', premium: true,  light: { primary: '#4F46E5', accent1: '#2563EB', accent2: '#7C3AED' }, dark: { primary: '#818CF8', accent1: '#60A5FA', accent2: '#A78BFA' } },
  { id: 'slate',    name: 'Slate',    premium: true,  light: { primary: '#475569', accent1: '#0891B2', accent2: '#E11D48' }, dark: { primary: '#94A3B8', accent1: '#22D3EE', accent2: '#FB7185' } },
];

export function getPalette(id: string | null | undefined): Palette | undefined {
  return id ? PALETTES.find((p) => p.id === id) : undefined;
}
