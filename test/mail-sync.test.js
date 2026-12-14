'use strict';
const test = require('node:test');
const assert = require('node:assert');
const store = require('../lib/db');
const mail = require('../lib/mail-sync');

const NOW = new Date('2026-12-14T12:00:00Z');

function board(jobs) {
  const db = store.open(':memory:');
  for (const j of jobs) store.insertJob(db, { status: 'new', ...j });
  return db;
}
const msg = (id, fields) => ({ messageId: id, date: '2026-12-13T10:00:00Z', from: 'no-reply@ashbyhq.com', subject: 's', ...fields });

test('titles and company names match loosely but not wildly', () => {
  assert.equal(mail.titleScore('Solutions Engineer', 'GTM Solutions Engineer'), 1);
  assert.ok(mail.titleScore('Sales Engineer', 'Account Executive') < 0.6);
  assert.ok(mail.sameCompany('Clay Labs', 'Clay'));
  assert.ok(mail.sameCompany('Leo AI', 'Leo AI'));
  assert.ok(!mail.sameCompany('AI', 'OpenAI'));
});

test('a confirmation moves a triaged job to applied with the email in its history', () => {
  const db = board([{ id: 'j1', company: 'Clay', title: 'GTM Solutions Engineer', status: 'interested' }]);
  const out = mail.applyItems(db, [msg('m1', { kind: 'confirmation', company: 'Clay Labs', title: 'Solutions Engineer' })], { now: NOW, ghostDays: 0 });
  assert.equal(out.moved.length, 1);
  const j = store.getJob(db, 'j1');
  assert.equal(j.status, 'applied');
  assert.equal(j.appliedAt, '2026-12-13T10:00:00.000Z');
  const [e] = store.events(db, { jobId: 'j1', kind: 'status' });
  assert.equal(e.cause, 'email');
  assert.equal(e.data.email.messageId, 'm1');
});

test('the same message is never applied twice', () => {
  const db = board([{ id: 'j1', company: 'Acme', title: 'Sales Engineer', status: 'applied', appliedAt: '2026-12-01T00:00:00Z' }]);
  const items = [msg('m1', { kind: 'interview', company: 'Acme', title: 'Sales Engineer' })];
  mail.applyItems(db, items, { now: NOW, ghostDays: 0 });
  const second = mail.applyItems(db, items, { now: NOW, ghostDays: 0 });
  assert.equal(second.skipped, 1);
  assert.equal(store.events(db, { jobId: 'j1', kind: 'status' }).length, 1);
});

test('moves only go forward; an older confirmation after an interview is just logged', () => {
  const db = board([{ id: 'j1', company: 'Acme', title: 'Sales Engineer', status: 'interview', appliedAt: '2026-12-01T00:00:00Z' }]);
  const out = mail.applyItems(db, [msg('m1', { kind: 'confirmation', company: 'Acme', title: 'Sales Engineer' })], { now: NOW, ghostDays: 0 });
  assert.equal(out.logged.length, 1);
  assert.equal(store.getJob(db, 'j1').status, 'interview');
  assert.equal(store.events(db, { jobId: 'j1', kind: 'email' }).length, 1);
});

test('an interview email for an untracked application creates the job and walks it through applied', () => {
  const db = board([]);
  const out = mail.applyItems(db, [msg('m1', { kind: 'interview', company: 'Initrode', title: 'Solutions Consultant',
    interview: { start: '2026-12-15T15:00:00-05:00', end: '2026-12-15T15:30:00-05:00', calendarEventId: 'ev1' } })], { now: NOW, ghostDays: 0 });
  assert.equal(out.created.length, 1);
  const j = store.getJob(db, out.created[0].jobId);
  assert.equal(j.status, 'interview');
  assert.ok(j.appliedAt);
  const st = mail.mailStatus(db, { now: NOW });
  assert.equal(st.interviews.length, 1);
  assert.equal(st.interviews[0].calendarEventId, 'ev1');
});

