# UClient

Client outreach CRM for UConsulting at UCLA. Companies, people, emails, calls, files and next steps in one place, with reminders and a pipeline that survives leadership changes.

- **Site:** https://joerose-7.github.io/uclient/
- **Demo, no sign-in, made-up data:** https://joerose-7.github.io/uclient/?demo=1
- **How to use it:** the Handbook page inside the site

No client data is stored in this repository. It lives in the database, which only answers people on the UClient team list.

## How it is built
| Part | Where | Notes |
| --- | --- | --- |
| Website | `index.html`, `style.css`, `js/`, on GitHub Pages | Plain files, no build step. Edit and commit to publish. |
| Demo data | `demo.js` | Invented companies. |
| Database and access rules | `supabase/schema.sql` | Tables start with `crm_`. Shares a Supabase project and Google login with UConnect, with a separate team list. |
| AI helper | `supabase/functions/uclient-ai` | Off until a director turns it on in Settings. |
| Monday digest and Slack | `supabase/functions/uclient-digest` | Not deployed or scheduled. Steps below. |

## Roles
| Role | Can do |
| --- | --- |
| Director | Everything, including team, templates, settings and deleting |
| CR member | Add and work leads |
| Exec | See everything, change nothing |
| PM | See only the client they are set as PM for |

Being on UConnect's member list does not give access to UClient.

## Turning on AI
Settings, AI, Turn AI on. It uses the `ANTHROPIC_API_KEY` secret already in the Supabase project, so agree on funding first. Set the monthly limit per person on the same page.

The same page has a quality switch. **Economy** (the default) uses Claude Haiku for briefs and call summaries, about 3¢ a brief, and keeps emails on Claude Sonnet. **Standard** uses Sonnet for everything, about 10¢ a brief. These are estimates from list prices.

## Turning on the Monday digest and Slack
1. Launch UClient in Settings.
2. Create a [Resend](https://resend.com) key for a domain the club owns, and a Slack incoming webhook for the channel.
3. In Supabase, Edge Functions, Secrets, add `RESEND_API_KEY`, `DIGEST_FROM`, `SLACK_WEBHOOK_URL`, `UCLIENT_URL` and a long random `DIGEST_SECRET`.
4. Deploy with `supabase functions deploy uclient-digest --no-verify-jwt`.
5. In the SQL editor: `update crm_settings set value = 'true' where key = 'digest_enabled';`
6. In Supabase, Integrations, Cron, add a Monday morning job that POSTs to the function with the header `x-digest-secret`.

It writes only to people on the team list. It never writes to clients.

## Handing it over
Inside the site: Settings, Handover. Technically, the next team also needs:
- Owner access to the Supabase project (Organization, Team)
- Admin access to this GitHub repository, or a transfer to a club account
- The Google sign-in client, in Google Cloud, if the club moves to its own project

## If something breaks
- **Someone cannot sign in:** check their exact Google address in Settings, Team.
- **The site is blank after an edit:** revert the last commit in GitHub.
- **Data was lost:** restore from the latest backup (Settings, Handover). Download one every quarter.
