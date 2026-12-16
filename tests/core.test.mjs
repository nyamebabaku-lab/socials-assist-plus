// Pure logic: time zones, platform checks, approval rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromZoned, zoned, monthGrid, weekOf, addDays, fmtTime } from '../src/lib/time.js';
import { applyRules, outcome } from '../src/lib/posts.js';

test('time zones', () => {
  assert.equal(fromZoned('2026-12-16', '09:30', 'Africa/Accra'), '2026-12-16T09:30:00.000Z');
  assert.equal(fromZoned('2026-12-16', '09:30', 'Africa/Lagos'), '2026-12-16T08:30:00.000Z');
  assert.equal(fromZoned('2026-07-01', '09:00', 'Europe/London'), '2026-07-01T08:00:00.000Z');
  assert.equal(fromZoned('2026-12-31', '23:30', 'America/New_York'), '2027-01-01T04:30:00.000Z');
  assert.equal(zoned('2027-01-01T04:30:00Z', 'America/New_York').ymd, '2026-12-31');
  assert.equal(fmtTime('2026-12-16T13:05:00Z', 'Africa/Accra'), '1:05 pm');
  assert.equal(fmtTime('2026-12-16T00:05:00Z', 'Africa/Accra'), '12:05 am');
  const g = monthGrid(2026, 12);
  assert.equal(g.length, 42);
  assert.equal(g[0], '2026-11-30');   // Monday before 1 Dec 2026 (a Tuesday)
  assert.deepEqual(weekOf('2026-12-16'), ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

const owner = { user_id: 'o', role: 'owner', needs_approval: false };
const staff = { user_id: 's', role: 'staff', needs_approval: true };
const trusted = { user_id: 't', role: 'staff', needs_approval: false };
const base = { scheduled_at: '2026-12-20T09:00:00Z', account_ids: ['a'], status: 'scheduled' };

test('approval rules match the server', () => {
  assert.equal(applyRules(staff, null, base).status, 'pending');
  assert.equal(applyRules(trusted, null, base).status, 'scheduled');
  const ok = applyRules(owner, null, base, 'NOW');
  assert.equal(ok.approved_by, 'o');
  assert.equal(ok.created_by, 'o');
  assert.throws(() => applyRules(owner, null, { ...base, account_ids: [] }), /account/);
  assert.throws(() => applyRules(owner, null, { ...base, scheduled_at: null }), /date/);
  assert.throws(() => applyRules(owner, null, { status: 'published' }), /publisher/);
  assert.throws(() => applyRules(staff, { ...base, created_by: 'o' }, { caption: 'x' }), /own posts/);
  assert.throws(() => applyRules(owner, { ...base, status: 'published' }, { caption: 'x' }), /gone out/);
  assert.equal(applyRules(staff, { ...base, created_by: 's', status: 'scheduled' }, { caption: 'edit' }).status, 'pending');
  assert.equal(applyRules(staff, null, { status: 'draft' }).status, 'draft');
});

test('outcome', () => {
  assert.equal(outcome([{ status: 'test' }, { status: 'published' }]), 'published');
  assert.equal(outcome([{ status: 'test' }, { status: 'failed' }]), 'partial');
  assert.equal(outcome([{ status: 'failed' }]), 'failed');
});
