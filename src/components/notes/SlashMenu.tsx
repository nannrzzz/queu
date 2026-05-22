import { useEffect, useRef } from 'react';
import type { Editor } from '@tiptap/react';
import type { BlockDef } from './editorBlocks';

interface SlashMenuProps {
  editor: Editor;
  open: boolean;
  items: BlockDef[];
  activeIndex: number;
  position: { left: number; top: number };
  onSelect: (block: BlockDef) => void;
  onHover: (index: number) => void;
  onClose: () => void;
}

export function SlashMenu({ editor, open, items, activeIndex, position, onSelect, onHover, onClose }: SlashMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (menuRef.current?.contains(target)) return;
      onClose();
    };

    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      ref={menuRef}
      style={{ position: 'fixed', left: position.left, top: position.top + 24 }}
      className="z-50 w-72 max-h-72 overflow-y-auto rounded-lg border border-border bg-popover p-1 shadow-lg"
    >
      <div className="px-2 py-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground/70">
        Insert block
      </div>
      {items.length === 0 ? (
        <div className="px-2 py-2 text-sm text-muted-foreground">No matches</div>
      ) : (
        items.map((block, index) => {
          const Icon = block.icon;
          const active = index === activeIndex;
          return (
            <button
              key={block.id}
              type="button"
              onMouseEnter={() => onHover(index)}
              onMouseDown={(event) => {
                event.preventDefault();
                onSelect(block);
              }}
              className={`flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm transition-colors ${active ? 'bg-primary/10 text-primary' : 'hover:bg-muted'}`}
            >
              <Icon className="h-4 w-4 flex-shrink-0" />
              <div className="min-w-0">
                <div className="font-medium leading-none">{block.label}</div>
                {block.aliases && block.aliases.length > 0 && (
                  <div className="mt-0.5 text-[10px] text-muted-foreground/70">/{block.aliases[0]}</div>
                )}
              </div>
            </button>
          );
        })
      )}
      <div className="px-2 py-1 text-[10px] text-muted-foreground/60">
        {editor.state.selection.empty ? 'Arrow keys • Enter • Esc' : ''}
      </div>
    </div>
  );
}
