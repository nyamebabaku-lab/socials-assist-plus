// Spreadsheet import: read CSV text, guess what each column holds, and turn rows into posts with checks.
// Pure functions (no browser APIs) so they can be tested in Node. Excel files are read in the screen with SheetJS.
import { fromZoned, zoned } from './time.js';
import { checkPost, PLATFORMS, charCount } from './platforms.js';

/** Reads CSV / TSV text into rows (handles quotes, commas and line breaks inside quotes). */
export function parseCSV(text) {
  text = text.replace(/^\uFEFF/, '');
  const first = text.slice(0, text.search(/\r?\n/) >>> 0 || text.length);
  const delim = [',', ';', '\t'].map((d) => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c;
    } else if (c === '"' && cell === '') q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => String(x).trim() !== ''));
}

// What each field can be called in a header (lower-case, without punctuation).
const NAMES = {
  date: ['date', 'datetime', 'date time', 'publish date', 'post date', 'scheduled', 'schedule', 'when', 'scheduled at', 'publish at', 'day and time'],
  time: ['time', 'time ghana', 'post time', 'publish time', 'hour'],
  text: ['text', 'caption', 'message', 'post', 'content', 'body', 'copy', 'description', 'post text'],
  media: ['media url', 'media', 'media urls', 'image', 'image url', 'images', 'video', 'video url', 'file', 'files', 'photo', 'attachment', 'media link', 'link to media'],
  title: ['title', 'youtube title', 'video title', 'pin title', 'headline'],
  platforms: ['platforms', 'platform', 'networks', 'network', 'channels', 'channel', 'accounts', 'account', 'social', 'post to'],
  label: ['label', 'labels', 'tag', 'tags', 'category', 'campaign', 'product', 'type'],
};
export const FIELDS = {
  date: 'Date (and time)', time: 'Time (if separate)', text: 'Post text', media: 'Picture / video links', title: 'Title (YouTube, Pinterest)', platforms: 'Platforms', label: 'Label',
};
const norm = (h) => String(h || '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Best guess of which column (index) holds each field. -1 = none. */
export function guessColumns(headers) {
  const used = new Set();
  const out = {};
  const h = headers.map(norm);
  for (const field of Object.keys(NAMES)) {
    let idx = h.findIndex((x, i) => !used.has(i) && NAMES[field].includes(x));
    if (idx < 0) idx = h.findIndex((x, i) => !used.has(i) && NAMES[field].some((n) => n.length > 3 && x.startsWith(n)));
    if (idx < 0 && field === 'date') idx = h.findIndex((x, i) => !used.has(i) && /date/.test(x));
    out[field] = idx;
    if (idx >= 0) used.add(idx);
  }
  return out;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n) => String(n).padStart(2, '0');

/** Reads a time like "19:00", "7pm", "7:30 PM", "19.00". Returns "HH:MM" or null. */
export function parseTime(s) {
  const m = String(s || '').trim().toLowerCase().match(/^(\d{1,2})(?:[:.](\d{2}))?(?::\d{2})?\s*(am|pm|a\.m\.|p\.m\.)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] || 0);
  const ap = m[3]?.[0];
  if (ap === 'p' && h < 12) h += 12;
  if (ap === 'a' && h === 12) h = 0;
  if (h > 23 || min > 59) return null;
  return `${pad(h)}:${pad(min)}`;
}

/**
 * Reads a date (with or without a time). dayFirst decides 03/04/2027 (3 April) vs (March 4).
 * Returns { ymd, hm|null } or null.
 */
