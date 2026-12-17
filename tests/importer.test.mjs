import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'fs';
import { parseCSV, guessColumns, parseDate, parseTime, parsePlatforms, buildRows } from '../src/lib/importer.js';

test('csv reading', () => {
  const r = parseCSV('﻿Date,Text\r\n2027/01/02 19:00,"Hello, ""friends""\nline 2"\n\n2027/01/03,x\n');
  assert.deepEqual(r, [['Date', 'Text'], ['2027/01/02 19:00', 'Hello, "friends"\nline 2'], ['2027/01/03', 'x']]);
  assert.deepEqual(parseCSV('a;b\n1;2'), [['a', 'b'], ['1', '2']]);
});

test('dates and times', () => {
  assert.deepEqual(parseDate('2026/12/17 19:00'), { ymd: '2026-12-17', hm: '19:00' });
  assert.deepEqual(parseDate('2027-01-05T07:30:00Z'), { ymd: '2027-01-05', hm: '07:30' });
  assert.deepEqual(parseDate('03/04/2027 7pm'), { ymd: '2027-04-03', hm: '19:00' });
  assert.deepEqual(parseDate('03/04/2027', false), { ymd: '2027-03-04', hm: null });
  assert.deepEqual(parseDate('25/12/2026'), { ymd: '2026-12-25', hm: null });
  assert.deepEqual(parseDate('12/25/2026'), { ymd: '2026-12-25', hm: null }, 'only one reading makes sense');
  assert.deepEqual(parseDate('Fri, 1 Jan 2027 9:00 AM'), { ymd: '2027-01-01', hm: '09:00' });
  assert.deepEqual(parseDate('January 2, 2027'), { ymd: '2027-01-02', hm: null });
  assert.equal(parseDate('31/02/2027'), null);
  assert.equal(parseDate('soon'), null);
  assert.equal(parseTime('12am'), '00:00');
  assert.equal(parseTime('19.30'), '19:30');
  assert.equal(parseTime('25:00'), null);
});

test('platform names', () => {
  assert.deepEqual(parsePlatforms('Facebook, Instagram, TikTok, YouTube Shorts'), ['facebook', 'instagram', 'tiktok', 'youtube']);
  assert.deepEqual(parsePlatforms('X (Twitter); LinkedIn / Google Business Profile'), ['x', 'linkedin', 'gbp']);
});

const accounts = [{ id: 'fb', platform: 'facebook' }, { id: 'ig', platform: 'instagram' }, { id: 'yt', platform: 'youtube' }, { id: 'tt', platform: 'tiktok' }, { id: 'x', platform: 'x' }];
test('rows become posts with checks', () => {
  const now = Date.parse('2026-12-16T12:00:00Z');
  const rows = [
    ['2026/12/17 19:00', 'Hello\n#tag', 'https://x.com/a.mp4', 'Facebook, YouTube'],
    ['2026/12/01 19:00', 'Old', '', ''],
    ['2026/12/18', 'No media for IG', '', 'Instagram'],
    ['bad date', 'x', '', ''],
  ];
  const map = { date: 0, time: -1, text: 1, media: 2, title: -1, platforms: 3, label: -1 };
  const out = buildRows(rows, { map, tz: 'Africa/Accra', accounts, media: [], defaultAccounts: ['fb'], now });
  assert.equal(out[0].scheduled_at, '2026-12-17T19:00:00.000Z');
  assert.deepEqual(out[0].account_ids, ['fb']);   // only chosen accounts on the listed platforms
  assert.equal(out[0].mediaRefs[0].kind, 'video');
  assert.ok(!out[0].issues.some((i) => i.level === 'error'), JSON.stringify(out[0].issues));
  assert.match(out[1].issues[0].msg, /passed/);
  assert.ok(out[2].issues.some((i) => /No time/.test(i.msg)));
  assert.ok(out[2].issues.some((i) => /Instagram needs a photo/.test(i.msg)));
  assert.match(out[3].issues[0].msg, /Can't read the date/);
  const yt = buildRows([rows[0]], { map, tz: 'Africa/Accra', accounts, media: [], defaultAccounts: ['fb', 'yt'], now })[0];
  assert.equal(yt.overrides.youtube.title, 'Hello');
});

const PUBLER = '/home/BrandsME/projects/social-schedule/out/publer-import-ready.csv';
test('the real 190-post Publer file', { skip: !existsSync(PUBLER) }, () => {
  const rows = parseCSV(readFileSync(PUBLER, 'utf8'));
  const map = guessColumns(rows[0]);
  assert.equal(map.date, 0); assert.equal(map.text, 1); assert.equal(map.media, 3); assert.equal(map.title, 4); assert.equal(map.label, 5);
  const out = buildRows(rows.slice(1), { map, tz: 'Africa/Accra', accounts, media: [], defaultAccounts: ['fb', 'ig', 'tt', 'yt'], now: Date.parse('2026-12-16T12:00:00Z') });
  assert.equal(out.length, 190);
  const errors = out.filter((r) => r.issues.some((i) => i.level === 'error'));
  assert.equal(errors.length, 0, JSON.stringify(errors.slice(0, 2).map((r) => [r.n, r.issues])));
  assert.ok(out.every((r) => r.mediaRefs.length === 1 && r.scheduled_at.endsWith('T19:00:00.000Z')));
  const reels = out.filter((r) => r.mediaRefs[0].kind === 'video');
  assert.equal(reels.length, 90);
  assert.ok(reels.every((r) => r.account_ids.includes('yt') && r.overrides.youtube?.title));
  assert.ok(out.filter((r) => r.mediaRefs[0].kind === 'image').every((r) => r.account_ids.join() === 'fb,ig,tt'));
  // with X chosen too: long rows leave X out with a note instead of failing
  const withX = buildRows(rows.slice(1), { map, tz: 'Africa/Accra', accounts, media: [], defaultAccounts: ['fb', 'x'], now: Date.parse('2026-12-16T12:00:00Z') });
  assert.equal(withX.filter((r) => r.issues.some((i) => i.level === 'error')).length, 0);
  assert.ok(withX.some((r) => !r.account_ids.includes('x') && r.issues.some((i) => /Not sent to X \(text is over 280/.test(i.msg))));
});
