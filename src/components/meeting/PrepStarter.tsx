import { HelpCircle, FileText, Paperclip, CheckSquare } from 'lucide-react';
import { Card } from '../ui/card';
import { track } from '../../lib/posthog';

type PrepStarterProps = {
  onPickType: (type: 'question' | 'note' | 'action') => void;
  onPickFile: () => void;
};

type TileType = 'question' | 'note' | 'file' | 'action';

const TILES: Array<{
  type: TileType;
  label: string;
  description: string;
  icon: typeof HelpCircle;
}> = [
  { type: 'question', label: 'Question', description: 'Things the meeting should answer', icon: HelpCircle },
  { type: 'note', label: 'Note', description: 'Context or talking points', icon: FileText },
  { type: 'file', label: 'File', description: 'Attach a document', icon: Paperclip },
  { type: 'action', label: 'Action Item', description: 'Tasks coming out of this', icon: CheckSquare },
];

export function PrepStarter({ onPickType, onPickFile }: PrepStarterProps) {
  const handleTilePick = (type: TileType) => {
    track('prep_starter_tile_clicked', { type });
    if (type === 'file') {
      onPickFile();
      return;
    }
    onPickType(type);
  };

  return (
    <div className="mx-auto w-full max-w-2xl">
      <Card className="rounded-xl p-6">
        <div className="text-center mb-5">
          <h2 className="text-lg font-semibold text-foreground">What do you want to add first?</h2>
          <p className="text-sm text-muted-foreground mt-1">Pick a starting point - you can mix and match later.</p>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 md:gap-3">
          {TILES.map((tile) => {
            const Icon = tile.icon;
            return (
              <button
                key={tile.type}
                type="button"
                onClick={() => handleTilePick(tile.type)}
                className="flex flex-col items-center gap-2 p-4 border rounded-lg hover:bg-muted/30 transition-colors text-center"
              >
                <Icon className="w-6 h-6 text-muted-foreground" />
                <span className="text-sm font-medium text-foreground/80">{tile.label}</span>
                <span className="text-xs text-muted-foreground/60">{tile.description}</span>
              </button>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
