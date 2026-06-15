import type { CSSProperties } from 'react';
import type { Palette } from './theme/palettes';

export interface WorkspaceColorOption {
  label: string;
  value: string;
}

export const WORKSPACE_COLORS: WorkspaceColorOption[] = [
  // Blues
  { label: 'Sky',        value: 'bg-sky-400' },
  { label: 'Blue',       value: 'bg-blue-500' },
  { label: 'Blue Dark',  value: 'bg-blue-700' },
  // Purples
  { label: 'Violet',     value: 'bg-violet-500' },
  { label: 'Purple',     value: 'bg-purple-500' },
  { label: 'Indigo',     value: 'bg-indigo-500' },
  // Pinks / Reds
  { label: 'Pink',       value: 'bg-pink-500' },
  { label: 'Rose',       value: 'bg-rose-500' },
  { label: 'Red',        value: 'bg-red-500' },
  // Warm
  { label: 'Orange',     value: 'bg-orange-500' },
  { label: 'Amber',      value: 'bg-amber-500' },
  { label: 'Yellow',     value: 'bg-yellow-400' },
  // Greens
  { label: 'Lime',       value: 'bg-lime-500' },
  { label: 'Green',      value: 'bg-green-500' },
  { label: 'Emerald',    value: 'bg-emerald-500' },
  { label: 'Teal',       value: 'bg-teal-500' },
  { label: 'Cyan',       value: 'bg-cyan-500' },
  // Neutrals
  { label: 'Slate',      value: 'bg-slate-500' },
  { label: 'Gray',       value: 'bg-gray-500' },
  { label: 'Zinc',       value: 'bg-zinc-700' },
];

/** Handles both Tailwind bg-* classes and raw hex strings */
export function colorProps(color: string): { className: string; style?: CSSProperties } {
  if (color.startsWith('#')) return { className: '', style: { backgroundColor: color } };
  return { className: color, style: undefined };
}

export const tailwindToHex: Record<string, string> = {
  'bg-sky-400': '#38bdf8', 'bg-blue-500': '#3b82f6', 'bg-blue-700': '#1d4ed8',
  'bg-violet-500': '#8b5cf6', 'bg-purple-500': '#a855f7', 'bg-indigo-500': '#6366f1',
  'bg-pink-500': '#ec4899', 'bg-rose-500': '#f43f5e', 'bg-red-500': '#ef4444',
  'bg-orange-500': '#f97316', 'bg-amber-500': '#f59e0b', 'bg-yellow-400': '#facc15',
  'bg-lime-500': '#84cc16', 'bg-green-500': '#22c55e', 'bg-emerald-500': '#10b981',
  'bg-teal-500': '#14b8a6', 'bg-cyan-500': '#06b6d4',
  'bg-slate-500': '#64748b', 'bg-gray-500': '#6b7280', 'bg-zinc-700': '#3f3f46',
};

export function tailwindClassToHex(value: string): string | null {
  if (value.startsWith('#')) return value;
  return tailwindToHex[value] ?? null;
}

/**
 * Apply or clear the workspace accent on the document root.
 * Pass a hex string to enable, or null to clear. Sets the --workspace-primary
 * CSS var AND toggles the `ws-accent` class that globals.css keys on. Keeping
 * both in sync in one place avoids the var/class drifting apart.
 */
export function setWorkspaceAccent(hex: string | null): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (hex) {
    root.style.setProperty('--workspace-primary', hex);
    root.classList.add('ws-accent');
  } else {
    root.style.removeProperty('--workspace-primary');
    root.classList.remove('ws-accent');
  }
}

/** Apply a palette by setting mode-specific CSS vars + toggling .ws-palette. null clears (default brand look). */
export function applyPalette(palette: Palette | null): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const vars = [
    '--ws-primary-light',
    '--ws-primary-dark',
    '--ws-accent1-light',
    '--ws-accent1-dark',
    '--ws-accent2-light',
    '--ws-accent2-dark',
    '--ws-neutral-light',
    '--ws-neutral-dark',
  ];
  if (!palette) {
    vars.forEach((v) => root.style.removeProperty(v));
    root.classList.remove('ws-palette');
    root.classList.remove('ws-accent'); // retire legacy accent when palette system is in control
    return;
  }
  root.style.setProperty('--ws-primary-light', palette.light.primary);
  root.style.setProperty('--ws-primary-dark', palette.dark.primary);
  root.style.setProperty('--ws-accent1-light', palette.light.accent1);
  root.style.setProperty('--ws-accent1-dark', palette.dark.accent1);
  root.style.setProperty('--ws-accent2-light', palette.light.accent2);
  root.style.setProperty('--ws-accent2-dark', palette.dark.accent2);
  if (palette.light.neutral) root.style.setProperty('--ws-neutral-light', palette.light.neutral);
  else root.style.removeProperty('--ws-neutral-light');
  if (palette.dark.neutral) root.style.setProperty('--ws-neutral-dark', palette.dark.neutral);
  else root.style.removeProperty('--ws-neutral-dark');
  root.classList.remove('ws-accent');
  root.classList.add('ws-palette');
}
