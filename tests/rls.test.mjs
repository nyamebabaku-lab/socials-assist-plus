// Database rules, tested on a local Postgres (PGlite) with a stand-in for Supabase auth.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { PGlite } from '@electric-sql/pglite';

const sql = readFileSync(new URL('../supabase/migrations/0001_socialsplus.sql', import.meta.url), 'utf8')
  .split('-- ------------------------------------------------------------------ STORAGE (Supabase only)')[0];

const db = new PGlite();
const U = { owner: '00000000-0000-0000-0000-000000000001', mgr: '00000000-0000-0000-0000-000000000002', staff: '00000000-0000-0000-0000-000000000003', free: '00000000-0000-0000-0000-000000000004', out: '00000000-0000-0000-0000-000000000005' };

await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to authenticated, anon; grant execute on function auth.uid() to authenticated, anon;
  insert into auth.users values ${Object.entries(U).map(([k, v]) => `('${v}', '${k}@x.com')`).join(',')};
`);
await db.exec(sql);

/** Runs as a signed-in user (or as the server when who is null). */
async function as(who, q, params) {
  await db.exec(who ? `set role authenticated; select set_config('request.jwt.claim.sub', '${U[who]}', false);` : `reset role; select set_config('request.jwt.claim.sub', '', false);`);
  try { return (await db.query(q, params)).rows; } finally { await db.exec('reset role'); }
}
const fails = async (p, re) => { await assert.rejects(p, re); };

let ws, other, accA, accB, accOther;
test('owner creates a workspace; others join with the code', async () => {
  ws = (await as('owner', `select socialsplus.create_workspace('Capital O2', 'Owner')`))[0].create_workspace;
  other = (await as('out', `select socialsplus.create_workspace('Other Co', 'Out')`))[0].create_workspace;
  const [{ invite_code: code }] = await as('owner', 'select invite_code from socialsplus.workspace_secrets');
  assert.equal(code.length, 6);
  for (const u of ['mgr', 'staff', 'free']) await as(u, `select socialsplus.join_workspace($1, $2)`, [code.toLowerCase(), u]);
  await fails(as('free', `select socialsplus.join_workspace('ZZZZZZ', 'x')`), /not right/);
  await as('owner', `update socialsplus.members set role = 'manager' where user_id = $1`, [U.mgr]);
  await as('owner', `update socialsplus.members set needs_approval = false where user_id = $1`, [U.free]);
  const m = await as('staff', 'select user_id, role, needs_approval from socialsplus.members order by role');
  assert.equal(m.length, 4);
});

test('workspaces are private', async () => {
  assert.equal((await as('out', 'select * from socialsplus.workspaces')).length, 1);
  assert.equal((await as('staff', 'select * from socialsplus.workspaces')).length, 1);
  assert.equal((await as('staff', 'select * from socialsplus.workspace_secrets')).length, 0, 'staff do not see the invite code');
  assert.equal((await as('mgr', 'select * from socialsplus.workspace_secrets')).length, 1);
});

test('only managers add accounts', async () => {
  accA = (await as('mgr', `insert into socialsplus.accounts (workspace_id, platform, name) values ($1, 'facebook', 'Capital O2 Page') returning id`, [ws]))[0].id;
  accB = (await as('owner', `insert into socialsplus.accounts (workspace_id, platform, name, mode) values ($1, 'instagram', '@capitalo2', 'live') returning id`, [ws]))[0].id;
  accOther = (await as('out', `insert into socialsplus.accounts (workspace_id, platform, name) values ($1, 'x', 'Other') returning id`, [other]))[0].id;
  await fails(as('staff', `insert into socialsplus.accounts (workspace_id, platform, name) values ($1, 'tiktok', 'nope')`, [ws]), /row-level security/);
  await fails(as('out', `insert into socialsplus.accounts (workspace_id, platform, name) values ($1, 'tiktok', 'nope')`, [ws]), /row-level security/);
  assert.equal((await as('out', 'select * from socialsplus.accounts')).length, 1);
  await fails(as('owner', 'select * from socialsplus.account_tokens'), /permission denied/);
});

const soon = () => new Date(Date.now() + 3600e3).toISOString();
const addPost = (who, status, accts = [accA], extra = '') => as(who, `insert into socialsplus.posts (workspace_id, caption, account_ids, scheduled_at, status${extra ? ', created_by' : ''}) values ($1, 'Hello', $2, $3, $4${extra ? `, '${extra}'` : ''}) returning *`, [ws, accts, soon(), status]).then((r) => r[0]);

test('staff who need approval go to pending; others schedule directly', async () => {
  assert.equal((await addPost('staff', 'scheduled')).status, 'pending');
  assert.equal((await addPost('free', 'scheduled')).status, 'scheduled');
  const m = await addPost('mgr', 'scheduled');
  assert.equal(m.status, 'scheduled');
  assert.equal(m.approved_by, U.mgr);
  const faked = await addPost('staff', 'draft', [accA], U.owner);
  assert.equal(faked.created_by, U.staff, 'created_by cannot be faked');
});

test('post checks', async () => {
  await fails(addPost('owner', 'published'), /Only the publisher/);
  await fails(addPost('owner', 'scheduled', []), /at least one account/);
  await fails(addPost('owner', 'scheduled', [accOther]), /not in this workspace/);
  await fails(as('owner', `insert into socialsplus.posts (workspace_id, status, account_ids) values ($1, 'scheduled', $2)`, [ws, [accA]]), /date and time/);
  await fails(as('out', `insert into socialsplus.posts (workspace_id) values ($1)`, [ws]), /not in this workspace|row-level/);
  await fails(addPost('staff', 'rejected'), /Only a manager/);
});

test('review: managers approve or send back; staff cannot', async () => {
  const p = await addPost('staff', 'scheduled');
  await fails(as('staff', 'select socialsplus.review_post($1, true)', [p.id]), /Only a manager/);
  await fails(as('free', 'select socialsplus.review_post($1, true)', [p.id]), /Only a manager/);
  await as('mgr', `select socialsplus.review_post($1, false, 'Fix the price')`, [p.id]);
  let [r] = await as('staff', 'select status, review_note from socialsplus.posts where id = $1', [p.id]);
  assert.deepEqual(r, { status: 'rejected', review_note: 'Fix the price' });
  await as('staff', `update socialsplus.posts set caption = 'Fixed', status = 'scheduled' where id = $1`, [p.id]);
  [r] = await as('staff', 'select status from socialsplus.posts where id = $1', [p.id]);
  assert.equal(r.status, 'pending');
  await as('owner', 'select socialsplus.review_post($1, true)', [p.id]);
  [r] = await as('staff', 'select status, approved_by from socialsplus.posts where id = $1', [p.id]);
  assert.deepEqual(r, { status: 'scheduled', approved_by: U.owner });
  // staff editing an approved post sends it back for approval
  await as('staff', `update socialsplus.posts set scheduled_at = now() + interval '2 days' where id = $1`, [p.id]);
  [r] = await as('staff', 'select status from socialsplus.posts where id = $1', [p.id]);
  assert.equal(r.status, 'pending');
});

test('staff only change their own posts', async () => {
  const p = await addPost('mgr', 'draft');
  await fails(as('staff', `update socialsplus.posts set caption = 'x' where id = $1`, [p.id]), /your own/);
  assert.equal((await as('staff', 'delete from socialsplus.posts where id = $1 returning id', [p.id])).length, 0);
  assert.equal((await as('mgr', 'delete from socialsplus.posts where id = $1 returning id', [p.id])).length, 1);
});

test('publisher: test accounts publish, live ones fail for now, retry works', async () => {
  const t = (await addPost('owner', 'scheduled', [accA])).id;
  const mix = (await addPost('owner', 'scheduled', [accA, accB])).id;
  const later = (await addPost('owner', 'scheduled', [accA])).id;
  await as('owner', `update socialsplus.posts set scheduled_at = now() - interval '1 minute' where id = any($1)`, [[t, mix]]);
  await fails(as('owner', 'select socialsplus.run_due()'), /permission denied/);
  await as(null, 'select socialsplus.run_due()');
  const st = Object.fromEntries((await as('owner', 'select id, status from socialsplus.posts where id = any($1)', [[t, mix, later]])).map((r) => [r.id, r.status]));
  assert.deepEqual([st[t], st[mix], st[later]], ['published', 'partial', 'scheduled']);
  const res = await as('staff', 'select status from socialsplus.post_results where post_id = $1 order by status', [mix]);
  assert.deepEqual(res.map((r) => r.status), ['failed', 'test']);
  await fails(as('owner', `update socialsplus.posts set caption = 'x' where id = $1`, [t]), /already gone out/);
  await fails(as('staff', 'select socialsplus.retry_post($1)', [mix]), /Only a manager/);
  await as('mgr', 'select socialsplus.retry_post($1)', [mix]);
  assert.equal((await as('owner', 'select status from socialsplus.posts where id = $1', [mix]))[0].status, 'scheduled');
  await as(null, 'select socialsplus.run_due()');
  assert.equal((await as('owner', 'select status from socialsplus.posts where id = $1', [mix]))[0].status, 'partial');
  assert.equal((await as('owner', `select current_setting('socialsplus.server', true) s`))[0].s, '', 'server flag is cleared');
  assert.equal((await as('out', 'select * from socialsplus.post_results')).length, 0);
});

test('team rules', async () => {
  await as('staff', `update socialsplus.members set role = 'manager' where user_id = $1`, [U.staff]);
  assert.equal((await as('staff', 'select role from socialsplus.members where user_id = $1', [U.staff]))[0].role, 'staff', 'staff cannot promote themselves');
  await fails(as('mgr', `update socialsplus.members set role = 'staff' where user_id = $1`, [U.owner]), /owner/);
  await fails(as('mgr', `update socialsplus.members set role = 'owner' where user_id = $1`, [U.staff]), /owner/);
  await fails(as('owner', `update socialsplus.members set role = 'staff' where user_id = $1`, [U.owner]), /at least one owner/);
  await fails(as('mgr', 'delete from socialsplus.members where user_id = $1', [U.owner]), /owner can't be removed/);
  assert.equal((await as('free', 'delete from socialsplus.members where user_id = $1 and workspace_id = $2 returning user_id', [U.free, ws])).length, 1, 'anyone can leave');
  assert.equal((await as('mgr', 'delete from socialsplus.members where user_id = $1 returning user_id', [U.staff])).length, 1);
  assert.equal((await as('staff', 'select * from socialsplus.posts')).length, 0, 'removed staff see nothing');
});

test('deleting an account keeps old posts editable; owner can delete the workspace', async () => {
  const p = await addPost('owner', 'draft', [accA, accB]);
  await as('owner', 'delete from socialsplus.accounts where id = $1', [accB]);
  await as('owner', `update socialsplus.posts set caption = 'still ok' where id = $1`, [p.id]);
  await fails(as('mgr', 'delete from socialsplus.workspaces where id = $1 returning id', [ws]).then((r) => { if (!r.length) throw new Error('blocked'); }), /blocked/);
  assert.equal((await as('owner', 'delete from socialsplus.workspaces where id = $1 returning id', [ws])).length, 1);
  assert.equal((await as(null, 'select count(*)::int n from socialsplus.members where workspace_id = $1', [ws]))[0].n, 0);
});
