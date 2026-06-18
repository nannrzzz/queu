import { useEffect } from 'react';
import DOMPurify from 'dompurify';
import privacyPolicyMd from '../legal/privacy-policy.md?raw';
import termsOfServiceMd from '../legal/terms-of-service.md?raw';
import helpMd from '../legal/help.md?raw';

const PRIVACY_POLICY = privacyPolicyMd;
const TERMS_OF_SERVICE = termsOfServiceMd;
const HELP = helpMd;

// Renders BUILD-BUNDLED legal/help markdown (imported via ?raw) to HTML.
// Inputs are trusted (committed .md files, no user input), but we still pass the
// output through DOMPurify as defense-in-depth so this never becomes an XSS sink
// if someone later reuses it. `class` is allowed because the templates style with it.
function renderBundledLegalMarkdown(text: string): string {
  const html = text
    .replace(/^# (.+)$/gm, '<h1 class="text-3xl font-bold text-foreground mb-2 mt-8 first:mt-0">$1</h1>')
    .replace(/^## (.+)$/gm, '<h2 class="text-xl font-semibold text-foreground mt-8 mb-3">$1</h2>')
    .replace(/^### (.+)$/gm, '<h3 class="text-base font-semibold text-foreground mt-5 mb-2">$1</h3>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" class="text-primary underline hover:opacity-80" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/^---$/gm, '<hr class="border-border my-6" />')
    .replace(/^\| (.+) \|$/gm, (match) => {
      const cells = match.slice(2, -2).split(' | ');
      return `<tr>${cells.map(c => `<td class="border border-border px-3 py-2 text-sm">${c}</td>`).join('')}</tr>`;
    })
    .replace(/^(<tr>.+<\/tr>\n?)+/gm, (match) => `<table class="w-full border-collapse border border-border rounded my-4">${match}</table>`)
    .replace(/^- (.+)$/gm, '<li class="ml-4 list-disc text-muted-foreground">$1</li>')
    .replace(/(<li.+<\/li>\n?)+/g, (match) => `<ul class="space-y-1 my-3">${match}</ul>`)
    .replace(/\n\n/g, '</p><p class="text-muted-foreground leading-relaxed mb-4">')
    .replace(/^(?!<[h|u|t|h|l|p|a])(.+)$/gm, '<p class="text-muted-foreground leading-relaxed mb-4">$1</p>');
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ['h1','h2','h3','h4','h5','h6','p','a','strong','em','ul','ol','li','hr','table','thead','tbody','tr','td','th','br','blockquote','code','pre'],
    ALLOWED_ATTR: ['href','target','rel','class'],
  });
}

interface LegalPageProps {
  page: 'privacy' | 'terms' | 'help';
}

export function LegalPage({ page }: LegalPageProps) {
  const content =
    page === 'privacy' ? PRIVACY_POLICY : page === 'terms' ? TERMS_OF_SERVICE : HELP;
  const title =
    page === 'privacy' ? 'Privacy Policy' : page === 'terms' ? 'Terms of Service' : 'Help';

  useEffect(() => {
    document.title = `${title} — Queu`;
  }, [title]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Header */}
      <header className="border-b border-border sticky top-0 bg-background/95 backdrop-blur z-10">
        <div className="max-w-3xl mx-auto px-6 py-4 flex items-center justify-between">
          <a href="/" className="flex items-center hover:opacity-80 transition-opacity" aria-label="Queu home">
            <img src="/queu-wordmark-light.svg" alt="Queu" className="h-6 dark:hidden" />
            <img src="/queu-wordmark-dark.svg" alt="Queu" className="hidden h-6 dark:block" />
          </a>
          <nav className="flex items-center gap-4 text-sm text-muted-foreground">
            <a href="/help" className={`hover:text-foreground transition-colors ${page === 'help' ? 'text-foreground font-medium' : ''}`}>Help</a>
            <a href="/privacy" className={`hover:text-foreground transition-colors ${page === 'privacy' ? 'text-foreground font-medium' : ''}`}>Privacy</a>
            <a href="/terms" className={`hover:text-foreground transition-colors ${page === 'terms' ? 'text-foreground font-medium' : ''}`}>Terms</a>
            <a href="/" className="text-primary font-medium hover:opacity-80 transition-opacity">Back to app →</a>
          </nav>
        </div>
      </header>

      {/* Content */}
      <main className="max-w-3xl mx-auto px-6 py-12">
        <div
          className="prose-queu"
          dangerouslySetInnerHTML={{ __html: renderBundledLegalMarkdown(content) }}
        />
      </main>

      {/* Footer */}
      <footer className="border-t border-border mt-16">
        <div className="max-w-3xl mx-auto px-6 py-8 flex items-center justify-between text-sm text-muted-foreground">
          <span>© {new Date().getFullYear()} Queu</span>
          <div className="flex gap-4">
            <a href="/privacy" className="hover:text-foreground transition-colors">Privacy Policy</a>
            <a href="/terms" className="hover:text-foreground transition-colors">Terms of Service</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
