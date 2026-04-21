import { useState, useEffect } from 'react';
import { X, BookOpen, Zap, Plug, Sparkles, Rocket, ChevronRight, ArrowLeft, Search } from 'lucide-react';
import helpContentData from '../../public/help-content.json';
import changelogData from '../../public/changelog.json';

interface HelpArticle {
  id: string;
  title: string;
  summary: string;
  content: string;
}

interface HelpSection {
  id: string;
  label: string;
  icon: string;
  articles: HelpArticle[];
}

interface HelpContent {
  lastUpdated: string;
  sections: HelpSection[];
}

interface ChangelogEntry {
  date: string;
  title: string;
  items: string[];
}

interface Changelog {
  version: string;
  entries: ChangelogEntry[];
}

const ICON_MAP: Record<string, React.ElementType> = {
  BookOpen,
  Zap,
  Plug,
  Sparkles,
  Rocket,
};

interface HelpDrawerProps {
  open: boolean;
  onClose: () => void;
  initialSection?: string;
}

export function HelpDrawer({ open, onClose, initialSection }: HelpDrawerProps) {
  const content: HelpContent = helpContentData as HelpContent;
  const changelog: Changelog = changelogData as Changelog;
  const [activeSection, setActiveSection] = useState<string>(initialSection ?? 'basic');
  const [activeArticle, setActiveArticle] = useState<HelpArticle | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (initialSection) setActiveSection(initialSection);
  }, [initialSection]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  if (!open) return null;

  const sections = content?.sections ?? [];

  // Search across all articles
  const searchResults: (HelpArticle & { sectionLabel: string })[] = search.trim()
    ? sections.flatMap((s) =>
        s.id === 'whats-new'
          ? []
          : s.articles
              .filter(
                (a) =>
                  a.title.toLowerCase().includes(search.toLowerCase()) ||
                  a.summary.toLowerCase().includes(search.toLowerCase()) ||
                  a.content.toLowerCase().includes(search.toLowerCase())
              )
              .map((a) => ({ ...a, sectionLabel: s.label }))
      )
    : [];

  const currentSection = sections.find((s) => s.id === activeSection);
  const isWhatsNew = activeSection === 'whats-new';

  function renderInlineBold(text: string) {
    const parts = text.split(/\*\*(.*?)\*\*/g);
    return parts.map((p, j) =>
      j % 2 === 1 ? <strong key={j} className="text-foreground font-medium">{p}</strong> : p
    );
  }

  function renderContent(text: string) {
    return text.split('\n').map((line, i) => {
      // Horizontal rule
      if (line.trim() === '---') {
        return <div key={i} className="my-4 h-px bg-border" />;
      }

      // ## Section heading
      if (line.startsWith('## ')) {
        return (
          <h3 key={i} className="text-base font-semibold text-foreground mt-6 mb-2 pb-1 border-b border-border">
            {line.slice(3)}
          </h3>
        );
      }

      // ### Sub-heading
      if (line.startsWith('### ')) {
        return (
          <h4 key={i} className="text-sm font-semibold text-foreground mt-5 mb-1.5">
            {line.slice(4)}
          </h4>
        );
      }

      // > Blockquote / callout
      if (line.startsWith('> ')) {
        return (
          <div key={i} className="flex gap-2.5 bg-primary/5 border-l-2 border-primary/40 rounded-r-lg px-3 py-2 my-1">
            <p className="text-sm text-foreground/80 leading-relaxed">
              {renderInlineBold(line.slice(2))}
            </p>
          </div>
        );
      }

      // Standalone bold line (section label)
      if (line.startsWith('**') && line.endsWith('**')) {
        return (
          <p key={i} className="font-semibold text-foreground mt-3 mb-1">
            {line.slice(2, -2)}
          </p>
        );
      }

      // Numbered list
      const numberedMatch = line.match(/^(\d+)\.\s(.+)/);
      if (numberedMatch) {
        return (
          <div key={i} className="flex gap-2.5 ml-2 my-0.5">
            <span className="text-xs font-bold text-primary mt-0.5 w-4 shrink-0">{numberedMatch[1]}.</span>
            <p className="text-sm text-muted-foreground leading-relaxed">
              {renderInlineBold(numberedMatch[2])}
            </p>
          </div>
        );
      }

      // Bullet list
      if (line.startsWith('- ')) {
        return (
          <li key={i} className="ml-4 text-muted-foreground text-sm list-disc">
            {renderInlineBold(line.slice(2))}
          </li>
        );
      }

      // Table row
      if (line.startsWith('|')) {
        return (
          <p key={i} className="text-xs font-mono text-muted-foreground leading-relaxed">
            {line}
          </p>
        );
      }

      // Empty line
      if (line.trim() === '') return <div key={i} className="h-2" />;

      // Default paragraph with inline bold
      return (
        <p key={i} className="text-sm text-muted-foreground leading-relaxed">
          {renderInlineBold(line)}
        </p>
      );
    });
  }

  return (
    <div className="fixed inset-0 z-[90] flex">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />

      {/* Drawer */}
      <div className="relative ml-auto w-full max-w-2xl h-full bg-background border-l border-border shadow-2xl flex flex-col animate-in slide-in-from-right duration-300">

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border shrink-0">
          <div className="flex items-center gap-2">
            {activeArticle && (
              <button
                onClick={() => setActiveArticle(null)}
                className="mr-1 p-1.5 rounded-lg hover:bg-accent text-muted-foreground hover:text-foreground transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div className="w-7 h-7 rounded-lg bg-primary/15 flex items-center justify-center">
              <BookOpen className="w-4 h-4 text-primary" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-foreground">Help Center</h2>
              {content?.lastUpdated && (
                <p className="text-xs text-muted-foreground">
                  Last updated {new Date(content.lastUpdated + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                </p>
              )}
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-1 overflow-hidden">
          {/* Sidebar nav */}
          <div className="w-44 shrink-0 border-r border-border flex flex-col py-3 gap-0.5 overflow-y-auto">
            {sections.map((s) => {
              const Icon = ICON_MAP[s.icon] ?? BookOpen;
              const isActive = activeSection === s.id;
              return (
                <button
                  key={s.id}
                  onClick={() => { setActiveSection(s.id); setActiveArticle(null); setSearch(''); }}
                  className={`flex items-center gap-2.5 px-3 py-2 mx-2 rounded-lg text-sm transition-colors text-left ${
                    isActive
                      ? 'bg-primary/10 text-primary font-medium'
                      : 'text-muted-foreground hover:text-foreground hover:bg-accent'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {s.label}
                </button>
              );
            })}
          </div>

          {/* Main content */}
          <div className="flex-1 overflow-y-auto flex flex-col">

            {/* Search bar */}
            {!activeArticle && !isWhatsNew && (
              <div className="px-5 pt-4 pb-3 border-b border-border shrink-0">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <input
                    type="text"
                    placeholder="Search help articles…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="w-full pl-9 pr-4 py-2 text-sm bg-muted rounded-lg border border-transparent focus:border-primary/40 focus:outline-none placeholder:text-muted-foreground/60"
                  />
                </div>
              </div>
            )}

            {/* Article view */}
            {activeArticle ? (
              <div className="px-6 py-5 space-y-1">
                <p className="text-xs font-semibold text-primary uppercase tracking-wide mb-1">
                  {currentSection?.label}
                </p>
                <h3 className="text-xl font-bold text-foreground mb-1">{activeArticle.title}</h3>
                <p className="text-sm text-muted-foreground mb-4">{activeArticle.summary}</p>
                <div className="h-px bg-border mb-4" />
                <div className="space-y-1.5">
                  {renderContent(activeArticle.content)}
                </div>
              </div>
            ) : isWhatsNew ? (
              /* What's New section */
              <div className="px-5 py-4 space-y-6">
                <div>
                  <h3 className="text-base font-semibold text-foreground mb-1">What's New</h3>
                  <p className="text-sm text-muted-foreground">
                    Everything that's been added or improved — check back after each update.
                  </p>
                </div>
                {changelog?.entries?.length ? (
                  changelog.entries.map((entry) => (
                    <div key={entry.date} className="bg-muted/50 rounded-xl p-4 space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-primary uppercase tracking-wide">
                          {new Date(entry.date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                        </span>
                        <div className="flex-1 h-px bg-border" />
                      </div>
                      <p className="text-sm font-medium text-foreground">{entry.title}</p>
                      <ul className="space-y-1.5">
                        {entry.items.map((item, i) => (
                          <li key={i} className="flex items-start gap-2 text-sm text-muted-foreground">
                            <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-primary/60 shrink-0" />
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-muted-foreground/60">No changelog entries yet.</p>
                )}
              </div>
            ) : search.trim() ? (
              /* Search results */
              <div className="px-5 py-4 space-y-2">
                {searchResults.length === 0 ? (
                  <p className="text-sm text-muted-foreground/60 py-8 text-center">No results for "{search}"</p>
                ) : (
                  <>
                    <p className="text-xs text-muted-foreground mb-3">{searchResults.length} result{searchResults.length !== 1 ? 's' : ''}</p>
                    {searchResults.map((a) => (
                      <button
                        key={a.id}
                        onClick={() => {
                          setActiveSection(sections.find((s) => s.articles.some((art) => art.id === a.id))?.id ?? activeSection);
                          setActiveArticle(a);
                          setSearch('');
                        }}
                        className="w-full text-left p-3 rounded-xl hover:bg-accent transition-colors border border-border group"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-xs text-muted-foreground mb-0.5">{a.sectionLabel}</p>
                            <p className="text-sm font-medium text-foreground group-hover:text-primary transition-colors">{a.title}</p>
                            <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{a.summary}</p>
                          </div>
                          <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0 mt-1" />
                        </div>
                      </button>
                    ))}
                  </>
                )}
              </div>
            ) : (
              /* Article list */
              <div className="px-5 py-4 space-y-2">
                <h3 className="text-base font-semibold text-foreground mb-3">{currentSection?.label}</h3>
                {currentSection?.articles.map((article) => (
                  <button
                    key={article.id}
                    onClick={() => setActiveArticle(article)}
                    className="w-full text-left p-4 rounded-xl hover:bg-accent transition-colors border border-border group"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium text-foreground group-hover:text-primary transition-colors">{article.title}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">{article.summary}</p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
                    </div>
                  </button>
                ))}
                {currentSection?.articles.length === 0 && (
                  <p className="text-sm text-muted-foreground/60">No articles yet. Check back after the next update.</p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
