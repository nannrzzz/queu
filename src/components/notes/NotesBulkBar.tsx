import { Trash2, X } from 'lucide-react';
import { Button } from '../ui/button';

interface NotesBulkBarProps {
  count: number;
  onDelete: () => void;
  onClear: () => void;
}

export function NotesBulkBar({ count, onDelete, onClear }: NotesBulkBarProps) {
  return (
    <div className="sticky top-[88px] z-20 flex items-center gap-3 px-4 py-3 mb-3 bg-primary/10 border border-primary/20 rounded-lg backdrop-blur">
      <span className="text-sm font-medium text-primary whitespace-nowrap">
        {count} selected
      </span>
      <div className="flex-1 flex items-center justify-end gap-2">
        <Button variant="destructive" size="sm" onClick={onDelete} className="h-8 px-3">
          <Trash2 className="w-3.5 h-3.5 mr-1.5" />Delete
        </Button>
        <Button variant="outline" size="sm" onClick={onClear} className="h-8 px-3">
          <X className="w-3.5 h-3.5 mr-1.5" />Clear
        </Button>
      </div>
    </div>
  );
}
