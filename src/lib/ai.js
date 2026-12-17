// AI caption writer helpers shared by the screen, the live API and the demo.
import { PLATFORMS, charCount } from './platforms.js';

export const TONES = [['friendly', 'Friendly'], ['fun', 'Fun'], ['professional', 'Professional'], ['bold', 'Bold / salesy'], ['calm', 'Calm & caring'], ['inspiring', 'Inspiring']];
export const LANGUAGES = [['en', 'English'], ['twi_mix', 'English + a little Twi'], ['pidgin', 'Pidgin'], ['fr', 'French']];
export const LENGTHS = [['short', 'Short'], ['medium', 'Medium'], ['long', 'Long']];
export const ACTIONS = [['shorter', 'Shorter'], ['friendlier', 'Friendlier'], ['professional', 'More professional'], ['hook', 'Stronger opening'], ['cta', 'Add call to action'], ['emojis', 'Add emojis'], ['longer', 'Longer'], ['fix', 'Fix spelling']];

/** The full main text for an option: caption + hashtags. */
export const fullText = (o) => (o.hashtags?.length ? `${o.caption}\n\n${o.hashtags.join(' ')}` : o.caption);

/** Puts an option into the composer form: main text, per-platform texts and titles. */
export function applyOption(form, o, platforms) {
  const overrides = { ...form.overrides };
  for (const p of platforms) {
    const own = o.platform_texts?.find((x) => x.platform === p)?.text;
    const next = { ...(overrides[p] || {}) };
    next.caption = own || '';
    if (PLATFORMS[p].title && o.title) next.title = [...o.title].slice(0, PLATFORMS[p].title).join('');
    overrides[p] = next;
  }
  return { caption: fullText(o), overrides };
}

/** Which chosen platforms an option's main text would be too long for (and that have no own text). */
export function tooLong(o, platforms) {
  return platforms.filter((p) => !o.platform_texts?.some((x) => x.platform === p) && charCount(fullText(o)) > PLATFORMS[p].limit);
}

// ---------------------------------------------------------------- demo writer (no AI, just templates)
const pick = (arr, i) => arr[i % arr.length];
const EMO = { friendly: ['😊', '🙌', '✨'], fun: ['🎉', '😄', '🔥'], professional: ['✅', '📌', '➡️'], bold: ['🔥', '⚡', '🚀'], calm: ['🌿', '💛', '🤍'], inspiring: ['🌟', '💪', '🙏'] };
const OPEN = {
  friendly: ['Good news, friends!', 'Hello family!', 'We have something for you:'],
  fun: ['Guess what? 👀', 'Okay, this one is exciting!', 'Stop scrolling for a second!'],
  professional: ['We are pleased to share:', 'Announcement:', 'For our valued customers:'],
  bold: ['Don\'t miss this!', 'This is the one you\'ve been waiting for!', 'Big news!'],
  calm: ['A little note for you today.', 'Take a moment for this:', 'Something gentle to share:'],
  inspiring: ['Every great day starts with a small step.', 'Here\'s to doing better, together.', 'Dream it. Do it.'],
};
const CTA = ['Send us a message to order.', 'Visit us today.', 'Tap the link in our bio.', 'Call or WhatsApp us.', 'Tell a friend who needs this!'];
const TWI = ['Akwaaba!', 'Ɛyɛ dɛ paa!', 'Medaase!'];
const clean = (s) => s.replace(/\s+/g, ' ').trim().replace(/^[a-z]/, (c) => c.toUpperCase()).replace(/([^.!?])$/, '$1.');
const tagsFor = (brief, business) => {
  const words = `${brief} ${business}`.toLowerCase().match(/[a-z]{4,}/g) || [];
  const skip = new Set(['this', 'that', 'with', 'from', 'your', 'have', 'will', 'about', 'every', 'there', 'their', 'they', 'what', 'when', 'post', 'week', 'today', 'taking', 'three', 'ahead', 'order', 'orders', 'sizes', 'days']);
  const uniq = [...new Set(words.filter((w) => !skip.has(w)))].slice(0, 4).map((w) => `#${w[0].toUpperCase()}${w.slice(1)}`);
  return [...uniq, '#Ghana', '#Kumasi', '#SupportLocal'].slice(0, 6);
};

export function demoWrite(req, business) {
  const tone = req.tone || 'friendly';
  const e = EMO[tone] || EMO.friendly;
  const em = (i) => (req.emojis === false ? '' : ` ${e[i % e.length]}`);
  const n = req.mode === 'improve' ? 2 : Math.min(req.count || 3, 4);
  const src = req.mode === 'improve' ? String(req.text || '').replace(/#\S+/g, '').trim() : String(req.brief || '').trim();
  const tags = req.hashtags === false ? [] : tagsFor(src, business);
  const out = [];
  for (let i = 0; i < n; i++) {
    let caption;
    if (req.mode === 'improve') {
      const a = req.action;
      if (a === 'shorter') caption = clean(src.split(/(?<=[.!?])\s/)[0]).slice(0, 140) + em(i);
      else if (a === 'fix') caption = clean(src);
      else if (a === 'emojis') caption = `${clean(src)}${em(0)}${em(1)}`;
      else if (a === 'cta') caption = `${clean(src)} ${pick(CTA, i)}${em(i)}`;
      else if (a === 'hook') caption = `${pick(OPEN.bold, i)}${em(i)}\n${clean(src)}`;
      else if (a === 'longer') caption = `${pick(OPEN[tone] || OPEN.friendly, i)}${em(i)}\n\n${clean(src)}\n\nWe'd love to see you. ${pick(CTA, i + 1)}`;
      else caption = `${pick((OPEN[a === 'professional' ? 'professional' : 'friendly']), i)} ${clean(src)}${em(i)}`;
    } else {
      const lead = pick(OPEN[tone] || OPEN.friendly, i);
      const body = clean(src);
      const twi = req.language === 'twi_mix' ? ` ${pick(TWI, i)}` : '';
      caption = req.length === 'short' ? `${body}${em(i)}${twi}`
        : req.length === 'long' ? `${lead}${em(i)}\n\n${body}\n\n✔ Made with care by ${business}\n✔ Ready when you are\n\n${pick(CTA, i)}${twi}`
        : `${lead}${em(i)} ${body} ${pick(CTA, i)}${twi}`;
    }
    const platform_texts = [];
    for (const p of req.platforms || []) {
      const lim = PLATFORMS[p]?.limit;
      const full = tags.length ? `${caption}\n\n${tags.join(' ')}` : caption;
      if (lim && charCount(full) > lim) {
        const t = tags.slice(0, p === 'gbp' ? 0 : 2).join(' ');
        const room = lim - (t ? t.length + 1 : 0) - 1;
        const short = [...caption.replace(/\n+/g, ' ')].slice(0, room).join('');
        platform_texts.push({ platform: p, text: `${short.length < caption.length ? `${short.slice(0, -1)}…` : short}${t ? ` ${t}` : ''}` });
      }
    }
    const title = (req.platforms || []).some((p) => PLATFORMS[p]?.title) ? [...src.split(/[.!?\n]/)[0]].slice(0, 90).join('').trim() : '';
    out.push({ caption, hashtags: tags.slice(0, i === 2 ? 3 : 6), title, platform_texts });
  }
  return out;
}
