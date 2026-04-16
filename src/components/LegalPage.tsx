import { useEffect, useState } from 'react';

const PRIVACY_POLICY = `# Privacy Policy

**Last updated: April 16, 2026**

Queu ("we," "us," or "our") operates queu.app. This Privacy Policy explains what information we collect, how we use it, and your rights regarding that information.

By using Queu, you agree to the collection and use of information as described in this policy.

---

## 1. Information We Collect

### Account Information
When you sign up, we collect your name, email address, and profile photo via Clerk, our authentication provider. We do not store passwords — authentication is handled entirely by Clerk.

### Meeting and Calendar Data
If you connect your Google Calendar, we access your calendar events to display upcoming meetings in the app. We store the following meeting information in our database:
- Meeting title, date, time, and duration
- Attendee names and email addresses (from your calendar)
- Zoom meeting links (extracted from calendar events)
- Meeting notes, agendas, and summaries you create in Queu

We do not store your raw Google Calendar data beyond what you choose to bring into Queu.

### Zoom Data
If you connect your Zoom account, we access Zoom meeting recordings and transcripts on your request. We store:
- Zoom OAuth tokens (encrypted, used to fetch recordings on your behalf)
- Meeting transcripts you import into Queu

We only fetch Zoom data when you explicitly request it. We do not continuously monitor your Zoom account.

### Tasks and Workspace Data
We store tasks, projects, categories, notes, and workspace settings you create within Queu. This data is associated with your account and workspace.

### Brain Dump Data
When you use the Brain Dump feature, your spoken or typed input is sent to OpenAI for processing. We store the transcript and the resulting structured items (tasks and notes) in our database. We do not use your Brain Dump content to train AI models.

### Usage Data
We may collect basic usage information such as feature interactions and error logs for the purpose of improving the product. We do not use third-party analytics trackers.

---

## 2. How We Use Your Information

We use the information we collect to:

- Provide and operate the Queu service
- Sync and display your calendar meetings
- Generate AI-powered meeting prep and summaries via OpenAI
- Process and organize Brain Dump input
- Send transactional emails (invite notifications, account-related messages)
- Debug errors and improve product reliability

We do not sell your data. We do not use your data for advertising.

---

## 3. Third-Party Services

Queu uses the following third-party services to operate:

| Service | Purpose | Data shared |
|---|---|---|
| Clerk | Authentication and user accounts | Name, email, profile photo |
| Supabase | Database and storage | All app data you create |
| OpenAI | AI features (meeting prep, brain dump) | Meeting context, transcript text |
| Google Calendar API | Calendar sync | OAuth token, calendar events |
| Zoom API | Transcript and recording access | OAuth token, recording data |
| Vercel | Web app hosting | Web traffic logs |
| Railway | Backend API hosting | API request logs |

Each third party has its own privacy policy. We encourage you to review them.

---

## 4. Data Retention

- Your account data is retained as long as your account is active.
- If you delete your account, we will delete your personal data within 30 days.
- Zoom and Google OAuth tokens are deleted immediately when you disconnect those integrations.
- You may request deletion of specific data (meetings, tasks, etc.) at any time from within the app or by contacting us.

---

## 5. Data Security

We use industry-standard security practices including:
- Encrypted connections (HTTPS/TLS) for all data in transit
- Row-level security (RLS) on our database so users can only access their own data
- OAuth tokens stored with encryption at rest via Supabase
- Authentication managed by Clerk, which is SOC 2 certified

---

## 6. Your Rights

You have the right to:
- **Access** the personal data we hold about you
- **Correct** inaccurate data
- **Delete** your account and associated data
- **Export** your data
- **Disconnect** third-party integrations (Google, Zoom) at any time from Settings

To exercise any of these rights, contact us at privacy@queu.app.

---

## 7. Children's Privacy

Queu is not intended for use by anyone under the age of 13. We do not knowingly collect personal information from children. If you believe we have collected information from a child, contact us immediately.

---

## 8. Changes to This Policy

We may update this Privacy Policy from time to time. We will notify you of material changes by updating the "Last updated" date at the top of this page. Continued use of Queu after changes constitutes acceptance of the updated policy.

---

## 9. Contact

If you have questions about this Privacy Policy, contact us at:

**Email:** privacy@queu.app
**Website:** https://queu.app`;

