# Privacy Policy

**Last updated: June 10, 2026**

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

We only fetch Zoom data when you explicitly request it. We do not continuously monitor your Zoom account. Zoom data is used solely to populate your in-app meeting context and is never shared with third parties beyond the AI processors disclosed below.

### Tasks and Workspace Data
We store tasks, projects, categories, notes, and workspace settings you create within Queu. This data is associated with your account and workspace.

### Brain Dump Data
When you use the Brain Dump feature, your spoken or typed input is sent to OpenAI for processing. Audio recordings are transcribed via OpenAI's Whisper API and are not retained by OpenAI for model training (per OpenAI's API data usage policy). We store the resulting transcript and the structured items (tasks and notes) Queu extracts from it in our database.

### Billing and Payment Data
When you subscribe to a paid plan, payment is processed by **Stripe**. We do not store your full payment card details on our servers — Stripe handles all card data under PCI DSS Level 1 compliance. We store and process the following billing data:
- Stripe customer ID and subscription ID associated with your account
- Subscription tier (Free, Pro, Team), seat count, and add-ons
- Subscription status (active, past_due, canceled, etc.) and renewal dates
- A minimal record of each Stripe webhook event Queu receives, scrubbed of customer email, name, address, phone, IP address, and card details before storage. We retain only the operational fields needed for idempotency and entitlement state (event id, type, subscription/customer IDs, status, period boundaries, metadata).
- Invoice receipts and renewal notifications are sent to you by Stripe directly using the email on your Clerk account.

### AI Access Tokens and MCP Activity
If you generate a Personal Access Token (PAT) or authorize a third-party application via OAuth to access your Queu data through the Model Context Protocol (MCP), we store:
- The token's hashed value (never the raw token), creation date, last-used timestamp, expiry, and revocation status
- An audit log of MCP tool calls made with the token, including tool name, arguments summary, status (success / denied / rate-limited), and timestamp

The MCP audit log is visible to you at Settings → API and is used to help you detect and investigate misuse of tokens you've issued.

### Usage Data
We may collect basic usage information such as feature interactions and error logs for the purpose of improving the product. We do not use third-party analytics trackers, advertising pixels, or session-replay tools.

---

## 2. How We Use Your Information

We use the information we collect to:

- Provide and operate the Queu service
- Sync and display your calendar meetings
- Generate AI-powered meeting prep and summaries via OpenAI
- Process and organize Brain Dump input
- Process subscription payments and manage your entitlements
- Send transactional emails (invite notifications, account-related messages, billing receipts via Stripe)
- Maintain MCP audit logs so you can monitor third-party access to your data
- Debug errors and improve product reliability

We do not sell your data. We do not use your data for advertising. **We do not use your content to train AI models.**

---

## 3. Google API Services User Data — Limited Use Disclosure

Queu's use and transfer to any other app of information received from Google APIs adheres to the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including the **Limited Use** requirements.

Specifically:
- **Calendar data we access:** events from calendars you select, including title, start/end time, attendees, location, and the description field (to extract Zoom/meeting links).
- **What we use it for:** displaying your upcoming meetings inside the Queu app, providing AI-generated meeting prep and debrief summaries, and applying user-configured auto-assignment rules to organize meetings into projects/workspaces.
- **Where it goes:** Google Calendar data is stored in our Supabase database and, when you invoke an AI feature, the relevant subset (meeting title, attendees, your notes) is sent to OpenAI for processing.
- **Human access:** we do not permit any human at Queu to read the contents of your Google Calendar data, except (a) with your explicit consent for support purposes, (b) for security investigations, (c) to comply with applicable law, or (d) in aggregated/anonymized form for product analytics.
- **No transfers to others:** we do not transfer Google Calendar data to any third party except the OpenAI processing described above and the cloud infrastructure providers (Supabase, Railway, Vercel) that operate Queu on our behalf under their own data-processing agreements.
- **No advertising:** we do not use Google Calendar data for serving advertisements.

---

## 4. Zoom Data — Use and Retention

Queu integrates with Zoom under the Zoom Marketplace developer terms. When you connect your Zoom account:

- **What we access:** your Zoom user profile (for identification), your cloud recordings list, and the transcript text for recordings you explicitly import into Queu.
- **What we use it for:** populating the "Debrief" view of a meeting with the transcript so you can generate AI summaries and action items.
- **Retention:** Zoom transcripts you import are stored alongside your meeting record in our database until you delete the meeting or your account. Zoom OAuth tokens are stored encrypted at rest and are deleted immediately when you disconnect Zoom from Settings or revoke the integration from your Zoom Marketplace dashboard.
- **No re-distribution:** we do not share Zoom recordings or transcripts with any third party beyond OpenAI (only when you invoke an AI feature that processes them) and the cloud infrastructure providers operating Queu on our behalf.

