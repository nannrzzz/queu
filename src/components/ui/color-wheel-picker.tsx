/**
 * ColorWheelPicker
 *
 * Combines:
 *  - A grid of preset Tailwind swatches
 *  - An expandable HexColorPicker (react-colorful) for full custom color
 *  - A hex text input for manual entry
 *
 * Value is always either a Tailwind bg-* class string or a #rrggbb hex string.
 */
import { useState } from 'react';
import { HexColorPicker } from 'react-colorful';
import { colorOptions, colorProps } from '@/components/WorkspaceSwitcher';
import { tailwindClassToHex } from '@/lib/colors';
import { Pipette } from 'lucide-react';

interface ColorWheelPickerProps {
  value: string;
  onChange: (v: string) => void;
}

function toHex(value: string): string {
  return tailwindClassToHex(value) ?? '#3b82f6';
}

export function ColorWheelPicker({ value, onChange }: ColorWheelPickerProps) {
  const [wheelOpen, setWheelOpen] = useState(false);
  // Hex value for the wheel — derived from current value
  const hexValue = toHex(value);

  const handleWheel = (hex: string) => {
    onChange(hex);
  };

  const handleHexInput = (raw: string) => {
    const v = raw.trim();
    if (v === '') { onChange('bg-blue-500'); return; }
    if (/^#[0-9a-fA-F]{6}$/.test(v)) onChange(v);
    else if (/^#[0-9a-fA-F]{0,6}$/.test(v)) onChange(v); // partial — keep typing
  };

  return (
    <div className="space-y-3">
      {/* Preset swatches */}
      <div className="flex flex-wrap gap-2">
        {colorOptions.map((c) => (
          <button
            key={c.value}
            className={`w-7 h-7 ${c.value} rounded-full border-2 transition-transform hover:scale-110 ${
              value === c.value
                ? 'border-foreground scale-110 ring-2 ring-foreground/20'
                : 'border-transparent'
            }`}
            onClick={() => { onChange(c.value); setWheelOpen(false); }}
            title={c.label}
          />
        ))}
      </div>

      {/* Custom color row */}
      <div className="flex items-center gap-2">
        {/* Current color preview */}
        <div
          className={`w-8 h-8 rounded-full border-2 flex-shrink-0 transition-all ${
            colorProps(value).className
          } ${value === hexValue && !colorOptions.find(c => c.value === value) ? 'border-foreground ring-2 ring-foreground/20' : 'border-border'}`}
          style={colorProps(value).style}
        />
        {/* Hex input */}
        <input
          type="text"
          placeholder="#4f46e5"
          maxLength={7}
          className="flex-1 h-8 text-xs px-2 rounded-md border border-border bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary/30 font-mono"
          value={value.startsWith('#') ? value : (tailwindClassToHex(value) ?? '')}
          onChange={(e) => handleHexInput(e.target.value)}
        />
        {/* Wheel toggle */}
        <button
          onClick={() => setWheelOpen((o) => !o)}
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors ${
            wheelOpen
              ? 'bg-primary text-primary-foreground border-primary'
              : 'bg-muted text-muted-foreground border-border hover:bg-muted/70'
          }`}
          title="Open color wheel"
        >
          <Pipette className="w-3.5 h-3.5" />
          {wheelOpen ? 'Close' : 'Custom'}
        </button>
      </div>

      {/* Color wheel — expandable */}
      {wheelOpen && (
        <div className="rounded-xl border border-border p-3 bg-card space-y-3">
          <HexColorPicker
            color={hexValue}
            onChange={handleWheel}
            style={{ width: '100%', height: '180px' }}
          />
          <p className="text-xs text-muted-foreground/60 text-center">
            Drag to pick any color
          </p>
        </div>
      )}
    </div>
  );
}
