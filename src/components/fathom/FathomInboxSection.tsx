import { useMemo, useState } from 'react';
import { Calendar, ChevronRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { useFathomStore } from '@/store/useFathomStore';
import { FathomReconcileModal } from './FathomReconcileModal';

function formatRecordedAt(value: string | null): string {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function FathomInboxSection() {
  const imports = useFathomStore((state) => state.imports);
  const [openImportId, setOpenImportId] = useState<string | null>(null);

  const unreconciled = useMemo(
    () => imports.filter((entry) => entry.status !== 'assigned'),
    [imports]
  );

  if (unreconciled.length === 0) return null;

  return (
    <div className="mb-8">
      <div className="flex items-center justify-between mb-3">
        <div>
          <h2 className="text-lg font-semibold text-foreground">New from Fathom</h2>
          <p className="text-sm text-muted-foreground">
            {unreconciled.length} call{unreconciled.length !== 1 ? 's' : ''} to file
          </p>
        </div>
      </div>

      <div className="space-y-3">
        {unreconciled.map((entry) => (
          <Card
            key={entry.id}
            className="p-4 cursor-pointer hover:bg-muted/30 transition-colors"
            onClick={() => setOpenImportId(entry.id)}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold text-foreground truncate">{entry.title}</p>
                <p className="text-sm text-muted-foreground mt-1 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" />
                  {formatRecordedAt(entry.recorded_at)}
                </p>
                {entry.matched_meeting_title && (
                  <p className="text-xs text-muted-foreground mt-1">matches: {entry.matched_meeting_title}</p>
                )}
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <Badge variant="outline" className="text-xs">
                  {entry.pending_suggestion_count} action item{entry.pending_suggestion_count !== 1 ? 's' : ''}
                </Badge>
                <ChevronRight className="w-4 h-4 text-muted-foreground" />
              </div>
            </div>
          </Card>
        ))}
      </div>

      <FathomReconcileModal importId={openImportId} onClose={() => setOpenImportId(null)} />
    </div>
  );
}