export function parseDate(s, dayFirst = true) {
  s = String(s || '').trim();
  if (!s) return null;
  if (/^\d{5}(\.\d+)?$/.test(s)) {   // Excel serial number
    const ms = Math.round((Number(s) - 25569) * 864e5);
    const d = new Date(ms);
    return { ymd: d.toISOString().slice(0, 10), hm: Number(s) % 1 ? d.toISOString().slice(11, 16) : null };
  }
  let ymd = null, rest = '';
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s]+(.*))?$/);
  if (m) { ymd = [m[1], m[2], m[3]]; rest = m[4] || ''; }
  if (!ymd && (m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:[T\s,]+(.*))?$/))) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    let [d, mo] = dayFirst ? [m[1], m[2]] : [m[2], m[1]];
    if (Number(mo) > 12 && Number(d) <= 12) [d, mo] = [mo, d];   // only one reading makes sense
    ymd = [y, mo, d]; rest = m[4] || '';
  }
  if (!ymd && (m = s.match(/^(?:[a-z]+,?\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,})\.?,?\s+(\d{4})(?:[,\s]+(.*))?$/i))) {
    const mo = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1;
    if (mo) { ymd = [m[3], mo, m[1]]; rest = m[4] || ''; }
  }
  if (!ymd && (m = s.match(/^(?:[a-z]+,?\s+)?([a-z]{3,})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})(?:[,\s]+(.*))?$/i))) {
    const mo = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1;
    if (mo) { ymd = [m[3], mo, m[2]]; rest = m[4] || ''; }
  }
  if (!ymd) return null;
  const [y, mo, d] = ymd.map(Number);
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  rest = rest.replace(/(:\d{2})\.\d+$/, '$1').replace(/Z$|[+-]\d{2}:?\d{2}$/, '').trim();
  return { ymd: `${y}-${pad(mo)}-${pad(d)}`, hm: rest ? parseTime(rest) || 'bad' : null };
}

/** Platform names in a cell ("Facebook, Instagram, YouTube Shorts") → platform ids. */
export function parsePlatforms(cell) {
  const out = new Set();
  for (const raw of String(cell || '').toLowerCase().split(/[,;/|+&\n]| and /)) {
    const t = raw.trim();
    if (!t) continue;
    if (/^(fb|facebook)/.test(t)) out.add('facebook');
    else if (/^(ig|insta)/.test(t)) out.add('instagram');
    else if (/^(tt|tik ?tok)/.test(t)) out.add('tiktok');
    else if (/^(yt|you ?tube)/.test(t)) out.add('youtube');
    else if (/^(x|twitter|tw)\b/.test(t) || t === 'x (twitter)') out.add('x');
    else if (/^(li|linked ?in)/.test(t)) out.add('linkedin');
    else if (/^threads/.test(t)) out.add('threads');
    else if (/^(pin|pinterest)/.test(t)) out.add('pinterest');
    else if (/^(gbp|google)/.test(t)) out.add('gbp');
  }
  return [...out];
}

