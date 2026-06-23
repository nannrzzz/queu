import { useEffect } from 'react';
import '../styles/landing.css';

/**
 * Public landing page rendered at `/` for signed-out visitors.
 *
 * Structure ported from the Claude Fable design (June 2026). Styles live in
 * `src/styles/landing.css` and are scoped under `.landing` / `.landing-nav` /
 * `.landing-footer` so they don't leak into the authenticated app shell.
 */

const QueuLockup = ({ darkDots = false }: { darkDots?: boolean }) => (
  <a className="lockup" href="/" aria-label="Queu home">
    <svg width="34" height="34" viewBox="0 0 96 96" aria-hidden="true">
      <circle cx="36.5" cy="36.5" r="24" fill="none" stroke={darkDots ? '#A78BFA' : '#7C3AED'} strokeWidth="8" />
      <line x1="45.5" y1="45.5" x2="63.5" y2="63.5" stroke={darkDots ? '#A78BFA' : '#7C3AED'} strokeWidth="8" strokeLinecap="round" />
      <circle cx="73.5" cy="73.5" r="5" fill={darkDots ? '#FBBF24' : '#F59E0B'} />
      <circle cx="84" cy="84" r="3.5" fill={darkDots ? '#FBBF24' : '#F59E0B'} />
    </svg>
    <span className="word">Queu</span>
    <span className="dots" aria-hidden="true"><i /><i /><i /></span>
  </a>
);

const QueueDots = () => (
  <span className="qdots" aria-hidden="true"><i /><i /><i /></span>
);

