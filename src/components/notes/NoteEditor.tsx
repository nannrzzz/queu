import { useEditor, EditorContent } from '@tiptap/react';
import type { Editor } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { Bold, Italic, Strikethrough, Code, Heading2, List, ListOrdered, CheckSquare, Quote, Link as LinkIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { SlashMenu } from './SlashMenu';
import { BLOCK_DEFS, TOOLBAR_BLOCK_IDS, type BlockDef } from './editorBlocks';

interface NoteEditorProps {
  /** Initial HTML or markdown content. Markdown is auto-converted on first mount. */
  initialContent: string;
  onChange: (html: string) => void;
  placeholder?: string;
  /** Submit on Cmd/Ctrl+Enter — parent provides callback */
  onSubmit?: () => void;
}

interface SlashState {
  filter: string;
  from: number;
  to: number;
  coords: { left: number; top: number };
}

/**
 * Detect if a string looks like HTML (has tags) vs plain/markdown.
 * Used to decide whether to migrate legacy markdown content on first open.
 */
function looksLikeHtml(content: string): boolean {
  return /<\w+[^>]*>/.test(content);
}

/**
 * Quick-and-dirty markdown-to-HTML for legacy migration.
 * Handles the subset our lightMarkdown.tsx renders: bold, italic, h1/h2, bullets, numbered, blockquote.
 * Anything else passes through as text.
 */
function markdownToHtml(md: string): string {
  if (!md) return '';
  const lines = md.split('\n');
  const out: string[] = [];
  let inUl = false;
  let inOl = false;
  const closeLists = () => {
    if (inUl) { out.push('</ul>'); inUl = false; }
    if (inOl) { out.push('</ol>'); inOl = false; }
  };
  for (const line of lines) {
    let l = line;
    if (/^##\s+/.test(l)) { closeLists(); out.push(`<h2>${inline(l.replace(/^##\s+/, ''))}</h2>`); continue; }
    if (/^#\s+/.test(l)) { closeLists(); out.push(`<h1>${inline(l.replace(/^#\s+/, ''))}</h1>`); continue; }
    if (/^>\s+/.test(l)) { closeLists(); out.push(`<blockquote><p>${inline(l.replace(/^>\s+/, ''))}</p></blockquote>`); continue; }
    const bullet = l.match(/^[-*]\s+(.+)$/);
    if (bullet) {
      if (inOl) { out.push('</ol>'); inOl = false; }
      if (!inUl) { out.push('<ul>'); inUl = true; }
      out.push(`<li>${inline(bullet[1])}</li>`);
      continue;
    }
    const numbered = l.match(/^\d+\.\s+(.+)$/);
    if (numbered) {
      if (inUl) { out.push('</ul>'); inUl = false; }
      if (!inOl) { out.push('<ol>'); inOl = true; }
      out.push(`<li>${inline(numbered[1])}</li>`);
      continue;
    }
    if (l.trim() === '') { closeLists(); continue; }
    closeLists();
    out.push(`<p>${inline(l)}</p>`);
  }
  closeLists();
  return out.join('\n');
}

function inline(s: string): string {
  return s
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>');
}

interface BtnProps {
  active?: boolean;
  onClick: () => void;
  title: string;
  children: ReactNode;
}

function Btn({ active, onClick, title, children }: BtnProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`p-1.5 rounded hover:bg-muted transition-colors ${active ? 'bg-muted text-primary' : 'text-muted-foreground'}`}
    >
      {children}
    </button>
  );
}

function matchesSlashFilter(block: BlockDef, filter: string): boolean {
  const needle = filter.toLowerCase();
  if (needle.length === 0) return true;
  return [block.label, ...(block.aliases ?? [])].some((candidate) => candidate.toLowerCase().startsWith(needle));
}

export function NoteEditor({ initialContent, onChange, placeholder = 'Start writing...', onSubmit }: NoteEditorProps) {
  const [seed] = useState(() =>
    looksLikeHtml(initialContent) ? initialContent : markdownToHtml(initialContent)
  );
  const [slashState, setSlashState] = useState<SlashState | null>(null);
  const [slashIndex, setSlashIndex] = useState(0);
  const slashStateRef = useRef<SlashState | null>(null);
  const slashIndexRef = useRef(0);
  const visibleBlocksRef = useRef<BlockDef[]>([]);
  const onSubmitRef = useRef(onSubmit);

  useEffect(() => {
    onSubmitRef.current = onSubmit;
  }, [onSubmit]);

  useEffect(() => {
    slashStateRef.current = slashState;
  }, [slashState]);

  useEffect(() => {
    slashIndexRef.current = slashIndex;
  }, [slashIndex]);

  const blockMap = useMemo(() => new Map(BLOCK_DEFS.map((block) => [block.id, block])), []);
  const toolbarBlocks = useMemo(
    () => TOOLBAR_BLOCK_IDS.map((id) => blockMap.get(id)).filter((block): block is BlockDef => Boolean(block)),
    [blockMap]
  );
  const visibleBlocks = slashState
    ? BLOCK_DEFS.filter((block) => matchesSlashFilter(block, slashState.filter))
    : [];

  useEffect(() => {
    visibleBlocksRef.current = visibleBlocks;
  }, [visibleBlocks]);

  useEffect(() => {
    if (!slashState) {
      setSlashIndex(0);
      return;
    }
    setSlashIndex(0);
  }, [slashState?.filter]);

  const closeSlashMenu = () => {
    setSlashState(null);
    setSlashIndex(0);
  };

  const syncSlashMenu = (editorInstance: Editor) => {
    const { selection } = editorInstance.state;
    if (!selection.empty) {
      closeSlashMenu();
      return;
    }

    const blockStart = selection.$from.start();
    const blockText = editorInstance.state.doc.textBetween(blockStart, selection.from, '\n', '\0');
    const match = blockText.match(/(?:^|\s)\/([a-z]*)$/i);
    if (!match) {
      closeSlashMenu();
      return;
    }

    const slashIndexInBlock = blockText.lastIndexOf('/');
    if (slashIndexInBlock < 0) {
      closeSlashMenu();
      return;
    }

    const filter = blockText.slice(slashIndexInBlock + 1);
    const coords = editorInstance.view.coordsAtPos(selection.from);

    setSlashState({
      filter,
      from: selection.from - filter.length - 1,
      to: selection.from,
      coords: { left: coords.left, top: coords.top },
    });
  };

  const selectSlashBlock = (editorInstance: Editor, block: BlockDef) => {
    const current = slashStateRef.current;
    if (!current) return;
    editorInstance.chain().focus().deleteRange({ from: current.from, to: current.to }).run();
    block.run(editorInstance);
    closeSlashMenu();
  };

  const editor = useEditor({
    extensions: [
      // StarterKit in Tiptap 3 already bundles Link — configure it via starterKit.link
      // instead of importing @tiptap/extension-link separately (which caused the
      // 'Duplicate extension names found: link' console warning).
      StarterKit.configure({
        link: { openOnClick: false, HTMLAttributes: { class: 'text-primary underline' } },
      }),
      Placeholder.configure({ placeholder }),
      TaskList,
      TaskItem.configure({ nested: true }),
    ],
    content: seed,
    editorProps: {
      attributes: {
        class: 'prose prose-sm dark:prose-invert max-w-none focus:outline-none min-h-[180px] px-3 py-2',
      },
      handleKeyDown: (_view, event) => {
        const currentSlashState = slashStateRef.current;
        if (currentSlashState) {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            const items = visibleBlocksRef.current;
            if (items.length > 0) {
              const nextIndex = (slashIndexRef.current + 1) % items.length;
              setSlashIndex(nextIndex);
            }
            return true;
          }

          if (event.key === 'ArrowUp') {
            event.preventDefault();
            const items = visibleBlocksRef.current;
            if (items.length > 0) {
              const nextIndex = (slashIndexRef.current - 1 + items.length) % items.length;
              setSlashIndex(nextIndex);
            }
            return true;
          }

          if (event.key === 'Enter') {
            event.preventDefault();
            const items = visibleBlocksRef.current;
            const block = items[slashIndexRef.current] ?? items[0];
            if (block && editor) {
              selectSlashBlock(editor, block);
            } else {
              closeSlashMenu();
            }
            return true;
          }

          if (event.key === 'Escape') {
            event.preventDefault();
            closeSlashMenu();
            return true;
          }

          if (event.key === 'Tab' || event.key === ' ' || (event.key.length === 1 && !/[a-z]/i.test(event.key))) {
            closeSlashMenu();
            return false;
          }
        }

        if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && onSubmitRef.current) {
          event.preventDefault();
          onSubmitRef.current();
          return true;
        }
        return false;
      },
    },
    onUpdate({ editor: updatedEditor }) {
      if (!updatedEditor.schema) return;
      onChange(updatedEditor.getHTML());
      syncSlashMenu(updatedEditor);
    },
  });

  useEffect(() => {
    if (!editor) return;
    // Guard first-render timing where TipTap editor/schema can be transiently unavailable.
    if (!editor.schema) return;
    const next = looksLikeHtml(initialContent) ? initialContent : markdownToHtml(initialContent);
    if (next !== editor.getHTML()) {
      editor.commands.setContent(next, { emitUpdate: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialContent]);

  if (!editor) return null;

  return (
    <div className="border border-border rounded-lg bg-background flex flex-col overflow-visible">
      <div className="sticky top-0 z-20 flex flex-wrap items-center gap-0.5 border-b border-border bg-background px-2 py-1.5">
        {toolbarBlocks.map((block) => {
          const Icon = block.icon;
          return (
            <Btn key={block.id} active={block.isActive(editor)} onClick={() => block.run(editor)} title={block.label}>
              <Icon className="w-3.5 h-3.5" />
            </Btn>
          );
        })}
      </div>

      <div className="relative">
        {editor && (
          <BubbleMenu editor={editor} className="flex items-center gap-0.5 bg-popover border border-border rounded-lg shadow-lg p-1">
            <Btn active={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()} title="Bold">
              <Bold className="w-3.5 h-3.5" />
            </Btn>
            <Btn active={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()} title="Italic">
              <Italic className="w-3.5 h-3.5" />
            </Btn>
            <Btn active={editor.isActive('strike')} onClick={() => editor.chain().focus().toggleStrike().run()} title="Strikethrough">
              <Strikethrough className="w-3.5 h-3.5" />
            </Btn>
            <Btn active={editor.isActive('code')} onClick={() => editor.chain().focus().toggleCode().run()} title="Inline code">
              <Code className="w-3.5 h-3.5" />
            </Btn>
            <Btn active={editor.isActive('heading', { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} title="Heading">
              <Heading2 className="w-3.5 h-3.5" />
            </Btn>
            <Btn active={editor.isActive('bulletList')} onClick={() => editor.chain().focus().toggleBulletList().run()} title="Bullet list">
              <List className="w-3.5 h-3.5" />
            </Btn>
            <Btn active={editor.isActive('orderedList')} onClick={() => editor.chain().focus().toggleOrderedList().run()} title="Numbered list">
              <ListOrdered className="w-3.5 h-3.5" />
            </Btn>
            <Btn active={editor.isActive('taskList')} onClick={() => editor.chain().focus().toggleTaskList().run()} title="Checklist">
              <CheckSquare className="w-3.5 h-3.5" />
            </Btn>
            <Btn active={editor.isActive('blockquote')} onClick={() => editor.chain().focus().toggleBlockquote().run()} title="Quote">
              <Quote className="w-3.5 h-3.5" />
            </Btn>
            <Btn active={editor.isActive('link')} onClick={() => {
              const prev = editor.getAttributes('link').href as string | undefined;
              const url = window.prompt('Link URL', prev ?? 'https://');
              if (url === null) return;
              if (url === '') { editor.chain().focus().extendMarkRange('link').unsetLink().run(); return; }
              editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
            }} title="Link">
              <LinkIcon className="w-3.5 h-3.5" />
            </Btn>
          </BubbleMenu>
        )}

        <SlashMenu
          editor={editor}
          open={Boolean(slashState)}
          items={visibleBlocks}
          activeIndex={slashIndex}
          position={slashState?.coords ?? { left: 0, top: 0 }}
          onSelect={(block) => selectSlashBlock(editor, block)}
          onHover={(index) => setSlashIndex(index)}
          onClose={closeSlashMenu}
        />

        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
