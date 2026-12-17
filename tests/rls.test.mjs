// Database rules, tested on a local Postgres (PGlite) with a stand-in for Supabase auth.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { PGlite } from '@electric-sql/pglite';

const sql = readFileSync(new URL('../supabase/migrations/0001_socialsplus.sql', import.meta.url), 'utf8')
  .split('-- ------------------------------------------------------------------ STORAGE (Supabase only)')[0];
const sql3 = readFileSync(new URL('../supabase/migrations/0003_stage2.sql', import.meta.url), 'utf8');
const sql4 = readFileSync(new URL('../supabase/migrations/0004_ai.sql', import.meta.url), 'utf8');
const sql5 = readFileSync(new URL('../supabase/migrations/0005_publish.sql', import.meta.url), 'utf8').split('-- ------------------------------------------------------------------ CRON (Supabase only)')[0];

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
await db.exec(sql3);
await db.exec(sql4);
await db.exec(sql5);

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

test('publisher: test accounts publish, unconnected live ones fail, retry works', async () => {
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

test('live publishing: connected accounts are queued, claimed once, then finished', async () => {
  await as(null, `insert into socialsplus.account_tokens (account_id, access_token) values ($1, 'v1:enc') on conflict (account_id) do update set access_token = excluded.access_token`, [accB]);
  const id = (await addPost('owner', 'scheduled', [accA, accB])).id;
  await as('owner', `update socialsplus.posts set scheduled_at = now() - interval '1 minute' where id = $1`, [id]);
  await as(null, 'select socialsplus.run_due()');
  assert.equal((await as('owner', 'select status from socialsplus.posts where id = $1', [id]))[0].status, 'publishing');
  assert.deepEqual((await as('owner', 'select status from socialsplus.post_results where post_id = $1 order by status', [id])).map((r) => r.status), ['queued', 'test']);
  // clients can't see tokens, run the queue or read the connect tables
  await fails(as('owner', 'select * from socialsplus.account_tokens'), /permission denied/);
  await fails(as('owner', 'select * from socialsplus.claim_work(5)'), /permission denied/);
  await fails(as('owner', 'select * from socialsplus.oauth_pending'), /permission denied/);
  await fails(as('owner', 'select socialsplus.finish_post($1)', [id]), /permission denied/);
  const got = await as(null, 'select * from socialsplus.claim_work(5)');
  assert.equal(got.length, 1);
  assert.equal(got[0].tries, 1);
  assert.equal((await as(null, 'select * from socialsplus.claim_work(5)')).length, 0, 'locked while one run works on it');
  assert.equal((await as(null, 'select socialsplus.finish_post($1) s', [id]))[0].s, 'publishing');
  await as(null, `update socialsplus.post_results set status = 'published', external_id = '123_456' where id = $1`, [got[0].id]);
  assert.equal((await as(null, 'select socialsplus.finish_post($1) s', [id]))[0].s, 'published');
  const post = (await as('owner', 'select status, published_at from socialsplus.posts where id = $1', [id]))[0];
  assert.equal(post.status, 'published');
  assert.ok(post.published_at);
  await as(null, 'delete from socialsplus.account_tokens where account_id = $1', [accB]);
});

test('alerts: approval requests, decisions and failures reach the right people', async () => {
  await as(null, 'delete from socialsplus.notifications');
  const p = await addPost('staff', 'scheduled');
  const forMgr = await as('mgr', 'select kind, title from socialsplus.notifications');
  assert.deepEqual(forMgr.map((n) => n.kind), ['pending']);
  assert.match(forMgr[0].title, /staff sent a post for approval/);
  assert.equal((await as('owner', 'select * from socialsplus.notifications')).length, 1);
  assert.equal((await as('staff', 'select * from socialsplus.notifications')).length, 0, 'the writer is not told about their own post');
  assert.equal((await as('free', 'select * from socialsplus.notifications')).length, 0, 'other staff are not told');
  await as('mgr', `select socialsplus.review_post($1, false, 'Add the price')`, [p.id]);
  const back = await as('staff', 'select kind, body from socialsplus.notifications');
  assert.deepEqual(back, [{ kind: 'rejected', body: 'Add the price' }]);
  await as('staff', `update socialsplus.posts set status = 'scheduled' where id = $1`, [p.id]);
  await as('owner', 'select socialsplus.review_post($1, true)', [p.id]);
  assert.deepEqual((await as('staff', 'select kind from socialsplus.notifications order by created_at, kind')).map((n) => n.kind).sort(), ['approved', 'rejected']);
  // only your own alerts; mark read
  await as('mgr', 'update socialsplus.notifications set read_at = now()');
  assert.equal((await as(null, 'select count(*)::int n from socialsplus.notifications where read_at is not null'))[0].n, 2, 'manager marked only their own 2 as read');
  // a failure tells the writer and the managers
  await as(null, 'delete from socialsplus.notifications');
  const live = (await as('owner', `insert into socialsplus.accounts (workspace_id, platform, name, mode) values ($1, 'linkedin', 'Live one', 'live') returning id`, [ws]))[0].id;
  const f = await addPost('free', 'scheduled', [live]);
  await as(null, `update socialsplus.posts set scheduled_at = now() - interval '1 minute' where id = $1`, [f.id]);
  await as(null, 'select socialsplus.run_due()');
  const fails = await as(null, 'select user_id from socialsplus.notifications where kind = $1 order by user_id', ['failed']);
  assert.deepEqual(fails.map((r) => r.user_id), [U.owner, U.mgr, U.free]);
});

test('imports: one summary alert; review many at once; undo by batch', async () => {
  await as(null, 'delete from socialsplus.notifications');
  const batch = '11111111-1111-1111-1111-111111111111';
  const ids = [];
  for (let i = 0; i < 3; i++) ids.push((await as('staff', `insert into socialsplus.posts (workspace_id, caption, account_ids, scheduled_at, status, import_batch) values ($1, $2, $3, now() + interval '1 day', 'scheduled', $4) returning id`, [ws, `Row ${i}`, [accA], batch]))[0].id);
  assert.equal((await as('mgr', 'select * from socialsplus.notifications')).length, 0, 'no alert per imported row');
  await as('staff', 'select socialsplus.notify_import($1)', [batch]);
  const n = await as('mgr', 'select kind, title from socialsplus.notifications');
  assert.deepEqual(n.map((x) => x.kind), ['import']);
  assert.match(n[0].title, /imported 3 posts/);
  await fails(as('staff', 'select socialsplus.review_many($1, true)', [ids]), /Only a manager/);
  assert.equal((await as('mgr', 'select socialsplus.review_many($1, true) n', [ids.slice(0, 2)]))[0].n, 2);
  const st = await as('staff', 'select status from socialsplus.posts where import_batch = $1 order by caption', [batch]);
  assert.deepEqual(st.map((r) => r.status), ['scheduled', 'scheduled', 'pending']);
  assert.equal((await as('staff', 'delete from socialsplus.posts where import_batch = $1 returning id', [batch])).length, 3, 'writer can undo their own import');
});

test('AI: brand voice editable by managers, the limit is not; usage only written by the server', async () => {
  await as('mgr', `update socialsplus.workspaces set brand_voice = 'Warm, local, short', ai_monthly_limit = 99999 where id = $1`, [ws]);
  const w = (await as(null, `select brand_voice, ai_monthly_limit from socialsplus.workspaces where id = $1`, [ws]))[0];
  assert.equal(w.brand_voice, 'Warm, local, short');
  assert.equal(w.ai_monthly_limit, 300);
  await assert.rejects(as('owner', `insert into socialsplus.ai_usage (workspace_id, kind) values ($1, 'write')`, [ws]));
  await as(null, `insert into socialsplus.ai_usage (workspace_id, kind) values ($1, 'write'), ($1, 'write')`, [ws]);
  assert.equal((await as('staff', `select socialsplus.ai_used($1) n`, [ws]))[0].n, 2);
  assert.equal((await as('out', `select socialsplus.ai_used($1) n`, [ws]))[0].n, 0);
  assert.equal((await as('out', `select * from socialsplus.ai_usage`)).length, 0);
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
