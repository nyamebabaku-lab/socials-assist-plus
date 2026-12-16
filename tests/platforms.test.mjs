// Platform checks (simple-icons is ESM so this runs under node directly).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPost, charCount, textFor } from '../src/lib/platforms.js';

const acc = (id, platform) => ({ id, platform });
const accounts = [acc('fb', 'facebook'), acc('ig', 'instagram'), acc('x', 'x'), acc('yt', 'youtube'), acc('pin', 'pinterest'), acc('gbp', 'gbp')];
const media = [{ id: 'i1', kind: 'image' }, { id: 'i2', kind: 'image' }, { id: 'v1', kind: 'video' }];
const errs = (post) => checkPost(post, accounts, media).filter((e) => e.level === 'error').map((e) => `${e.platform}: ${e.msg}`);

test('platform checks', () => {
  assert.deepEqual(errs({ caption: 'Hi', account_ids: ['fb'] }), []);
  assert.match(errs({ caption: 'Hi', account_ids: ['ig'] })[0], /instagram: .*photo or video/);
  assert.match(errs({ caption: 'x'.repeat(281), account_ids: ['x'] })[0], /281 characters/);
  assert.deepEqual(errs({ caption: 'x'.repeat(281), overrides: { x: { caption: 'short' } }, account_ids: ['x'] }), []);
  assert.equal(errs({ caption: 'Hi', media_ids: ['i1', 'v1'], account_ids: ['x'] }).length, 1);
  assert.ok(errs({ caption: 'Hi', media_ids: ['i1'], account_ids: ['yt'] }).some((e) => /needs a video/.test(e)));
  assert.ok(errs({ caption: 'Hi', media_ids: ['v1'], account_ids: ['yt'] }).some((e) => /title/.test(e)));
  assert.deepEqual(errs({ caption: 'Hi', media_ids: ['v1'], overrides: { youtube: { title: 'T' } }, account_ids: ['yt'] }), []);
  assert.ok(errs({ caption: 'Hi', media_ids: ['i1', 'i2'], account_ids: ['pin'] }).some((e) => /one file/.test(e)));
  assert.ok(errs({ caption: 'Hi', media_ids: ['v1'], account_ids: ['gbp'] }).some((e) => /videos/.test(e)));
  assert.ok(errs({ caption: Array.from({ length: 31 }, (_, i) => `#t${i}`).join(' '), media_ids: ['i1'], account_ids: ['ig'] }).some((e) => /hashtags/.test(e)));
  assert.equal(charCount('👋🏾 hi'), 5);
  assert.equal(textFor({ caption: 'main', overrides: { x: { caption: '' } } }, 'x'), 'main');
});