test('an ambiguous rejection waits in the review tray and changes nothing', () => {
  const db = board([
    { id: 'a', company: 'Acme', title: 'Sales Engineer', status: 'applied', appliedAt: '2026-12-01T00:00:00Z' },
    { id: 'b', company: 'Acme', title: 'Solutions Engineer', status: 'applied', appliedAt: '2026-12-01T00:00:00Z' },
  ]);
  const out = mail.applyItems(db, [msg('m1', { kind: 'rejection', company: 'Acme' })], { now: NOW, ghostDays: 0 });
  assert.equal(out.review.length, 1);
  assert.equal(store.getJob(db, 'a').status, 'applied');
  assert.equal(store.getJob(db, 'b').status, 'applied');
  const r = mail.resolveReview(db, 'm1', 'b', { now: NOW });
  assert.equal(r.to, 'rejected');
  assert.equal(mail.mailStatus(db).review.length, 0);
  store.undo(db, 'b');
  assert.equal(store.getJob(db, 'b').status, 'applied');
});

test('a rejection for a different role than the one tracked goes to review', () => {
  const db = board([{ id: 'a', company: 'Acme', title: 'Sales Engineer', status: 'applied', appliedAt: '2026-12-01T00:00:00Z' }]);
  const out = mail.applyItems(db, [msg('m1', { kind: 'rejection', company: 'Acme', title: 'Account Executive' })], { now: NOW, ghostDays: 0 });
  assert.equal(out.review.length, 1);
  assert.equal(store.getJob(db, 'a').status, 'applied');
});

test('offers and withdrawn jobs are never touched; outreach goes to review; dry run changes nothing', () => {
  const db = board([{ id: 'o', company: 'Acme', title: 'Sales Engineer', status: 'offer', appliedAt: '2026-12-01T00:00:00Z' }]);
  const out = mail.applyItems(db, [
    msg('m1', { kind: 'rejection', company: 'Acme', title: 'Sales Engineer' }),
    msg('m2', { kind: 'outreach', company: 'Initech' }),
    msg('m3', { kind: 'other' }),
  ], { now: NOW, ghostDays: 0 });
  assert.equal(store.getJob(db, 'o').status, 'offer');
  assert.equal(out.review.length, 1);
  assert.equal(out.ignored, 1);
  const db2 = board([{ id: 'j', company: 'Acme', title: 'Sales Engineer', status: 'applied', appliedAt: '2026-12-01T00:00:00Z' }]);
  const dry = mail.applyItems(db2, [msg('m1', { kind: 'rejection', company: 'Acme' })], { now: NOW, dryRun: true, ghostDays: 0 });
  assert.equal(dry.moved.length, 1);
  assert.equal(store.getJob(db2, 'j').status, 'applied');
  assert.equal(mail.context(db2, { now: NOW }).processedMessageIds.length, 0);
});

test('an old interview email does not revive a job rejected after it; a newer one does', () => {
  const db = board([{ id: 'j', company: 'Acme', title: 'SE', status: 'rejected', appliedAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-25T00:00:00Z' }]);
  mail.applyItems(db, [msg('m1', { kind: 'interview', company: 'Acme', title: 'SE', date: '2026-11-20T00:00:00Z' })], { now: NOW, ghostDays: 0 });
  assert.equal(store.getJob(db, 'j').status, 'rejected');
  mail.applyItems(db, [msg('m2', { kind: 'interview', company: 'Acme', title: 'SE', date: '2026-12-10T00:00:00Z' })], { now: NOW, ghostDays: 0 });
  assert.equal(store.getJob(db, 'j').status, 'interview');
});

test('applied jobs with 30 days of silence are ghosted; recent email activity keeps them alive', () => {
  const db = board([
    { id: 'old', company: 'Acme', title: 'SE', status: 'applied', appliedAt: '2026-10-01T00:00:00Z' },
    { id: 'heard', company: 'Initech', title: 'SE', status: 'applied', appliedAt: '2026-10-01T00:00:00Z' },
    { id: 'new', company: 'Hooli', title: 'SE', status: 'applied', appliedAt: '2026-12-01T00:00:00Z' },
  ]);
  const out = mail.applyItems(db, [msg('m1', { kind: 'confirmation', company: 'Initech', title: 'SE' })], { now: NOW });
  assert.deepEqual(out.ghosted.map((g) => g.jobId), ['old']);
  assert.equal(store.getJob(db, 'heard').status, 'applied');
  assert.equal(store.getJob(db, 'new').status, 'applied');
});
