import { useState } from 'react';
import { HORIZONS, horizonToIsoDate, isoToHorizonKey, type HorizonKey } from '@/lib/horizons';

interface HorizonPickerProps {
  value: string; // ISO date or 'No due date' or ''
  onChange: (isoDate: string) => void; // always returns ISO or ''
}

export function HorizonPicker({ value, onChange }: HorizonPickerProps) {
  const currentKey = isoToHorizonKey(value || null);
  const [showDateInput, setShowDateInput] = useState(currentKey === 'custom');
  const [customDate, setCustomDate] = useState(
    currentKey === 'custom' && value && value !== 'No due date' ? value : ''
  );

  const handleSelect = (key: HorizonKey) => {
    if (key === 'custom') {
      setShowDateInput(true);
      return;
    }
    if (key === 'none') {
      setShowDateInput(false);
      onChange('');
      return;
    }
    setShowDateInput(false);
    const iso = horizonToIsoDate(key);
    onChange(iso ?? '');
  };

  const handleCustomDate = (e: React.ChangeEvent<HTMLInputElement>) => {
    setCustomDate(e.target.value);
    onChange(e.target.value);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {HORIZONS.map((h) => {
          const isActive =
            h.key === currentKey ||
            (h.key === 'custom' && showDateInput);
          const customLabel = (() => {
            if (h.key !== 'custom') return h.label;
            if (currentKey !== 'custom' || !value || !/^\d{4}-\d{2}-\d{2}/.test(value)) return h.label;
            const d = new Date(`${value}T12:00:00Z`);
            return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
          })();
          return (
            <button
              key={h.key}
              type="button"
              onClick={() => handleSelect(h.key)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                isActive
                  ? 'bg-primary text-primary-foreground border-primary'
                : 'bg-card text-muted-foreground border-border hover:border-border/80 hover:bg-accent'
              }`}
            >
              {customLabel}
            </button>
          );
        })}
      </div>
      {showDateInput && (
        <input
          type="date"
          value={customDate}
          onChange={handleCustomDate}
          className="w-full text-sm border border-border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary bg-background text-foreground"
        />
      )}
    </div>
  );
}