/** Links or file names in a cell. */
export const splitMedia = (cell) => String(cell || '').split(/[\s,;|]+/).map((x) => x.trim()).filter(Boolean);
export const kindOf = (ref) => (/\.(mp4|mov|m4v|webm|avi|mkv)(\?|#|$)/i.test(ref) ? 'video' : 'image');
const fileName = (ref) => decodeURIComponent(ref.split(/[?#]/)[0].split('/').pop() || ref);

/**
 * Turns spreadsheet rows into posts ready to save, each with its problems.
 * opts: { map, tz, dayFirst, accounts, media, defaultAccounts, defaultTime, asDraft, now }
 * Returns [{ n, caption, scheduled_at, account_ids, mediaRefs: [{ ref, id|null, kind, name }], overrides, label, issues: [{level,msg}] }]
 */
export function buildRows(rows, opts) {
  const { map, tz, dayFirst = true, accounts, media, defaultAccounts = [], defaultTime = '09:00', asDraft = false } = opts;
  const now = opts.now ?? Date.now();
  const get = (r, f) => (map[f] >= 0 ? String(r[map[f]] ?? '').trim() : '');
  const byUrl = new Map(media.map((m) => [m.url, m]));
  const byName = new Map(media.map((m) => [m.name.toLowerCase(), m]));
  return rows.map((r, i) => {
    const issues = [];
    const add = (level, msg) => issues.push({ level, msg });
    const caption = get(r, 'text');

    // when
    let scheduled_at = null;
    const d = parseDate(get(r, 'date'), dayFirst);
    const tCell = get(r, 'time');
    if (!get(r, 'date')) add(asDraft ? 'warn' : 'error', 'No date');
    else if (!d) add('error', `Can't read the date "${get(r, 'date')}"`);
    else {
      let hm = d.hm;
      if (tCell) { hm = parseTime(tCell) || (parseDate(tCell)?.hm) || 'bad'; if (hm === 'bad') add('error', `Can't read the time "${tCell}"`); }
      if (hm === 'bad' && !tCell) add('error', 'Can\'t read the time');
      if (!hm) { hm = defaultTime; add('warn', `No time given — set to ${defaultTime}`); }
      if (hm !== 'bad') {
        scheduled_at = fromZoned(d.ymd, hm, tz);
        if (Date.parse(scheduled_at) < now && !asDraft) add('error', 'This time has already passed');
      }
    }

    // where
    let account_ids = defaultAccounts;
    const pCell = get(r, 'platforms');
    if (map.platforms >= 0 && pCell) {
      const ps = parsePlatforms(pCell);
      if (!ps.length) add('warn', `Didn't recognise the platforms "${pCell}" — using your chosen accounts`);
      else {
        const missing = ps.filter((p) => !accounts.some((a) => a.platform === p));
        if (missing.length) add('warn', `No ${missing.map((p) => PLATFORMS[p].name).join(', ')} account connected — skipped`);
        const found = accounts.filter((a) => ps.includes(a.platform) && (!defaultAccounts.length || defaultAccounts.includes(a.id)));
        account_ids = (found.length ? found : accounts.filter((a) => ps.includes(a.platform))).map((a) => a.id);
      }
    }
    if (!account_ids.length) add('error', 'No accounts to post to');

    // media
    const mediaRefs = splitMedia(get(r, 'media')).map((ref) => {
      if (/^https?:\/\//i.test(ref)) { const m = byUrl.get(ref); return { ref, id: m?.id || null, kind: m?.kind || kindOf(ref), name: fileName(ref) }; }
      const m = byName.get(fileName(ref).toLowerCase());
      if (!m) add('error', `"${ref}" is not in the media library — upload it first or use a web link`);
      return { ref, id: m?.id || null, kind: m?.kind || kindOf(ref), name: fileName(ref), missing: !m };
    });

    // leave out accounts that can't take this post (e.g. YouTube for a picture post, X for long text) instead of failing the row
    if (opts.dropUnfit !== false && account_ids.length) {
      const videos = mediaRefs.filter((m) => m.kind === 'video').length;
      const why = (a) => {
        const P = PLATFORMS[a.platform];
        if (P.media === 'video' && !videos) return 'needs a video';
        if (P.media === 'required' && !mediaRefs.length) return 'needs a picture or video';
        if (P.media === 'image' && mediaRefs.length === videos) return 'needs a picture';
        if (!P.video && videos) return 'doesn\'t take videos';
        if (mediaRefs.length > P.maxMedia) return `takes ${P.maxMedia} file${P.maxMedia > 1 ? 's' : ''} at most`;
        if (charCount(caption) > P.limit) return `text is over ${P.limit.toLocaleString()} characters`;
        return null;
      };
      const reasons = {};
      const keep = account_ids.filter((id) => {
        const a = accounts.find((x) => x.id === id);
        const r = a && why(a);
        if (r) (reasons[r] ||= new Set()).add(PLATFORMS[a.platform].name);
        return a && !r;
      });
      if (keep.length && keep.length < account_ids.length) {
        for (const [r, names] of Object.entries(reasons)) add('warn', `Not sent to ${[...names].join(', ')} (${r})`);
        account_ids = keep;
      }
    }

    // titles: from the sheet, else the first line of the text (warn)
    const overrides = {};
    const platformsHere = [...new Set(account_ids.map((id) => accounts.find((a) => a.id === id)?.platform))];
    const titled = platformsHere.filter((p) => PLATFORMS[p]?.title);
    let title = get(r, 'title');
    if (titled.length && !title && caption) {
      title = caption.split('\n')[0].replace(/#\S+/g, '').trim();
      if (charCount(title) > 100) title = `${[...title].slice(0, 97).join('')}…`;
      add('warn', `${titled.map((p) => PLATFORMS[p].name).join(' and ')} title taken from the first line`);
    }
    for (const p of titled) if (title) overrides[p] = { title: [...title].slice(0, PLATFORMS[p].title).join('') };

    // platform rules (pretend media for the check)
    const fake = mediaRefs.map((m, k) => ({ id: `ref${k}`, kind: m.kind }));
    for (const c of checkPost({ caption, overrides, media_ids: fake.map((m) => m.id), account_ids }, accounts, fake)) {
      if (!issues.some((x) => x.msg === c.msg)) issues.push({ level: c.level === 'error' ? 'error' : 'warn', msg: c.msg });
    }
    return { n: i + 1, caption, scheduled_at, account_ids, mediaRefs, overrides, label: get(r, 'label'), issues };
  });
}

/** "Wed 17 Dec 2026, 19:00" for the preview table. */
export function whenLabel(iso, tz) {
  if (!iso) return '—';
  const z = zoned(iso, tz);
  return `${z.ymd} ${z.hm}`;
}
