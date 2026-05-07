# Privacy Policy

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
| **Clerk** | Authentication and user accounts | Name, email, profile photo |
| **Supabase** | Database and storage | All app data you create |
| **OpenAI** | AI features (meeting prep, brain dump) | Meeting context, transcript text |
| **Google Calendar API** | Calendar sync | OAuth token, calendar events |
| **Zoom API** | Transcript and recording access | OAuth token, recording data |
| **Vercel** | Web app hosting | Web traffic logs |
| **Railway** | Backend API hosting | API request logs |

When you connect a third-party AI assistant or MCP client (e.g. Claude Desktop, ChatGPT Connectors) to your Queu account, that application receives the data it requests through the API tools you grant it access to. That data leaves Queu's systems and is subject to the third party's privacy policies.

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

To exercise any of these rights, contact us at hello@queu.app.

---

## 7. Children's Privacy

Queu is not intended for use by anyone under the age of 13. We do not knowingly collect personal information from children. If you believe we have collected information from a child, contact us immediately.

---

## 8. Changes to This Policy

We may update this Privacy Policy from time to time. We will notify you of material changes by updating the "Last updated" date at the top of this page. Continued use of Queu after changes constitutes acceptance of the updated policy.

---

## 9. Contact

If you have questions about this Privacy Policy, contact us at:

**Email:** hello@queu.app
**Website:** https://queu.app
