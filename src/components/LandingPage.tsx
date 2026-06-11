import { useEffect } from 'react';
import { Brain, Calendar, CheckSquare } from 'lucide-react';

const FEATURES = [
  {
    title: 'Prep before meetings',
    description:
      'Auto-generated prep notes from your calendar, your notes, and your project context. Walk in already five steps ahead.',
    icon: Calendar,
  },
  {
    title: 'Capture during meetings',
    description:
      'Take notes the way you actually take them. Queu turns them into action items, decisions, and follow-ups automatically.',
    icon: Brain,
  },
  {
    title: 'Debrief after meetings',
    description:
      'AI summaries you can actually send. Email recaps, task assignments, and a clean trail of what was decided.',
    icon: CheckSquare,
  },
];

const INTEGRATIONS = ['Google Calendar', 'Zoom', 'Microsoft 365 (coming soon)'];

export function LandingPage() {
  useEffect(() => {
    document.title = 'Queu — Meeting prep and debrief, powered by AI';
  }, []);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <a href="/" className="inline-flex items-center">
            <img src="/queu-wordmark-dark.svg" alt="Queu" className="h-7 dark:hidden" />
            <img src="/queu-wordmark-light.svg" alt="Queu" className="hidden h-7 dark:block" />
          </a>

          <nav className="flex items-center gap-3 text-sm text-muted-foreground sm:gap-5">
            <a href="/privacy" className="transition-colors hover:text-foreground">
              Privacy
            </a>
            <a href="/terms" className="transition-colors hover:text-foreground">
              Terms
            </a>
            <a
              href="/sign-up"
              className="rounded-md bg-primary px-3 py-2 font-medium text-primary-foreground transition-opacity hover:opacity-90"
            >
              Sign in
            </a>
          </nav>
        </div>
      </header>

      <main>
        <section className="bg-gradient-to-br from-background via-background to-purple-50 dark:to-purple-950/20">
          <div className="mx-auto flex w-full max-w-6xl items-center px-4 py-16 sm:px-6 md:min-h-[calc(100vh-73px)] md:py-24">
            <div className="max-w-3xl">
              <h1 className="text-balance text-4xl font-bold tracking-tight text-foreground sm:text-5xl md:text-6xl">
                Stop walking into meetings unprepared.
              </h1>
              <p className="mt-6 max-w-2xl text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
                Queu is the AI admin for operators who run on meetings. Prep notes, action items, and follow-ups -
                handled before, during, and after every call.
              </p>
              <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center">
                <a
                  href="/sign-up"
                  className="inline-flex items-center justify-center rounded-md bg-primary px-5 py-3 text-base font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                >
                  Get started
                </a>
                <a href="/sign-up" className="text-sm font-medium text-primary transition-opacity hover:opacity-80">
                  Already have an account? Sign in
                </a>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6">
          <h2 className="text-2xl font-semibold text-foreground sm:text-3xl">What Queu does</h2>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {FEATURES.map(({ title, description, icon: Icon }) => (
              <article key={title} className="rounded-xl border border-border bg-card p-6">
                <Icon className="h-5 w-5 text-primary" aria-hidden="true" />
                <h3 className="mt-4 text-lg font-semibold text-foreground">{title}</h3>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{description}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="border-y border-border bg-muted/20">
          <div className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-6">
            <h2 className="text-2xl font-semibold text-foreground sm:text-3xl">Who Queu is for</h2>
            <p className="mt-5 max-w-4xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              Queu is built for $5k-$25k/month operators, founders, and managers who live in meetings. If your week is
              back-to-back calls and your notes app is a graveyard of half-finished thoughts - Queu is for you.
            </p>
          </div>
        </section>

        <section className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-6">
          <p className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Connects to</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {INTEGRATIONS.map((integration) => (
              <span
                key={integration}
                className="rounded-full border border-border bg-background px-3 py-1.5 text-sm text-muted-foreground"
              >
                {integration}
              </span>
            ))}
          </div>
        </section>

        <section className="border-t border-border">
          <div className="mx-auto w-full max-w-6xl px-4 py-16 text-center sm:px-6">
            <h2 className="text-balance text-3xl font-semibold text-foreground sm:text-4xl">
              Stop losing meetings to bad notes.
            </h2>
            <a
              href="/sign-up"
              className="mt-8 inline-flex items-center justify-center rounded-md bg-primary px-6 py-3 text-base font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              Get started - it's free to try
            </a>
            <p className="mt-3 text-sm text-muted-foreground">No credit card required.</p>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-3">
            <img src="/queu-wordmark-dark.svg" alt="Queu" className="h-5 dark:hidden" />
            <img src="/queu-wordmark-light.svg" alt="Queu" className="hidden h-5 dark:block" />
            <span>© 2026 Queu</span>
          </div>
          <div className="flex items-center gap-4">
            <a href="/help" className="transition-colors hover:text-foreground">
              Help
            </a>
            <a href="/privacy" className="transition-colors hover:text-foreground">
              Privacy
            </a>
            <a href="/terms" className="transition-colors hover:text-foreground">
              Terms
            </a>
            <a href="mailto:hello@queu.app" className="transition-colors hover:text-foreground">
              Contact
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
