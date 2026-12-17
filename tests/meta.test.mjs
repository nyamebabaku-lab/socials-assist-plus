// Facebook/Instagram publishing code against a pretend Graph API.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { transformSync } from 'esbuild';

const load = async (f) => import(`data:text/javascript;base64,${Buffer.from(transformSync(readFileSync(new URL(`../supabase/functions/_shared/${f}`, import.meta.url), 'utf8'), { loader: 'ts' }).code).toString('base64')}`);
const meta = await load('meta.ts');
const cr = await load('crypto.ts');

/** Pretend Graph API: records calls; answers from a table of handlers. */
function fake(routes) {
  const calls = [];
  const f = async (url, init) => {
    const u = new URL(url);
    const params = Object.fromEntries(init?.body ? new URLSearchParams(init.body) : u.searchParams);
    const key = `${init?.method || 'GET'} ${u.host === 'graph-video.facebook.com' ? 'video:' : ''}${u.pathname.replace(/^\/v\d+\.\d+/, '')}`;
    calls.push({ key, params });
    const h = routes[key] || Object.entries(routes).find(([k]) => k.includes('*') && new RegExp(`^${k.replace(/[.?]/g, '\\$&').replace('*', '[^/]+')}$`).test(key))?.[1];
    if (!h) return new Response(JSON.stringify({ error: { message: `no route ${key}`, code: 100 } }), { status: 400 });
    const [status, body] = typeof h === 'function' ? h(params) : h;
    return new Response(JSON.stringify(body), { status });
  };
  return { f, calls };
}
const IMG = { kind: 'image', url: 'https://x.co/a.jpg' }, IMG2 = { kind: 'image', url: 'https://x.co/b.jpg' }, VID = { kind: 'video', url: 'https://x.co/v.mp4' };

test('Facebook: text, one photo, several photos, video', async () => {
  const { f, calls } = fake({
    'POST /P1/feed': [200, { id: 'P1_1' }],
    'POST /P1/photos': (p) => [200, p.published === 'false' ? { id: `ph${calls.length}` } : { id: 'ph', post_id: 'P1_2' }],
    'POST video:/P1/videos': [200, { id: 'V9' }],
  });
  assert.equal((await meta.publishFacebook(f, 'v27.0', 'P1', 'tok', 'Hello', [])).id, 'P1_1');
  assert.equal(calls[0].params.message, 'Hello');
  assert.equal(calls[0].params.access_token, 'tok');
  assert.equal((await meta.publishFacebook(f, 'v27.0', 'P1', 'tok', 'Pic', [IMG])).id, 'P1_2');
  assert.equal(calls[1].params.url, IMG.url);
  calls.length = 0;
  await meta.publishFacebook(f, 'v27.0', 'P1', 'tok', 'Two', [IMG, IMG2]);
  assert.deepEqual(calls.map((c) => c.key), ['POST /P1/photos', 'POST /P1/photos', 'POST /P1/feed']);
  assert.equal(JSON.parse(calls[2].params['attached_media[1]']).media_fbid, 'ph2');
  const v = await meta.publishFacebook(f, 'v27.0', 'P1', 'tok', 'Vid', [VID]);
  assert.match(v.url, /videos\/V9/);
  await assert.rejects(meta.publishFacebook(f, 'v27.0', 'P1', 'tok', 'mix', [IMG, VID]), /one video, or pictures/);
});

test('Facebook: expired token and rate limits are told apart', async () => {
  const { f } = fake({ 'POST /P1/feed': [400, { error: { message: 'Error validating access token', code: 190 } }], 'POST /P2/feed': [400, { error: { message: 'limit', code: 32 } }] });
  await assert.rejects(meta.publishFacebook(f, 'v27.0', 'P1', 't', 'x', []), (e) => e.auth && /expired/.test(e.message));
  await assert.rejects(meta.publishFacebook(f, 'v27.0', 'P2', 't', 'x', []), (e) => e.transient && !e.auth);
});

