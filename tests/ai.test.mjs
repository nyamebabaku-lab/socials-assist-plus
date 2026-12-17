import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoWrite, applyOption, fullText, tooLong } from '../src/lib/ai.js';
import { charCount } from '../src/lib/platforms.js';

test('demo writer gives options that fit each platform', () => {
  const opts = demoWrite({ mode: 'write', brief: 'Christmas cakes now taking orders, three sizes, order on WhatsApp three days ahead. '.repeat(4), platforms: ['facebook', 'x', 'youtube'], tone: 'fun', length: 'long', count: 3 }, 'Asante Bakery');
  assert.equal(opts.length, 3);
  for (const o of opts) {
    assert.ok(o.caption && o.hashtags.every((h) => h.startsWith('#')));
    assert.ok(o.title.length > 0 && o.title.length <= 100);
    assert.deepEqual(tooLong(o, ['facebook', 'x', 'youtube']), []);
    const xt = o.platform_texts.find((t) => t.platform === 'x');
    assert.ok(xt && charCount(xt.text) <= 280, 'X gets its own short text');
  }
  assert.equal(demoWrite({ mode: 'improve', text: 'hi there', action: 'cta', platforms: [] }, 'B').length, 2);
});

test('using an option fills the post', () => {
  const o = { caption: 'Fresh bread', hashtags: ['#Kumasi'], title: 'Fresh bread daily', platform_texts: [{ platform: 'x', text: 'Bread! #Kumasi' }] };
  const r = applyOption({ caption: '', overrides: { x: { caption: 'old' }, instagram: { caption: 'old ig' } } }, o, ['x', 'instagram', 'youtube']);
  assert.equal(r.caption, fullText(o));
  assert.equal(r.caption, 'Fresh bread\n\n#Kumasi');
  assert.equal(r.overrides.x.caption, 'Bread! #Kumasi');
  assert.equal(r.overrides.instagram.caption, '', 'old custom text cleared so the new text is used');
  assert.equal(r.overrides.youtube.title, 'Fresh bread daily');
});
