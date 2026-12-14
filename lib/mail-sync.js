'use strict';
/**
 * mail-sync.js — M3: turn job-search emails into board updates.
 *
 * Reading Gmail and classifying each message is done by a Claude session (the daily
 * "job-hunt-mail-sync" scheduled task, through the Gmail and Google Calendar connectors). That
 * session hands this module one item per relevant message; this module decides what changes
 * on the board, and does it the same way a button would: through setStatus, with cause
 * "email", so every change shows its email in the job's History and can be undone.
 *
 * An item:
 *   { messageId, threadId?, date, from, subject, url?, kind, company, title?, jobId?, summary?,
 *     interview?: { start, end?, timeZone?, location?, calendarEventId?, needsBooking? } }
 * kind: confirmation | rejection | screening | interview | assessment | offer | outreach | other
 *
 * Rules (the M3 gate is "zero silent wrong rejections"):
 *   - Moves only go forward (applied → screening → interview → offer). An email never moves a
 *     job backward, and never touches an offer, withdrawn or dismissed job.
 *   - A rejection is applied only when the job is matched unambiguously; otherwise it waits
 *     in the review tray for you to assign.
 *   - A company with no job on the board gets one (source "email"), so the funnel counts every
 *     application, including ones made outside the dashboard.
 *   - Recruiter outreach, and anything that matches more than one job, goes to the review tray.
 *   - Every processed message id is remembered, so a re-run never applies an email twice.
 *   - Applied jobs with no email or change for GHOST_DAYS become "ghosted" (undoable).
 */
const store = require('./db');
const { norm } = require('./watchlist');

const KINDS = ['confirmation', 'rejection', 'screening', 'interview', 'assessment', 'offer', 'outreach', 'other'];
const TARGET = { confirmation: 'applied', screening: 'screening', assessment: 'screening', interview: 'interview', offer: 'offer', rejection: 'rejected' };
const RANK = { new: 0, backlog: 0, interested: 1, applied: 2, screening: 3, interview: 4, offer: 5 };
const FROZEN = ['offer', 'withdrawn', 'dismissed'];
const GHOST_DAYS = 30;
const KEEP_PROCESSED = 5000;
const META = { processed: 'mail.processed', review: 'mail.review', runs: 'mail.runs', interviews: 'mail.interviews' };

const TITLE_STOP = new Set(['the', 'and', 'of', 'for', 'a', 'an', 'to', 'in', 'at', 'm', 'f', 'd', 'x', 'role', 'position', 'job']);
function titleTokens(s) {
  return new Set(String(s || '').toLowerCase().split(/[^a-z0-9+]+/).filter((w) => w && !TITLE_STOP.has(w)));
}

/** Overlap of the two titles' words, relative to the shorter one (0..1). */
function titleScore(a, b) {
  const A = titleTokens(a); const B = titleTokens(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const w of A) if (B.has(w)) n += 1;
  return n / Math.min(A.size, B.size);
}