test('Instagram: picture, Reel (waits for processing), carousel', async () => {
  let reelChecks = 0;
  const { f, calls } = fake({
    'POST /IG/media': (p) => [200, { id: p.media_type === 'CAROUSEL' ? 'CAR' : p.media_type === 'REELS' ? 'REEL' : p.is_carousel_item ? `ch${calls.length}` : 'C1' }],
    'GET /C1': [200, { status_code: 'FINISHED' }],
    'GET /REEL': () => [200, { status_code: ++reelChecks < 3 ? 'IN_PROGRESS' : 'FINISHED' }],
    'GET /ch*': [200, { status_code: 'FINISHED' }],
    'GET /CAR': [200, { status_code: 'FINISHED' }],
    'POST /IG/media_publish': (p) => [200, { id: `M_${p.creation_id}` }],
    'GET /M_*': [200, { permalink: 'https://www.instagram.com/p/abc/' }],
  });
  let st = await meta.startInstagram(f, 'v27.0', 'IG', 't', 'cap', [IMG]);
  let step = await meta.stepInstagram(f, 'v27.0', 'IG', 't', 'cap', st);
  assert.deepEqual(step, { done: true, id: 'M_C1', url: 'https://www.instagram.com/p/abc/' });
  assert.equal(calls[0].params.caption, 'cap');

  st = await meta.startInstagram(f, 'v27.0', 'IG', 't', 'reel', [VID]);
  assert.equal(calls.at(-1).params.media_type, 'REELS');
  step = await meta.stepInstagram(f, 'v27.0', 'IG', 't', 'reel', st);
  assert.equal(step.done, false, 'still processing');
  step = await meta.stepInstagram(f, 'v27.0', 'IG', 't', 'reel', JSON.parse(JSON.stringify(step.state)));   // state survives a save
  step = await meta.stepInstagram(f, 'v27.0', 'IG', 't', 'reel', step.state);
  assert.equal(step.done, true);

  st = await meta.startInstagram(f, 'v27.0', 'IG', 't', 'many', [IMG, VID]);
  assert.equal(st.phase, 'children');
  step = await meta.stepInstagram(f, 'v27.0', 'IG', 't', 'many', st);
  assert.equal(step.state.container, 'CAR');
  assert.equal(calls.find((c) => c.params.media_type === 'CAROUSEL').params.children.split(',').length, 2);
  step = await meta.stepInstagram(f, 'v27.0', 'IG', 't', 'many', step.state);
  assert.equal(step.id, 'M_CAR');
});

test('Instagram: rules and processing errors', async () => {
  const { f } = fake({ 'POST /IG/media': [200, { id: 'X' }], 'GET /X': [200, { status_code: 'ERROR', status: 'Error: unsupported codec' }] });
  await assert.rejects(meta.startInstagram(f, 'v27.0', 'IG', 't', 'c', []), /needs a picture/);
  await assert.rejects(meta.startInstagram(f, 'v27.0', 'IG', 't', 'c', [{ kind: 'image', url: 'https://x.co/a.png', name: 'logo.png' }]), /only accepts JPEG.*logo\.png/);
  const st = await meta.startInstagram(f, 'v27.0', 'IG', 't', 'c', [VID]);
  await assert.rejects(meta.stepInstagram(f, 'v27.0', 'IG', 't', 'c', st), /unsupported codec/);
});

test('Login: long-lived token, Pages with their Instagram accounts', async () => {
  const { f, calls } = fake({
    'GET /oauth/access_token': (p) => [200, { access_token: p.grant_type ? 'LONG' : 'SHORT' }],
    'GET /me/accounts': [200, { data: [
      { id: 'P1', name: 'Asante Bakery', access_token: 'PT1', picture: { data: { url: 'https://p/1' } }, instagram_business_account: { id: 'IG1', username: 'asantebakery' } },
      { id: 'P2', name: 'Other Page', access_token: 'PT2' },
    ] }],
  });
  const items = await meta.listMetaAccounts(f, 'v27.0', 'app', 'sec', 'https://cb', 'CODE');
  assert.deepEqual(items.map((i) => [i.key, i.token, i.handle]), [['facebook:P1', 'PT1', ''], ['instagram:IG1', 'PT1', '@asantebakery'], ['facebook:P2', 'PT2', '']]);
  assert.equal(calls[1].params.fb_exchange_token, 'SHORT');
  assert.equal(calls[2].params.access_token, 'LONG');
});

test('tokens are encrypted and only open with the right key', async () => {
  const k = Buffer.alloc(32, 7).toString('base64'), k2 = Buffer.alloc(32, 8).toString('base64');
  const s = await cr.seal('EAAB-secret', k);
  assert.match(s, /^v1:/);
  assert.ok(!s.includes('EAAB'));
  assert.equal(await cr.open(s, k), 'EAAB-secret');
  await assert.rejects(cr.open(s, k2));
});
