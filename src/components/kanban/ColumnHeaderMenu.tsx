import { useEffect, useState, type SyntheticEvent } from 'react';
import { Check, ChevronLeft, ChevronRight, MoreHorizontal, Pencil, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { useKanbanColumnsStore, useKanbanColumns } from '@/store/useKanbanColumnsStore';
import { useUserStore } from '@/store/useUserStore';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../ui/dropdown-menu';
import { Input } from '../ui/input';

interface ColumnHeaderMenuProps {
  workspaceId: string;
  column: {
    id: string;
    name: string;
    color: string;
    status_key?: string;
    is_default?: boolean;
  };
  index: number;
  total: number;
}

const boardColorOptions = [
  'bg-gray-400', 'bg-blue-400', 'bg-indigo-400', 'bg-purple-400',
  'bg-pink-400', 'bg-red-400', 'bg-orange-400', 'bg-yellow-400',
  'bg-green-400', 'bg-teal-400',
];

export function ColumnHeaderMenu({ workspaceId, column, index, total }: ColumnHeaderMenuProps) {
  const { updateColumn, deleteColumn, reorderColumns } = useKanbanColumnsStore();
  const columns = useKanbanColumns(workspaceId);
  const { user } = useUserStore();

  const [isRenaming, setIsRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState(column.name);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  useEffect(() => {
    setNameDraft(column.name);
  }, [column.name]);

  const stopPropagation = (event: SyntheticEvent) => {
    event.stopPropagation();
  };

  const handleRename = async () => {
    const nextName = nameDraft.trim();
    if (!nextName || nextName === column.name) {
      setIsRenaming(false);
      setNameDraft(column.name);
      return;
    }

    try {
      await updateColumn(workspaceId, column.id, user.id, { name: nextName });
      setIsRenaming(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update column');
    }
  };

  const handleRecolor = async (nextColor: string) => {
    if (nextColor === column.color) return;
    try {
      await updateColumn(workspaceId, column.id, user.id, { color: nextColor });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update column');
    }
  };

  const handleMove = async (direction: -1 | 1) => {
    const orderedIds = columns.map((col) => col.id);
    const fromIndex = orderedIds.indexOf(column.id);
    const toIndex = fromIndex + direction;

    if (fromIndex === -1 || toIndex < 0 || toIndex >= orderedIds.length) return;

    const reordered = [...orderedIds];
    reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, column.id);

    try {
      await reorderColumns(workspaceId, user.id, reordered);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to reorder columns');
    }
  };

  const handleDelete = async () => {
    try {
      await deleteColumn(workspaceId, column.id, user.id);
      setConfirmDeleteOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete column');
    }
  };

  if (isRenaming) {
    return (
      <div
        className="flex items-center gap-1"
        onPointerDown={stopPropagation}
        onMouseDown={stopPropagation}
        onClick={stopPropagation}
      >
        <Input
          value={nameDraft}
          onChange={(event) => setNameDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void handleRename();
            } else if (event.key === 'Escape') {
              setIsRenaming(false);
              setNameDraft(column.name);
            }
          }}
          className="h-7 w-28 text-xs"
          autoFocus
        />
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-7 w-7 p-0"
          onClick={() => void handleRename()}
          onPointerDown={stopPropagation}
          onMouseDown={stopPropagation}
        >
          <Check className="h-3.5 w-3.5" />
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-7 w-7 p-0"
          onClick={() => {
            setIsRenaming(false);
            setNameDraft(column.name);
          }}
          onPointerDown={stopPropagation}
          onMouseDown={stopPropagation}
        >
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>
    );
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="h-5 w-5 rounded-md flex items-center justify-center opacity-70 hover:opacity-100 hover:bg-black/10 transition-colors"
            title="Manage column"
            onPointerDown={stopPropagation}
            onMouseDown={stopPropagation}
            onClick={stopPropagation}
          >
            <MoreHorizontal className="h-3.5 w-3.5" />
          </button>
        </DropdownMenuTrigger>

        <DropdownMenuContent
          align="end"
          className="w-56"
          onPointerDown={stopPropagation}
          onMouseDown={stopPropagation}
          onClick={stopPropagation}
        >
          <DropdownMenuItem
            onSelect={(event) => {
              event.preventDefault();
              setIsRenaming(true);
            }}
          >
            <Pencil className="mr-2 h-4 w-4" />Rename
          </DropdownMenuItem>

          <div className="px-2 pb-2 pt-1">
            <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Color</p>
            <div className="flex flex-wrap gap-1.5">
              {boardColorOptions.map((color) => (
                <button
                  key={color}
                  type="button"
                  className={`h-5 w-5 rounded-full border-2 transition-transform ${color} ${column.color === color ? 'border-foreground scale-110' : 'border-transparent'}`}
                  onClick={() => void handleRecolor(color)}
                  onPointerDown={stopPropagation}
                  onMouseDown={stopPropagation}
                  title={`Set ${column.name} color`}
                />
              ))}
            </div>
          </div>

          <DropdownMenuSeparator />

          <DropdownMenuItem
            disabled={index === 0}
            onSelect={(event) => {
              event.preventDefault();
              void handleMove(-1);
            }}
          >
            <ChevronLeft className="mr-2 h-4 w-4" />Move left
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={index === total - 1}
            onSelect={(event) => {
              event.preventDefault();
              void handleMove(1);
            }}
          >
            <ChevronRight className="mr-2 h-4 w-4" />Move right
          </DropdownMenuItem>
          <DropdownMenuItem
            className="text-red-600 focus:text-red-600"
            onSelect={(event) => {
              event.preventDefault();
              setConfirmDeleteOpen(true);
            }}
          >
            <Trash2 className="mr-2 h-4 w-4" />Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete column?"
        description={`This will permanently delete the \"${column.name}\" column.`}
        confirmLabel="Delete"
        destructive
        onConfirm={() => void handleDelete()}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </>
  );
}
