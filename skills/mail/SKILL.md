---
name: job-hunt-mail-sync
description: Daily email sync for the Job Hunt board (M3). Reads job-search emails through the Gmail connector, classifies them, updates the board (applied / screening / interview / offer / rejected, ghosted after 30 silent days) and puts interviews on Google Calendar. Every change is logged with its email and can be undone.
---

# Email sync (M3)

Runs once a day as the desktop scheduled task **Job hunt email sync** (Claude Code, with the
Gmail and Google Calendar connectors). It can also be run by hand: ask Claude to "run the job
hunt email sync".

Gmail is read-only here: the sync never sends, replies, labels, archives or deletes mail.
Calendar events it creates have no guests and send no notifications.

## Workflow (what the session does)

1. `node skills/mail/mail.js context` → `lastRunAt`, `processedMessageIds`, `pipeline` (jobs
   it may touch), `upcomingInterviews`.
2. Search Gmail from `lastRunAt` minus 1 day (first run: the last 45 days), e.g.
   `after:YYYY/MM/DD (application OR applying OR applied OR interview OR candidacy OR "next steps"
   OR offer OR assessment OR recruiter OR unfortunately OR "move forward") -category:promotions
   -category:social`, plus `from:(greenhouse-mail.io OR ashbyhq.com OR lever.co OR myworkday.com
   OR smartrecruiters.com OR workablemail.com OR bamboohr.com OR comeet-notifications.com)`.
   Page through all results. Skip ids in `processedMessageIds`, mail you sent, and newsletters,
   job alerts, LeetCode digests, bank mail and anything else not about one of your applications.
3. Read each candidate thread (`get_thread`) and classify every new message from the employer:

   | kind | when |
   |------|------|
   | `confirmation` | "we received your application" (LinkedIn "your application was sent to X" counts) |
   | `rejection` | "not moving forward", "decided to pursue other candidates", position filled |
   | `screening` | a recruiter / phone screen invitation, or a screen being scheduled |
   | `interview` | a technical, hiring-manager, panel or onsite interview (invite, scheduling, calendar invite) |
   | `assessment` | a take-home, test or questionnaire to complete |
   | `offer` | an offer |
   | `outreach` | a recruiter reaching out about a role you did not apply to |
   | `other` | about the application but no change (reminders, "still reviewing", retention notices) |

   Extract `company` (the employer, not the ATS), `title` (the role as written, if stated) and
   a one-line `summary`. For screening/interview with a concrete time, fill `interview`
   `{ start, end, timeZone, location }` (ISO 8601 with offset; a meeting link goes in
   `location`). If the email asks you to pick a time, set `interview.needsBooking: true`.
   When unsure between two kinds, choose the weaker one (`other` over `rejection`). When you
   are sure which `pipeline` job an email is about but its title differs (a recruiter calls the
   role something else), set `jobId` to that job's id.
4. Calendar: for each interview with a concrete time, `list_events` around that time. If an
   event for it already exists (the recruiter's invite, or one from an earlier run), use its id;
   otherwise `create_event` on the primary calendar: summary `Interview: <Company> — <Title>`,
   the time, the location / link, a description with the email subject and Gmail link, a
   30-minute popup reminder, `notificationLevel: NONE`, no attendees. Put the id in
   `interview.calendarEventId`.
5. Write the items as a JSON array (fields: `messageId, threadId, date, from, subject, url,
   kind, company, title, summary, interview?`) to a temp file and run
   `node skills/mail/mail.js apply <file> --dry-run`; check the plan, then run it without
   `--dry-run`.
6. Report: what moved (from → to), jobs added, interviews (and whether each is on the calendar
   or needs booking), items left in the review tray, and jobs ghosted.

## What the board does with an item (lib/mail-sync.js)

- Moves only forward; never touches offer, withdrawn or dismissed jobs.
- A rejection is applied only to an unambiguous match. Anything that matches several jobs,
  names a different role than the one tracked, or is recruiter outreach goes to the
  **review tray** (dashboard → Email panel → *Apply to job* / *Dismiss*).
- An application the board didn't know about gets a job (source `email`).
- Every change is a status event with cause `email` and the email attached (job → History);
  `u` / Undo reverts it. Message ids are remembered, so re-runs never double-apply.
- Applied jobs with no email or change for 30 days become `ghosted` (`--ghost-days 0` turns
  it off for one run).