const TERMS_OF_SERVICE = `# Terms of Service

**Last updated: April 16, 2026**

These Terms of Service ("Terms") govern your use of Queu, operated by Queu ("we," "us," or "our") at queu.app. By creating an account or using Queu, you agree to these Terms.

---

## 1. What Queu Is

Queu is a meeting preparation and debrief tool that helps individuals and teams organize their meetings, tasks, and follow-ups with the help of AI. It connects to your Google Calendar and Zoom account to surface relevant context before and after meetings.

---

## 2. Your Account

- You must provide accurate information when creating your account.
- You are responsible for maintaining the security of your account.
- You may not share your account credentials or allow others to access your account.
- You must be at least 13 years old to use Queu.
- You are responsible for all activity that occurs under your account.

---

## 3. Acceptable Use

You agree not to:

- Use Queu for any unlawful purpose
- Attempt to gain unauthorized access to other users' data
- Reverse engineer, decompile, or attempt to extract the source code of Queu
- Use automated scripts or bots to access Queu in ways that abuse the service
- Upload content that is illegal, harmful, threatening, or violates third-party rights
- Misrepresent your identity or affiliation

---

## 4. Third-Party Integrations

Queu integrates with Google Calendar and Zoom. By connecting these services, you authorize Queu to access data from those services on your behalf as described in our Privacy Policy.

- You can disconnect any integration at any time from Settings.
- Your use of Google's services is also governed by Google's Terms of Service.
- Your use of Zoom's services is also governed by Zoom's Terms of Service.
- We are not responsible for the availability or behavior of third-party services.

---

## 5. AI Features

Queu uses OpenAI to power features including meeting preparation, summaries, and Brain Dump processing. By using these features:

- You understand that AI-generated content may not be accurate or complete.
- You should review AI output before acting on it.
- You agree not to use AI features to generate harmful, misleading, or illegal content.
- Your content may be sent to OpenAI for processing as described in our Privacy Policy.

---

## 6. Your Data

- You own the data you create in Queu (meetings, tasks, notes, etc.).
- You grant Queu a limited license to store and process your data for the purpose of providing the service.
- We do not sell your data to third parties.
- You can export or delete your data at any time. See our Privacy Policy for details.

---

## 7. Service Availability

- We aim to keep Queu available and reliable, but we do not guarantee uninterrupted access.
- We may perform maintenance, apply updates, or temporarily suspend the service with or without notice.
- We are not liable for any losses caused by service interruptions.

---

## 8. Pricing and Payment

Queu is currently in beta and free to use. When paid plans are introduced:

- Pricing and terms will be communicated clearly before any charges occur.
- You will have the opportunity to review and accept updated terms before being charged.
- Refund policies will be stated at the time of purchase.

---

## 9. Termination

- You may delete your account at any time from Settings.
- We reserve the right to suspend or terminate accounts that violate these Terms.
- Upon termination, your data will be deleted in accordance with our Privacy Policy.

---

## 10. Disclaimer of Warranties

Queu is provided "as is" without warranties of any kind, express or implied. We do not warrant that the service will be error-free, secure, or meet your specific requirements. Use Queu at your own risk.

---

## 11. Limitation of Liability

To the maximum extent permitted by law, Queu and its operators shall not be liable for any indirect, incidental, special, consequential, or punitive damages arising from your use of the service, even if advised of the possibility of such damages.

Our total liability to you for any claim arising from use of Queu shall not exceed the amount you paid us in the 12 months preceding the claim (or $100 if you have not paid anything).

---

## 12. Changes to These Terms

We may update these Terms from time to time. We will notify you of material changes by updating the "Last updated" date and, where appropriate, notifying you via email or in-app. Continued use of Queu after changes constitutes acceptance of the updated Terms.

---

## 13. Governing Law

These Terms are governed by the laws of the State of Illinois, United States, without regard to conflict of law principles.

---

## 14. Contact

If you have questions about these Terms, contact us at:

**Email:** legal@queu.app
**Website:** https://queu.app`;

function renderMarkdown(text: string): string {
  return text
    .replace(/^# (.+)$/gm, '<h1 class="text-3xl font-bold text-foreground mb-2 mt-8 first:mt-0">$1</h1>')
    .replace(/^## (.+)$/gm, '<h2 class="text-xl font-semibold text-foreground mt-8 mb-3">$2</h2>')
    .replace(/^### (.+)$/gm, '<h3 class="text-base font-semibold text-foreground mt-5 mb-2">$1</h3>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/^---$/gm, '<hr class="border-border my-6" />')
    .replace(/^\| (.+) \|$/gm, (match) => {
      const cells = match.slice(2, -2).split(' | ');
      return `<tr>${cells.map(c => `<td class="border border-border px-3 py-2 text-sm">${c}</td>`).join('')}</tr>`;
    })
    .replace(/^(<tr>.+<\/tr>\n?)+/gm, (match) => `<table class="w-full border-collapse border border-border rounded my-4">${match}</table>`)
    .replace(/^- (.+)$/gm, '<li class="ml-4 list-disc text-muted-foreground">$1</li>')
    .replace(/(<li.+<\/li>\n?)+/g, (match) => `<ul class="space-y-1 my-3">${match}</ul>`)
    .replace(/\n\n/g, '</p><p class="text-muted-foreground leading-relaxed mb-4">')
    .replace(/^(?!<[h|u|t|h|l|p])(.+)$/gm, '<p class="text-muted-foreground leading-relaxed mb-4">$1</p>');
}

interface LegalPageProps {
  page: 'privacy' | 'terms';
}

export function LegalPage({ page }: LegalPageProps) {
  const content = page === 'privacy' ? PRIVACY_POLICY : TERMS_OF_SERVICE;
  const title = page === 'privacy' ? 'Privacy Policy' : 'Terms of Service';

  useEffect(() => {
    document.title = `${title} — Queu`;
  }, [title]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Header */}
      <header className="border-b border-border sticky top-0 bg-background/95 backdrop-blur z-10">
        <div className="max-w-3xl mx-auto px-6 py-4 flex items-center justify-between">
          <a href="/" className="flex items-center gap-2 font-bold text-lg text-foreground hover:opacity-80 transition-opacity">
            <div className="w-7 h-7 bg-primary rounded-lg flex items-center justify-center">
              <span className="text-primary-foreground text-xs font-bold">Q</span>
            </div>
            Queu
          </a>
          <nav className="flex items-center gap-4 text-sm text-muted-foreground">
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
          dangerouslySetInnerHTML={{ __html: renderMarkdown(content) }}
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
