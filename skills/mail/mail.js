#!/usr/bin/env node
'use strict';
/**
 * mail.js — the board side of the daily email sync (M3). The Claude session that reads Gmail
 * calls this; see skills/mail/SKILL.md for the whole workflow.
 *
 *   node skills/mail/mail.js context              JSON: last run, processed ids, pipeline, interviews
 *   node skills/mail/mail.js apply <items.json>   apply classified emails (- reads stdin)
 *        [--dry-run] [--ghost-days N]             preview only / ghost timer (0 = off, default 30)
 *   node skills/mail/mail.js status               last run, review tray, upcoming interviews
 *   node skills/mail/mail.js calendar <key> <eventId>   record the calendar event made for an interview
 */
const fs = require('fs');
const store = require('../../lib/db');
const mail = require('../../lib/mail-sync');

function readItems(file) {
  const text = file === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(file, 'utf8');
  const parsed = JSON.parse(text.replace(/^﻿/, ''));
  return Array.isArray(parsed) ? parsed : parsed.items || [];
}

function main(argv) {
  const [cmd, ...rest] = argv;
  const flag = (name) => rest.includes(name);
  const opt = (name) => { const i = rest.indexOf(name); return i >= 0 ? rest[i + 1] : undefined; };
  const db = store.open();
  const print = (o) => process.stdout.write(JSON.stringify(o, null, 2) + '\n');

  if (cmd === 'context') return print(mail.context(db));
  if (cmd === 'status') return print(mail.mailStatus(db));
  if (cmd === 'apply') {
    const file = rest.find((a) => !a.startsWith('--') && a !== opt('--ghost-days'));
    if (!file) throw new Error('Usage: mail.js apply <items.json|-> [--dry-run] [--ghost-days N]');
    const g = opt('--ghost-days');
    const out = mail.applyItems(db, readItems(file), { dryRun: flag('--dry-run'), ghostDays: g == null ? undefined : Number(g) });
    return print({ dryRun: flag('--dry-run'), ...out });
  }
  if (cmd === 'calendar') {
    const [key, eventId] = rest;
    if (!key || !eventId) throw new Error('Usage: mail.js calendar <interview key> <calendar event id>');
    const list = store.getMeta(db, mail.META.interviews, []);
    const x = list.find((i) => i.key === key);
    if (!x) throw new Error(`No interview "${key}".`);
    x.calendarEventId = eventId;
    store.setMeta(db, mail.META.interviews, list);
    return print(x);
  }
  throw new Error('Commands: context | apply <file> [--dry-run] [--ghost-days N] | status | calendar <key> <eventId>');
}

if (require.main === module) {
  try { main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(1); }
}

module.exports = { main };