export function LandingPage() {
  useEffect(() => {
    document.title = 'Queu — Projects, tasks, meetings & notes. One queue, with AI on your side.';

    // Scroll-reveal animation — fall back to instant visible when reduced motion is preferred.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.querySelectorAll('.landing .reveal').forEach((el) => el.classList.add('in'));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('in');
            io.unobserve(e.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    document.querySelectorAll('.landing .reveal').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <div className="landing">
      <nav className="landing-nav" aria-label="Primary">
        <div className="wrap nav-in">
          <QueuLockup />
          <div className="nav-links">
            <a href="#lifecycle">How it works</a>
            <a href="#features">Features</a>
            <a href="#ai">AI</a>
            <a href="#pricing">Pricing</a>
            <a href="/help">Help</a>
            <a className="btn btn-ghost btn-nav" href="/sign-in">Sign in</a>
            <a className="btn btn-primary btn-nav" href="/sign-up">Start free</a>
          </div>
        </div>
      </nav>

      <header className="hero">
        <div className="wrap hero-grid">
          <div>
            <span className="eyebrow"><QueueDots /> Meetings · Tasks · Projects · AI</span>
            <h1>Your whole workweek, <span className="q-accent">in one queue.</span></h1>
            <p className="sub">
              Queu connects the meetings on your calendar to the tasks they create and the notes that explain them —
              then hands the busywork to AI. Prep faster, capture everything, follow up without thinking about it.
            </p>
            <div className="hero-ctas">
              <a className="btn btn-primary" href="/sign-up">Start free →</a>
              <a className="btn btn-ghost" href="#ai">See the AI connection</a>
            </div>
            <p className="micro">Free plan included · 14-day Pro trial on signup · Works for business and personal</p>
            <div className="queue-line" aria-hidden="true">
              <span /><span /><span /><span /><span /><span />
            </div>
          </div>

          <div className="mock-stack">
            <div className="app-card" role="img" aria-label="Mockup of the Queu home feed showing today's meetings and tasks">
              <div className="app-head">
                <div className="app-greet">Good morning ☀️</div>
                <div className="app-date">Friday, June 12 · 2 meetings · 4 tasks due</div>
                <div className="pillbar">
                  <span className="pill on">Today</span>
                  <span className="pill">This Week</span>
                  <span className="pill">Project</span>
                </div>
              </div>
              <div className="app-body">
                <div>
                  <div className="widget-label">Meetings</div>
                  <div className="meet">
                    <div>
                      <div className="t">Client sync<span className="badge-rec">Recurring</span></div>
                      <div className="when">10:30 AM · 3 attendees</div>
                    </div>
                    <button className="prep-btn" tabIndex={-1} type="button">Prep →</button>
                  </div>
                  <div className="meet">
                    <div>
                      <div className="t">Q3 planning</div>
                      <div className="when">2:00 PM · Conference room</div>
                    </div>
                    <button className="prep-btn" tabIndex={-1} type="button">Prep →</button>
                  </div>
                </div>
                <div>
                  <div className="widget-label">Due today</div>
                  <div className="task done"><span className="box" /><span className="t">Send revised proposal</span><span className="cat client">Client</span></div>
                  <div className="task"><span className="box" /><span className="t">Review attribution report</span><span className="cat ops">Ops</span></div>
                  <div className="task"><span className="box" /><span className="t">Book dentist appointment</span><span className="cat client">Personal</span></div>
                </div>
              </div>
            </div>

            <div className="chat-card" role="img" aria-label="Mockup of an AI assistant answering a question using Queu data">
              <div className="chat-head"><span className="dot" /> Claude · connected to Queu</div>
              <div className="bub user">What's on my plate today?</div>
              <div className="bub ai">
                You've got <b>2 meetings</b> and <b>4 tasks due</b>. Next up: Client sync at 10:30 — want me to pull
                your prep notes?
              </div>
            </div>
          </div>
        </div>
      </header>

      <section className="lifecycle" id="lifecycle">
        <div className="wrap center reveal">
          <span className="eyebrow"><QueueDots /> The meeting lifecycle</span>
          <h2>Before. During. After.<br />Nothing falls out of line.</h2>
          <p className="sub">
            Most tools handle one slice of a meeting. Queu runs the whole sequence — so prep, notes, and follow-ups stay
            attached to the work they belong to.
          </p>
          <div className="steps">
            <div className="step reveal">
              <div className="sdot">1</div>
              <div className="kicker">Before</div>
              <h3>Prep in minutes, not mornings</h3>
              <p>
                Open any meeting and Queu pulls attendees, linked tasks, and notes from past occurrences. Tap{' '}
                <strong>AI Prep</strong> and it drafts an agenda from the context. Add questions and action items in a
                single sweep.
              </p>
            </div>
            <div className="step reveal">
              <div className="sdot">2</div>
              <div className="kicker">After</div>
              <h3>Debrief without the typing</h3>
              <p>
                Paste a Zoom or Meet transcript and AI extracts the summary, outcomes, and action items. Or capture a
                quick structured debrief yourself — topics, decisions, open loops — in under a minute.
              </p>
            </div>
            <div className="step reveal">
              <div className="sdot">3</div>
              <div className="kicker">Forever after</div>
              <h3>Follow-through, automated</h3>
              <p>
                Action items become real tasks, linked to the meeting, with attendees notified. Automation rules create
                recurring prep tasks the moment a matching meeting hits your calendar. The loop closes itself.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section id="features">
        <div className="wrap center reveal">
          <span className="eyebrow"><QueueDots /> Everything in between</span>
          <h2>One home for the rest of your work, too</h2>
          <p className="sub">
            Tasks, projects, and notes aren't separate apps bolted together — they share one system, one search, and one
            daily view.
          </p>
          <div className="grid6">
            <div className="feat reveal">
              <div className="ic">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#7C3AED" strokeWidth="2" strokeLinecap="round">
                  <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 3" />
                </svg>
              </div>
              <h3>A Home Feed that knows the time</h3>
              <p>Morning brief, afternoon focus, evening debrief. Your day's meetings and due tasks in one modular view you can rearrange per workspace.</p>
            </div>
            <div className="feat reveal">
              <div className="ic">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#F59E0B" strokeWidth="2" strokeLinecap="round">
                  <rect x="3" y="4" width="5" height="16" rx="1.5" />
                  <rect x="10" y="4" width="5" height="10" rx="1.5" />
                  <rect x="17" y="4" width="4" height="13" rx="1.5" />
                </svg>
              </div>
              <h3>Projects with a pulse</h3>
              <p>Every project gets a Kanban board and a live health row — meetings, task progress, last met, blockers — so weekly review takes a glance, not an hour.</p>
            </div>
            <div className="feat reveal">
              <div className="ic">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#7C3AED" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M13 2L4.5 13.5h6L9.5 22 19 9.5h-6L13 2z" />
                </svg>
              </div>
              <h3>Brain Dump</h3>
              <p>One tap captures whatever's in your head — mid-meeting, mid-commute. It lands in an inbox you process later, so nothing gets lost holding the thought.</p>
            </div>
            <div className="feat reveal">
              <div className="ic">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#F59E0B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 12h7M4 6h13M4 18h9" />
                </svg>
              </div>
              <h3>Automations</h3>
              <p>"Every meeting titled 1:1 creates a Review open items task." Set the rule once; Queu does it forever. Recurring busywork, retired.</p>
            </div>
            <div className="feat reveal">
              <div className="ic">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#7C3AED" strokeWidth="2" strokeLinecap="round">
                  <rect x="3" y="5" width="18" height="16" rx="2" />
                  <path d="M3 9h18M8 3v4M16 3v4" />
                </svg>
              </div>
              <h3>Weekly Digest</h3>
              <p>Every Friday, a structured in-app review of what happened, what shipped, and what's still open — the retro that writes itself. Email delivery comes with Pro.</p>
            </div>
            <div className="feat reveal">
              <div className="ic">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#F59E0B" strokeWidth="2" strokeLinecap="round">
                  <circle cx="8" cy="9" r="3.5" />
                  <circle cx="16.5" cy="14.5" r="3.5" />
                  <path d="M3 20c.8-2.6 2.7-4 5-4M12 20c.8-2.2 2.4-3.4 4.5-3.4" />
                </svg>
              </div>
              <h3>Work and life, separated</h3>
              <p>Workspaces keep contexts clean — one for work, one for life, switch in a tap. Bring your own categories, projects, and templates to each.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="mcp" id="ai">
        <div className="wrap reveal">
          <div className="center">
            <span className="eyebrow"><QueueDots /> The part nobody else has</span>
            <h2>Your AI can finally see your work</h2>
            <p className="sub" style={{ marginInline: 'auto' }}>
              Most AI assistants are brilliant and blind — they don't know what's on your calendar or your task list.
              Connect Queu to any AI that accepts MCP and they do. Ask real questions, get real answers, delegate real
              changes.
            </p>
          </div>
          <div className="mcp-grid">
            <div className="term" role="img" aria-label="Mockup of an AI assistant creating a task in Queu via MCP">
              <div className="term-head"><span className="dot" /> Claude Desktop · Queu connector</div>
              <div className="bub user">Create a task to review the Smith proposal by Friday.</div>
              <div className="toolcall">
                <span className="fn">queu.create_task</span>(title: "Review Smith proposal", due: "Fri Jun 19"){' '}
                <span className="ok">✓</span>
              </div>
              <div className="bub ai">
                Done — <b>Review Smith proposal</b> is in your <b>Client Work</b> project, due Friday. You have a
                Client sync that morning; want me to link it to the meeting?
              </div>
            </div>
            <div>
              <div className="mcp-points">
                <div className="mcp-point">
                  <span className="pd" aria-hidden="true" />
                  <div>
                    <h3>Connect in one click</h3>
                    <p>
                      Add Queu as a custom connector in Claude — no tokens to copy. Other MCP clients connect with a
                      single API key. You choose what the AI can do: read, write, or full admin.
                    </p>
                  </div>
                </div>
                <div className="mcp-point">
                  <span className="pd" aria-hidden="true" />
                  <div>
                    <h3>Let AI build your workspace</h3>
                    <p>
                      Say "onboard me to Queu" and your assistant interviews you for five minutes, then builds your
                      categories, projects, templates, and starter tasks. Setup, skipped.
                    </p>
                  </div>
                </div>
                <div className="mcp-point">
                  <span className="pd" aria-hidden="true" />
                  <div>
                    <h3>Free to try, on every plan</h3>
                    <p>
                      Every account can connect an AI for read-only access to tasks, meetings, and projects. Writes —
                      creating and updating on your behalf — come with Pro, and you get 14 days of it free.
                    </p>
                  </div>
                </div>
              </div>
              <div className="clients" aria-label="Compatible AI clients">
                <span className="client-chip">Claude.ai</span>
                <span className="client-chip">Claude Desktop</span>
                <span className="client-chip">Cursor</span>
                <span className="client-chip">Zed</span>
                <span className="client-chip">+ any MCP client</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="pricing" id="pricing">
        <div className="wrap center reveal">
          <span className="eyebrow"><QueueDots /> Pricing</span>
          <h2>Start free. Stay free, or go Pro.</h2>
          <p className="sub">
            Every signup includes a 14-day Pro trial — full AI, full write access, no charge until day 14. Cancel any
            time before then and pay nothing.
          </p>
          <div className="plans">
            <div className="plan reveal">
              <h3>Free</h3>
              <div className="price">$0</div>
              <div className="for">For getting your week in order</div>
              <ul>
                <li>Up to 3 workspaces</li>
                <li>Meetings, tasks, notes, Kanban &amp; calendar sync</li>
                <li>Brain Dump, automations, templates &amp; in-app Weekly Digest</li>
                <li className="amber">Connect your AI — read-only via MCP</li>
              </ul>
              <a className="btn btn-ghost" href="/sign-up">Start free</a>
            </div>
            <div className="plan hot reveal">
              <span className="flag">Most popular</span>
              <h3>Pro</h3>
              <div className="price">$19<small>/mo</small></div>
              <div className="for">For running work and life on Queu</div>
              <ul>
                <li>Unlimited workspaces</li>
                <li>In-app AI Assistant — auto-prep, auto-debrief &amp; morning briefing</li>
                <li className="amber">MCP write access — your AI creates &amp; updates for you</li>
                <li>Higher AI rate limits</li>
                <li>Weekly Digest delivered to your inbox</li>
                <li>14-day free trial, cancel anytime</li>
              </ul>
              <a className="btn btn-primary" href="/sign-up">Start 14-day free trial</a>
            </div>
            <div className="plan reveal">
              <h3>Team</h3>
              <div className="price">$19<small>/seat/mo</small></div>
              <div className="for">For teams of 3 or more</div>
              <ul>
                <li>Everything in Pro, per user</li>
                <li>Shared workspaces &amp; team visibility</li>
                <li>Admin &amp; member controls</li>
                <li className="amber">Pooled AI caps across the team</li>
              </ul>
              <a className="btn btn-ghost" href="/sign-up">Get started</a>
            </div>
          </div>
        </div>
      </section>

      <section id="faq">
        <div className="wrap center reveal">
          <span className="eyebrow"><QueueDots /> Questions</span>
          <h2>Fair questions, straight answers</h2>
          <div className="faq-list" style={{ textAlign: 'left' }}>
            <details>
              <summary>Do I need Google Calendar for Queu to be useful?</summary>
              <p>The meeting features — prep, debrief, agendas, automations — light up once your Google Calendar is connected, and that takes about thirty seconds. Tasks, notes, projects, and Brain Dump all work fully without it.</p>
            </details>
            <details>
              <summary>What can a connected AI actually do with my data?</summary>
              <p>Exactly as much as you grant, and nothing more. When you connect, you choose the access level: read only (see tasks, meetings, projects), write (create and update them), or admin (set up workspaces). You can change or revoke it any time from Settings.</p>
            </details>
            <details>
              <summary>What happens when my 14-day trial ends?</summary>
              <p>Your account drops to the Free plan — nothing is deleted. You keep your workspaces, tasks, meetings, and notes. The in-app AI Assistant switches off and your connected AI goes read-only until you upgrade.</p>
            </details>
            <details>
              <summary>Is this for work, or can I run my personal life on it too?</summary>
              <p>Both, by design. Workspaces keep them separate so a Work account and a Personal account live side by side. One subscription covers every workspace.</p>
            </details>
            <details>
              <summary>How is billing handled?</summary>
              <p>Through Stripe Checkout. Queu never sees or stores your card number — Stripe handles the payment page, and your trial isn't charged until day 14. Cancel from Settings → Billing whenever you like; your plan stays active until the end of the period you've paid for.</p>
            </details>
          </div>
        </div>
      </section>

      <section className="final">
        <div className="wrap center reveal">
          <div className="qdots" aria-hidden="true"><i /><i /><i /></div>
          <h2>Get your week in line.</h2>
          <p className="sub">Set up your first workspace in two minutes — or connect Claude and let it do the setup for you.</p>
          <a className="btn btn-primary" href="/sign-up">Start free →</a>
          <p className="micro">Free plan included · 14-day Pro trial · No charge until day 14</p>
        </div>
      </section>

      <footer className="landing-footer">
        <div className="wrap foot-in">
          <QueuLockup darkDots />
          <div className="foot-links">
            <a href="#features">Features</a>
            <a href="#ai">AI</a>
            <a href="#pricing">Pricing</a>
            <a href="/help">Help</a>
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
          </div>
          <div className="copyright">© 2026 Queu · queu.app</div>
        </div>
      </footer>
    </div>
  );
}