/** Same company? Exact after normalising, or one name contains the other (≥ 4 chars). */
function sameCompany(a, b) {
  const x = norm(a); const y = norm(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return short.length >= 4 && long.includes(short);
}

const isActive = (j) => store.APPLIED_OR_LATER.includes(j.status) || j.status === 'interested';

/**
 * Find the job an email is about.
 * → { job, how: 'id'|'title'|'company' } or { job: null, how: 'none'|'ambiguous'|'other-role', candidates }
 */
function matchJob(db, item) {
  if (item.jobId) {
    const j = store.getJob(db, item.jobId);
    if (j) return { job: j, how: 'id' };
  }
  const cands = store.allJobs(db).filter((j) => sameCompany(j.company, item.company));
  if (!cands.length) return { job: null, how: 'none', candidates: [] };
  const brief = (list) => list.map((j) => ({ id: j.id, title: j.title, status: j.status }));

  if (item.title) {
    const scored = cands.map((j) => ({ j, t: titleScore(item.title, j.title) })).filter((s) => s.t >= 0.6);
    if (scored.length) {
      const best = Math.max(...scored.map((s) => s.t));
      const top = scored.filter((s) => s.t === best);
      if (top.length === 1) return { job: top[0].j, how: 'title' };
      const act = top.filter((s) => isActive(s.j));
      if (act.length === 1) return { job: act[0].j, how: 'title' };
      return { job: null, how: 'ambiguous', candidates: brief(top.map((s) => s.j)) };
    }
    // The email names a role we don't have for this company.
    const act = cands.filter(isActive);
    if (!act.length) return { job: null, how: 'none', candidates: [] };
    return { job: null, how: 'other-role', candidates: brief(act) };
  }
  const act = cands.filter(isActive);
  if (act.length === 1) return { job: act[0], how: 'company' };
  if (!act.length) return { job: null, how: 'none', candidates: [] };
  return { job: null, how: 'ambiguous', candidates: brief(act) };
}

function emailRef(item) {
  return { messageId: item.messageId, subject: item.subject || null, from: item.from || null, date: item.date || null, url: item.url || null };
}

/** A job for an application the board didn't know about. */
function createJob(db, item, now) {
  const base = `email:${norm(item.company)}:${norm(item.title || 'role')}`;
  let id = base; let n = 2;
  while (store.getJob(db, id)) id = `${base}:${n++}`;
  const at = now.toISOString();
  store.insertJob(db, {
    id, title: item.title || '(role from email)', company: item.company, source: 'email', status: 'new',
    firstSeen: at, lastSeen: at, updatedAt: at, notes: item.summary || null,
  });
  store.addEvent(db, { jobId: id, at, kind: 'created', to: 'new', cause: 'email', data: { email: emailRef(item) } });
  return store.getJob(db, id);
}

function validDate(s, fallback) {
  const d = s ? new Date(s) : null;
  return d && !Number.isNaN(d.getTime()) ? d : fallback;
}

/**
 * Apply one email to a job: log it, then move the status forward if the email warrants it.
 * → { action: 'moved'|'logged', from, to }
 */
function applyToJob(db, job, item, now) {
  const target = TARGET[item.kind];
  const data = { email: emailRef(item), summary: item.summary || null };
  const at = validDate(item.date, now);
  let to = null;
  if (target && !FROZEN.includes(job.status)) {
    if (target === 'rejected') to = job.status === 'rejected' ? null : 'rejected';
    else if (job.status === 'rejected' || job.status === 'ghosted') {
      // Came back to life, but only on news newer than the rejection (backfills arrive out of order).
      const newer = at.getTime() > (Date.parse(job.updatedAt || '') || 0);
      to = target !== 'applied' && newer ? target : null;
    }
    else if ((RANK[target] ?? -1) > (RANK[job.status] ?? -1)) to = target;
  }
  if (to) {
    // An application confirmed by email goes through "applied" first, so appliedAt is set.
    if (to !== 'applied' && to !== 'rejected' && !job.appliedAt && (RANK[job.status] ?? 0) < RANK.applied) {
      store.setStatus(db, job.id, 'applied', { cause: 'email', now: at, data });
    }
    store.setStatus(db, job.id, to, { cause: 'email', now: at, data });
    return { action: 'moved', from: job.status, to };
  }
  store.addEvent(db, { jobId: job.id, at: at.toISOString(), kind: 'email', cause: 'email', data: { ...data, kind: item.kind } });
  return { action: 'logged', from: job.status, to: job.status };
}

function remember(db, key, list, max) {
  store.setMeta(db, key, list.slice(-max));
}

function recordInterview(db, job, item) {
  if (!item.interview) return;
  const list = store.getMeta(db, META.interviews, []);
  const key = `${job.id}|${item.interview.start || item.messageId}`;
  const prev = list.find((x) => x.key === key);
  const entry = {
    key, jobId: job.id, company: job.company, title: job.title, messageId: item.messageId,
    start: item.interview.start || null, end: item.interview.end || null, timeZone: item.interview.timeZone || null,
    location: item.interview.location || null, needsBooking: Boolean(item.interview.needsBooking),
    calendarEventId: item.interview.calendarEventId || (prev && prev.calendarEventId) || null,
  };
  if (prev) Object.assign(prev, entry); else list.push(entry);
  remember(db, META.interviews, list, 200);
}

/**
 * Process the items of one sync run.
 * opts: { now, ghostDays (0 = off), dryRun }
 * → { at, processed, skipped, moved: [...], logged: [...], created: [...], review: [...], ghosted: [...], ignored }
 */
function applyItems(db, items, opts = {}) {
  const now = opts.now || new Date();
  const ghostDays = opts.ghostDays ?? GHOST_DAYS;
  const out = { at: now.toISOString(), processed: 0, skipped: 0, moved: [], logged: [], created: [], review: [], ghosted: [], ignored: 0 };
  const run = () => {
    const done = new Set(store.getMeta(db, META.processed, []));
    const review = store.getMeta(db, META.review, []);
    for (const raw of items || []) {
      const item = { ...raw, kind: String(raw.kind || 'other').toLowerCase() };
      if (!item.messageId) throw new Error('Every item needs a messageId.');
      if (!KINDS.includes(item.kind)) throw new Error(`Unknown kind "${item.kind}" (one of: ${KINDS.join(', ')}).`);
      if (done.has(item.messageId)) { out.skipped += 1; continue; }
      done.add(item.messageId);
      out.processed += 1;
      const label = { company: item.company || null, title: item.title || null, kind: item.kind, subject: item.subject || null };

      if (item.kind === 'other' || !item.company) { out.ignored += 1; continue; }
      if (item.kind === 'outreach') {
        review.push({ ...item, reason: 'Recruiter outreach: not tied to an application', addedAt: out.at });
        out.review.push({ ...label, reason: 'outreach' });
        continue;
      }
      let { job, how, candidates } = matchJob(db, item);
      if (!job && (how === 'none' || (how === 'other-role' && item.kind === 'confirmation'))) {
        job = createJob(db, item, validDate(item.date, now));
        how = 'created';
        out.created.push({ ...label, jobId: job.id });
      }
      if (!job) {
        const reason = how === 'other-role'
          ? `Names a role not on the board for ${item.company}; you have: ${candidates.map((c) => c.title).join('; ')}`
          : `Matches ${candidates.length} jobs at ${item.company}`;
        review.push({ ...item, reason, candidates, addedAt: out.at });
        out.review.push({ ...label, reason });
        continue;
      }
      const r = applyToJob(db, job, item, now);
      recordInterview(db, job, item);
      const row = { ...label, jobId: job.id, jobTitle: job.title, match: how, from: r.from, to: r.to };
      (r.action === 'moved' ? out.moved : out.logged).push(row);
    }
    remember(db, META.processed, [...done], KEEP_PROCESSED);
    remember(db, META.review, review, 500);
    if (ghostDays > 0) out.ghosted = ghostStale(db, ghostDays, now);
    const runs = store.getMeta(db, META.runs, []);
    runs.push({ at: out.at, processed: out.processed, moved: out.moved.length, created: out.created.length, review: out.review.length, ghosted: out.ghosted.length });
    remember(db, META.runs, runs, 100);
  };
  if (opts.dryRun) {
    db.exec('BEGIN');
    try { run(); } finally { db.exec('ROLLBACK'); }
  } else store.tx(db, run);
  return out;
}

/** Applied jobs with no email or change for `days` → ghosted. */
function ghostStale(db, days, now = new Date()) {
  const cutoff = now.getTime() - days * 864e5;
  const lastAt = Object.fromEntries(db.prepare('SELECT job_id, MAX(at) AS at FROM events WHERE job_id IS NOT NULL GROUP BY job_id').all().map((r) => [r.job_id, r.at]));
  const out = [];
  for (const j of store.allJobs(db)) {
    if (j.status !== 'applied' || !j.appliedAt) continue;
    const last = Math.max(Date.parse(j.appliedAt) || 0, Date.parse(lastAt[j.id] || '') || 0);
    if (last && last < cutoff) {
      store.setStatus(db, j.id, 'ghosted', { cause: 'email', now, data: { ghost: `No email or change in ${days} days` } });
      out.push({ jobId: j.id, company: j.company, title: j.title });
    }
  }
  return out;
}

/** Resolve a review-tray item: assign it to a job (applies it), or dismiss it (jobId null). */
function resolveReview(db, messageId, jobId, { now = new Date() } = {}) {
  return store.tx(db, () => {
    const review = store.getMeta(db, META.review, []);
    const i = review.findIndex((r) => r.messageId === messageId);
    if (i < 0) { const e = new Error('That email is not in the review tray.'); e.status = 404; throw e; }
    const [item] = review.splice(i, 1);
    store.setMeta(db, META.review, review);
    if (!jobId) return { dismissed: true };
    const job = store.getJob(db, jobId);
    if (!job) { const e = new Error(`No job "${jobId}".`); e.status = 404; throw e; }
    const r = applyToJob(db, job, item, now);
    recordInterview(db, job, item);
    return { dismissed: false, ...r, job: store.getJob(db, jobId) };
  });
}

/**
 * What a sync run needs to know before it reads the inbox: when the last run was, which
 * messages are already done, and the jobs and interviews it might touch.
 */
function context(db, { now = new Date() } = {}) {
  const runs = store.getMeta(db, META.runs, []);
  const last = runs.length ? runs[runs.length - 1] : null;
  const jobs = store.allJobs(db).filter((j) => isActive(j) || ['rejected', 'ghosted'].includes(j.status))
    .map((j) => ({ id: j.id, company: j.company, title: j.title, status: j.status, appliedAt: j.appliedAt }));
  const soon = now.getTime() - 864e5;
  return {
    now: now.toISOString(),
    lastRunAt: last ? last.at : null,
    processedMessageIds: store.getMeta(db, META.processed, []).slice(-1000),
    pipeline: jobs,
    upcomingInterviews: store.getMeta(db, META.interviews, []).filter((x) => !x.start || Date.parse(x.start) >= soon),
    reviewTray: store.getMeta(db, META.review, []).length,
    kinds: KINDS,
  };
}

/** For the dashboard: last run, review tray, upcoming interviews. */
function mailStatus(db, { now = new Date() } = {}) {
  const runs = store.getMeta(db, META.runs, []);
  const soon = now.getTime() - 2 * 36e5;
  return {
    lastRun: runs.length ? runs[runs.length - 1] : null,
    review: store.getMeta(db, META.review, []).map((r) => ({
      messageId: r.messageId, date: r.date, from: r.from, subject: r.subject, url: r.url, kind: r.kind,
      company: r.company, title: r.title, summary: r.summary, reason: r.reason, candidates: r.candidates || [],
    })),
    interviews: store.getMeta(db, META.interviews, [])
      .filter((x) => x.needsBooking || (x.start && Date.parse(x.start) >= soon))
      .sort((a, b) => (Date.parse(a.start) || Infinity) - (Date.parse(b.start) || Infinity)),
  };
}

module.exports = { KINDS, GHOST_DAYS, META, titleScore, sameCompany, matchJob, applyItems, ghostStale, resolveReview, context, mailStatus };