---

## 5. Third-Party Services

Queu uses the following third-party services to operate:

| Service | Purpose | Data shared |
|---|---|---|
| **Clerk** | Authentication and user accounts | Name, email, profile photo |
| **Supabase** | Database and storage | All app data you create |
| **Stripe** | Payment processing and subscription billing | Stripe customer ID, subscription ID, billing email (passed to Stripe by Clerk), payment card data (collected and stored by Stripe under PCI DSS — never by us) |
| **OpenAI** | AI features (meeting prep, debrief, brain dump) | Meeting context, transcript text, brain-dump audio |
| **Google Calendar API** | Calendar sync | OAuth token, calendar events |
| **Zoom API** | Transcript and recording access | OAuth token, recording data |
| **Vercel** | Web app hosting | Web traffic logs |
| **Railway** | Backend API hosting | API request logs |
| **Resend** | Transactional email delivery (invites, debrief summaries) | Recipient email, message body |

When you connect a third-party AI assistant or MCP client (e.g. Claude Desktop, ChatGPT Connectors, Cursor) to your Queu account, that application receives the data it requests through the API tools you grant it access to. That data leaves Queu's systems and is subject to the third party's privacy policies.

Each third party has its own privacy policy. We encourage you to review them.

---

## 6. Data Retention

- Your account data is retained as long as your account is active.
- If you delete your account, we will delete your personal data within 30 days, except where we are required to retain it for legal, tax, or accounting purposes (for example, Stripe transaction records have a 7-year retention obligation under US tax law).
- Zoom and Google OAuth tokens are deleted immediately when you disconnect those integrations.
- Personal Access Tokens and OAuth access tokens are revoked immediately when you revoke them at Settings → API, and the underlying hash + audit log are kept for 90 days after revocation for security investigation purposes.
- The `stripe_events` audit log retains scrubbed Stripe webhook events for 24 months for billing reconciliation; PII was already stripped at ingestion time (see Section 1, Billing and Payment Data).
- You may request deletion of specific data (meetings, tasks, etc.) at any time from within the app or by contacting us.

---

## 7. Data Security

We use industry-standard security practices including:

- Encrypted connections (HTTPS/TLS) for all data in transit
- Row-level security (RLS) on our database so users can only access their own data
- OAuth tokens stored with encryption at rest in our Supabase database
- Personal Access Tokens stored as one-way SHA-256 hashes — we cannot recover the raw token after issuance
- Authentication managed by Clerk, which is SOC 2 Type II certified
- Payment processing managed by Stripe, which is PCI DSS Level 1 certified
- Service-role-only access to billing-sensitive tables (`stripe_events`, `account_billing`, `workspace_ai_state`) so they are not exposed to the client SDK even with a valid user session
- PII scrubbing of Stripe webhook payloads before storage (we never persist customer emails, names, addresses, phone numbers, IPs, or card details from Stripe events)
- Rate limiting on all AI and authentication endpoints, keyed to the verified Clerk user id rather than IP, to mitigate targeted abuse

No system is perfectly secure, and we cannot guarantee absolute security. If we become aware of a data incident that affects you, we will notify you in accordance with applicable law.

---

## 8. International Users

Queu is operated from the United States. If you access Queu from outside the United States, your data will be transferred to and processed in the United States. By using Queu, you consent to this transfer.

For users in the European Economic Area, United Kingdom, or Switzerland: you have rights under GDPR including access, rectification, erasure, restriction, portability, and objection. See Section 9.

For users in California: you have rights under the CCPA including knowing what personal information is collected, deletion, and opting out of sale of personal information (we do not sell personal information).

---

## 9. Your Rights

You have the right to:

- **Access** the personal data we hold about you
- **Correct** inaccurate data
- **Delete** your account and associated data
- **Export** your data
- **Disconnect** third-party integrations (Google, Zoom, AI assistants) at any time from Settings
- **Cancel** your subscription at any time from Settings → Billing → Manage in Stripe (subscriptions remain active until the end of the current billing period; we do not pro-rate)
- **Revoke** any Personal Access Token or OAuth grant at any time from Settings → API

To exercise any of these rights, contact us at hello@queu.app.

---

## 10. Children's Privacy

Queu is not intended for use by anyone under the age of 13. We do not knowingly collect personal information from children. If you believe we have collected information from a child, contact us immediately.

---

## 11. Changes to This Policy

We may update this Privacy Policy from time to time. We will notify you of material changes by updating the "Last updated" date at the top of this page. Continued use of Queu after changes constitutes acceptance of the updated policy.

---

## 12. Contact

If you have questions about this Privacy Policy, contact us at:

**Email:** hello@queu.app
**Website:** https://queu.app
