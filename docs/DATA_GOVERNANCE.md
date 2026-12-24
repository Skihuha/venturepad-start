# Data governance

*Written 2026-12-21. Tables and columns: `DATA_DICTIONARY.md`. Operations: `RUNBOOK.md`.*
Lines marked **To decide** need the owner's answer; everything else describes what the system does.

## Who is responsible

| Role | Today | Does |
|---|---|---|
| Data owner | The founder of VenturePrep | Decides what is collected, kept and shared |
| Administrators | Accounts with the `admin` role | Support, corrections, publishing market data |
| People | Each account holder | Own their profile, files, reports and tracker |

**To decide:** name one person who answers privacy requests, and register with Kenya's Office of the Data Protection Commissioner if the Data Protection Act requires it for this business. Get legal advice on both.

## Classes of data

| Class | What | Rule |
|---|---|---|
| Restricted | Vault files and page text, data rooms, term sheets, tracker notes, Founder DNA, simulator transcripts, `gee_facts`, payments, sessions and keys | Owner only. Never in logs, issues or test data |
| Personal | Names, emails, phone numbers, sign-in history, analytics tied to an account | Owner and admins. Kept only as long as below |
| Internal | AI usage, error logs, settings, audit log | Admins and the server |
| Market | Investors, companies, rounds, calls, events | From public sources, each with a link. Read through metered functions, not downloaded |
| Public | Prices, countries, exchange rates, published articles and reports | Everyone |

People at funds (`investor_team`, `investor_contacts`, `founders`) are personal data even though the sources are public: keep the source link, and remove a person who asks (`admin_remove_investor_person` also stops them coming back).

## How long data is kept

| Data | Kept | Done by |
|---|---|---|
| Guest Founder DNA runs and emails | 30 days | `run_data_retention` nightly |
| Analytics, page visits, email log, sign-in history | 12 months | same |
| Error logs | 90 days after they are resolved, 12 months at most | same |
| Data-quality results | 180 days | `run_data_quality` |
| Job-run history | 14 days | `job-history-prune` |
| Programme records (`cohort_*`) | The programme's team can read them until `access_days` (90) after the end; then nobody but VenturePrep, until VenturePrep deletes the cohort | `cohort_nightly`, Admin › Programmes |
| Programme invites nobody accepted | 30 days after they expire | `cohort_nightly` |
| Work MyGee prepared (`gee_tasks`) | 12 months | nightly |
| Backups | 30 days | GitHub artifact expiry |
| Payments and invoices | Kept after the account goes, without the link to the person | Accounting records |
| Everything else a person made | Until they delete it or their account | `account-delete` |

After an account is deleted its data can stay in backups for up to 30 days. Say so in the privacy page.

## What people can do

- **Get their data:** Settings → Account → Download my data (`export_my_data`, 5 a day). It runs as the person, so row-level security limits it to their own rows. It holds at most 5,000 rows per table and doesn't include files.
- **Correct it:** the profile and Vault are editable. For market data, "Report an error" on any round or profile; fixed reports are listed on the profile (`data_corrections`).
- **Delete it:** Settings → Account → Delete account. Removes files, rows and the sign-in. Foreign keys to the sign-in now remove anything the function misses.
- **Consent:** email choices are in `email_prefs`; being visible to investors is off until the founder turns it on (`founder_profiles.visible_to_investors`).
- **Programmes:** a founder in a cohort chooses three switches (`cohort_sharing`), all off at first; the server checks them on every read, so switching one off takes effect at once. Full reports are shared one at a time (`cohort_report_shares`). Opens are logged and shown to the founder (`cohort_access_log`). VenturePrep's admins see set-up, people and usage, not decks, pitches or trackers. Joint figures need five startups.
- **To decide:** the date and version of the terms and privacy policy a person accepted at sign-up isn't stored. Add `terms_version` and `accepted_at` when the policy next changes.

## Trail

- `admin_audit_log`: every admin change, and every change to roles, payments, packages and settings.
- `deal_sources`, `deal_facts`, `company_facts`, `gee_facts`: the source and words behind each fact.
- `data_quality_results`: what the nightly checks found.

## Administrators

Two-step sign-in for every admin (`admin_mfa_required`), the smallest number of admins that works, and a review of the list every quarter. Production is read-only from tools; schema changes go through a migration.

## Collect less

Ask before adding a personal field: which feature uses it, and when is it deleted? Don't copy a person's email into a new table; join to the account.

## Where data is

The database and files are in Supabase, Ireland (`eu-west-1`). Founders are mostly in Kenya, Nigeria and elsewhere in Africa, so this is a transfer out of their countries: the privacy page must say so. AI requests go to the AI provider, emails to Resend, payments to Paystack, hosting to Vercel, and encrypted backups to GitHub. Keep that list current in the privacy page.
