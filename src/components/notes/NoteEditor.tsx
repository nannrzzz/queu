import { useEditor, EditorContent } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import Link from '@tiptap/extension-link';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { Bold, Italic, Strikethrough, Code, Heading2, List, ListOrdered, CheckSquare, Quote, Link as LinkIcon } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';

interface NoteEditorProps {
  /** Initial HTML or markdown content. Markdown is auto-converted on first mount. */
  initialContent: string;
  onChange: (html: string) => void;
  placeholder?: string;
  /** Submit on Cmd/Ctrl+Enter — parent provides callback */
  onSubmit?: () => void;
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

export function NoteEditor({ initialContent, onChange, placeholder = 'Start writing...', onSubmit }: NoteEditorProps) {
  const [seed] = useState(() =>
    looksLikeHtml(initialContent) ? initialContent : markdownToHtml(initialContent)
  );

  const editor = useEditor({
    extensions: [
      StarterKit.configure({}),
      Placeholder.configure({ placeholder }),
      Link.configure({ openOnClick: false, HTMLAttributes: { class: 'text-primary underline' } }),
      TaskList,
      TaskItem.configure({ nested: true }),
    ],
    content: seed,
    editorProps: {
      attributes: {
        class: 'prose prose-sm dark:prose-invert max-w-none focus:outline-none min-h-[180px] px-3 py-2',
      },
      handleKeyDown: (_view, event) => {
        if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && onSubmit) {
          event.preventDefault();
          onSubmit();
          return true;
        }
        return false;
      },
    },
    onUpdate({ editor }) {
      onChange(editor.getHTML());
    },
  });

  useEffect(() => {
    if (!editor) return;
    const next = looksLikeHtml(initialContent) ? initialContent : markdownToHtml(initialContent);
    if (next !== editor.getHTML()) {
      editor.commands.setContent(next, { emitUpdate: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialContent]);

  if (!editor) return null;

  const Btn = ({ active, onClick, title, children }: { active?: boolean; onClick: () => void; title: string; children: ReactNode }) => (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`p-1.5 rounded hover:bg-muted transition-colors ${active ? 'bg-muted text-primary' : 'text-muted-foreground'}`}
    >
      {children}
    </button>
  );

  return (
    <div className="border border-border rounded-lg bg-background">
      {editor && (
        <BubbleMenu editor={editor} tippyOptions={{ duration: 100 }} className="flex items-center gap-0.5 bg-popover border border-border rounded-lg shadow-lg p-1">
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

      <EditorContent editor={editor} />
    </div>
  );
}
