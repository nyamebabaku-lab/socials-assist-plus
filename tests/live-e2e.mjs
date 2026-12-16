// Live check against the real Supabase project. Makes throwaway users, then deletes everything it made.
// Run: node tests/live-e2e.mjs   (reads .env.local; cleanup uses the CLI login via scripts/sql.mjs)
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'fs';
import { execFileSync } from 'child_process';

const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]));
const URL = env.VITE_SUPABASE_URL, KEY = env.VITE_SUPABASE_ANON_KEY;
const TAG = `sap-e2e-${Date.now()}`;
const mk = () => createClient(URL, KEY, { db: { schema: 'socialsplus' }, auth: { persistSession: false } });
const results = [];
const ok = (name, cond, extra = '') => results.push([cond ? '✔' : '✖', name, cond ? '' : extra]);
const must = async (p) => { const { data, error } = await p; if (error) throw new Error(error.message); return data; };
const sql = (q) => execFileSync('node', ['scripts/sql.mjs', '-e', q], { encoding: 'utf8' });

const owner = mk(), staff = mk(), outsider = mk();
let ws;
try {
  for (const [c, who] of [[owner, 'owner'], [staff, 'staff'], [outsider, 'out']]) await must(c.auth.signUp({ email: `${TAG}-${who}@example.com`, password: 'test-pass-123' }));
  ok('sign up (no email confirmation needed)', true);

  ws = await must(owner.rpc('create_workspace', { p_name: 'E2E Bakery', p_my_name: 'Owner', p_timezone: 'Africa/Accra' }));
  const [{ invite_code: code }] = await must(owner.from('workspace_secrets').select('invite_code').eq('workspace_id', ws));
  await must(staff.rpc('join_workspace', { p_code: code, p_my_name: 'Staff' }));
  ok('create workspace + join with code', !!ws && code.length === 6);
  ok('outsider sees no workspace', (await must(outsider.from('workspaces').select('id'))).length === 0);

  const acc = (await must(owner.from('accounts').insert({ workspace_id: ws, platform: 'facebook', name: 'E2E Page' }).select()))[0];
  const staffAcc = await staff.from('accounts').insert({ workspace_id: ws, platform: 'x', name: 'nope' });
  ok('owner adds account; staff cannot', !!acc && !!staffAcc.error);

  // storage upload under the workspace folder
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const path = `${ws}/e2e.png`;
  await must(owner.storage.from('socialsplus').upload(path, png, { contentType: 'image/png' }));
  const pub = owner.storage.from('socialsplus').getPublicUrl(path).data.publicUrl;
  const fetched = await fetch(pub);
  const bad = await outsider.storage.from('socialsplus').upload(`${ws}/hack.png`, png, { contentType: 'image/png' });
  ok('upload to library, public link works, outsider blocked', fetched.ok && !!bad.error, `${fetched.status} ${bad.error?.message}`);
  const media = (await must(owner.from('media').insert({ workspace_id: ws, kind: 'image', url: pub, path, name: 'e2e.png', size: png.length }).select()))[0];

  const past = new Date(Date.now() - 30e3).toISOString();
  const post = (await must(owner.from('posts').insert({ workspace_id: ws, caption: 'E2E now', account_ids: [acc.id], media_ids: [media.id], scheduled_at: past, status: 'scheduled' }).select()))[0];
  const sp = (await must(staff.from('posts').insert({ workspace_id: ws, caption: 'E2E staff', account_ids: [acc.id], scheduled_at: past, status: 'scheduled' }).select()))[0];
  ok('staff post goes to approval', sp.status === 'pending', sp.status);

  // wait for the every-minute publisher
  let st = 'scheduled';
  for (let i = 0; i < 16 && st === 'scheduled'; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    st = (await must(owner.from('posts').select('status').eq('id', post.id)))[0].status;
  }
  const res = await must(owner.from('post_results').select('status').eq('post_id', post.id));
  ok('pg_cron publisher marked the post published (test mode)', st === 'published' && res[0]?.status === 'test', `${st} ${JSON.stringify(res)}`);
  ok('staff post not published while pending', (await must(owner.from('posts').select('status').eq('id', sp.id)))[0].status === 'pending');

  const rv = await staff.rpc('review_post', { p_id: sp.id, p_ok: true });
  await must(owner.rpc('review_post', { p_id: sp.id, p_ok: false, p_note: 'fix' }));
  ok('only a manager can review', !!rv.error && (await must(staff.from('posts').select('status').eq('id', sp.id)))[0].status === 'rejected');

  const edit = await owner.from('posts').update({ caption: 'changed' }).eq('id', post.id);
  ok('published post is locked', /gone out/.test(edit.error?.message || ''), edit.error?.message);
  ok('outsider reads no posts', (await must(outsider.from('posts').select('id'))).length === 0);
  ok('tokens table closed to the app', !!(await owner.from('account_tokens').select('*')).error);

  await owner.storage.from('socialsplus').remove([path]);
  const del = await must(owner.from('workspaces').delete().eq('id', ws).select('id'));
  ok('owner deletes the workspace', del.length === 1);
  ws = null;
} catch (e) {
  ok('unexpected error', false, e.message);
} finally {
  if (ws) sql(`delete from socialsplus.workspaces where id = '${ws}'`);
  sql(`delete from auth.users where email like '${TAG}-%@example.com'`);   // storage files are removed through the API above
  const left = sql(`select (select count(*) from auth.users where email like 'sap-e2e-%') users, (select count(*) from socialsplus.workspaces) workspaces, (select count(*) from storage.objects where bucket_id = 'socialsplus') files`);
  console.log('cleanup left:', left.trim());
}
for (const r of results) console.log(r.filter(Boolean).join('  '));
const bad = results.filter((r) => r[0] === '✖').length;
console.log(`\n${results.length - bad}/${results.length} passed`);
process.exit(bad ? 1 : 0);
