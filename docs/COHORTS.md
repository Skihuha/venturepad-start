# Hub and accelerator cohorts

*Written 2026-12-24. Replaces the old accelerator tier document.*

A hub runs its programme on VenturePrep: founders get the tools paid for them, the team sees who moved since day one
and who needs a hand, and MyGee prepares the next step for both. A founder decides what the programme sees.

## Who does what

| Person | Where | Can |
|---|---|---|
| VenturePrep admin | Admin › Programmes | Make a cohort, set dates, places and packages, invite the team, start, end, close, delete. Sees people and usage, not founders' decks, pitches or trackers |
| Programme admin | `/portal` | Invite founders, plan, sessions, attendance, notes, mentors, report |
| Mentor | `/portal` | The same view for the startups given to them; no emails and no invites |
| Founder | Home and `/programme` | Steps, sessions, notes, asking for help, sharing switches, who opened their page, leaving |

## Rules the server keeps

- Sharing starts off. Progress, tracker counts and business numbers are three separate switches, checked on every read.
  Full reports are shared one at a time. Opens are logged and shown to the founder.
- The three programme pitches use the same investor, stage and weights for everyone. Only the first try counts.
- Joint figures need five startups that share.
- MyGee prepares; nothing is sent, saved or shared until the person says yes, and then once.
- Staff can read for `access_days` (90) after the end. Only VenturePrep can delete a cohort, after closing it.

## Emails

Session reminders 07:37 daily, the founder's plan and the team's brief Monday 08:07, what moved Friday 16:07 (Nairobi). Checkpoints close and
cohorts end at 01:23. Scheduled by the migrations when the job secrets are in the database.

## Test accounts

Admin › Programmes › Test cohort. Give an inbox you can open and choose a password; eight accounts are made and shown:
`you+vp-hub@…`, `you+vp-mentor@…`, `you+vp-f1@…` to `you+vp-f6@…`. Making it again starts it over. They are left out of analytics and can't contact
real people. Everything in them is made up and named "Test".

| Account | Startup | What it shows |
|---|---|---|
| f1 | Test Shamba Credit | The one doing well: three deck reviews, most steps done |
| f2 | Test AfyaLink | Behind on the tracker |
| f3 | Test Soko Cart | Slow progress, a to-do past its date |
| f4 | Test Maji Meter | Never finished the starting line |
| f5 | Test Darasa | Asked for help |
| f6 | Test Jua Grid | Shares nothing |

## Automatic tests

| What | Command |
|---|---|
| Rules in the database | `supabase/tests/run.sh` (`cohort_test.sql`, `rls_isolation_test.sql`) |
| Logic | Deno tests in `_shared/` (`cohort-core_test.ts`), Vitest `test/cohort.test.ts` |
| Functions, start to end | `supabase/tests/gee-stack/cohort_e2e_test.ts` on the local stack |
| The whole journey in a browser | `supabase/tests/gee-stack/cohort_browser.mjs` (how to start it is at the top of the file) |

## Checklist by hand

Use a private window per person. Make the test cohort first.

**1. VenturePrep admin (your own account)**
- [ ] Admin › Programmes › Make the test cohort. Eight addresses appear and the card says Running, 6 of 25.
- [ ] New cohort: make one, invite yourself as programme admin at another address. The email arrives and its link opens the invite.
- [ ] In the test cohort press Manage: people, dates, limits. No deck, pitch or tracker of a founder is shown.
- [ ] Send the Monday email, the Friday email and the session reminders. They arrive at your inbox, each once.

**2. Joining**
- [ ] As the new programme admin, choose a password from the email's link, confirm the address if asked, and land in the portal.
- [ ] People: paste a line `email, startup, name` with an address of yours. The person is listed under Waiting to join.
- [ ] Open that invite signed in as someone else: it says who the invite is for and doesn't let you in.
- [ ] Open it as the right person: all three sharing switches are off. Join. My programme opens and the package shows at the top.
- [ ] Open the same link again: it can't be used twice.

**3. A founder's programme (f1)**
- [ ] Home shows the programme card and MyGee's prepared work.
- [ ] My programme shows day, steps, sessions, notes and progress since day one.
- [ ] Review a deck in Deck Doctor: the step and the score move on their own.
- [ ] Add an investor in the tracker and move them to contacted: the counts change.

**4. The programme pitch (the founder who joined in part 2)**
- [ ] Open "Starting pitch". It says it counts and uses one practice. Finish it: the step is ticked and the score is on My programme.
- [ ] Try it again: the first score stays.
- [ ] Press "Share with …" on the debrief. The hub can open it; without it, it can't.

**5. MyGee**
- [ ] f1: say yes to the follow-up. The tracker has it logged, and the card can't be used twice.
- [ ] f3: set the follow-up date from the card. The tracker shows the date.
- [ ] In chat write "remind me to follow up with Test Investor 1 on Friday". A card appears. Nothing changes until you say yes.
- [ ] Press Not now on a card: it goes and doesn't come straight back.
- [ ] Hub: open "Check in with …", change the words, send. The founder gets your words, not the first draft.
- [ ] Plan › switch off "MyGee prepares work for this cohort": no new cards for this cohort.

**6. Running it (hub)**
- [ ] Today lists Test Darasa first (asked for help). Open, answer, mark as answered: it leaves the list.
- [ ] Sessions: plan one for a few minutes from now with a link. f1 presses "I'm coming". Mark attendance.
- [ ] Write a note and a to-do for f1. f1 sees both with your name and ticks the to-do; you see it ticked.
- [ ] Startups: Test Jua Grid says "Not shared" everywhere.

**7. Mentor**
- [ ] Sees two startups only, no People page and no Report.
- [ ] Assign another startup from the hub: it appears for the mentor.

**8. Privacy**
- [ ] f1 opens "Who opened your page" and finds the hub's admin.
- [ ] f1 switches progress off: the hub's page shows "Not shared" after a refresh.
- [ ] As f2, paste f1's `/portal/…/startups/…` address: it's refused.
- [ ] A founder leaves: the hub sees nothing new and the package ends.

**9. Proof**
- [ ] Report: figures with fewer than five startups say "Too few to say". Download the spreadsheet. Print: dark on white, no menus.
- [ ] Admin: end the test cohort. The hub still reads the report; founders keep their own work.
- [ ] Close it: the hub can't open it. Delete it. Make the test cohort again: it starts clean.

**10. Phone**
- [ ] Do parts 3, 5 and 6 on a phone. Nothing scrolls sideways and nothing is stuck under the bottom menu.
