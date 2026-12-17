// Browser walk-through of the demo build. Run: npm run build, then node tests/e2e-demo.mjs [shots-dir]
// (Not part of `npm test`: it needs Chromium.)
import { chromium } from 'playwright-core';
import { spawn } from 'child_process';
import { mkdirSync } from 'fs';

const SHOTS = process.argv[2] || 'build/shots';
mkdirSync(SHOTS, { recursive: true });
const PORT = 4179;
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'pipe' });
await new Promise((r) => { server.stdout.on('data', (d) => /Local/.test(d) && r()); setTimeout(r, 8000); });
const URL = `http://localhost:${PORT}/demo/`;

const browser = await chromium.launch({ executablePath: process.env.CHROME || `${process.env.HOME}/.cache/ms-playwright/chromium-1148/chrome-linux/chrome` });
const results = [];
const errors = [];
async function step(name, fn) {
  try { await fn(); results.push(['✔', name]); } catch (e) {
    results.push(['✖', name, e.message.split('\n').slice(0, 3).join(' | ')]);
    await page.screenshot({ path: `${SHOTS}/FAIL-${name.replace(/\W+/g, '-')}.png` }).catch(() => {});
  }
}
const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, timezoneId: 'Africa/Accra' });
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && !/favicon|manifest/.test(m.text()) && errors.push(m.text()));
const shot = (n, p = page) => p.screenshot({ path: `${SHOTS}/${n}.png` });
/** Account chip in the composer, by platform name (e.g. 'Instagram'). */
const acc = (platform) => page.locator('button[aria-pressed]').filter({ has: page.locator(`svg[aria-label="${platform}"]`) }).first();
const toast = (re) => page.getByRole('status').filter({ hasText: re }).first().waitFor({ timeout: 6000 });
const viewAs = async (name) => {
  await page.goto(`${URL}#/settings`);
  await page.getByRole('button', { name: new RegExp(name) }).click();
  await toast(new RegExp(`viewing as ${name}`, 'i'));
};

await step('home loads with the demo workspace', async () => {
  await page.goto(URL);
  await page.getByRole('heading', { name: 'Asante Bakery' }).waitFor({ timeout: 15000 });
  await page.getByText('Up next').waitFor();
  await shot('01-home');
});

await step('calendar shows posts; drag moves one to another day', async () => {
  await page.goto(`${URL}#/calendar`);
  await page.getByText('Drag a post').waitFor();
  await shot('02-calendar-month');
  // a scheduled post two days ahead → drag to four days ahead
  const today = await page.evaluate(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Accra' }).format(new Date()));
  const add = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
  let from = add(today, 2), to = add(today, 4);
  if (from.slice(0, 7) !== today.slice(0, 7) || to.slice(0, 7) !== today.slice(0, 7)) await page.getByRole('button', { name: 'Week' }).click();
  const chip = page.locator(`[data-day="${from}"] button[title^="Scheduled"]`).first();
  await chip.waitFor();
  const caption = (await chip.getAttribute('title')).split(' — ')[1];
  const a = await chip.boundingBox();
  const b = await page.locator(`[data-day="${to}"]`).first().boundingBox();
  await page.mouse.move(a.x + 20, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + 40, a.y + 20, { steps: 4 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
  await shot('03-calendar-dragging');
  await page.mouse.up();
  await toast(/Moved to/);
  await page.locator(`[data-day="${to}"] button[title*="${caption.slice(0, 20)}"]`).first().waitFor();
  if (await page.getByRole('dialog').count()) throw new Error('drop also opened the post');
});

await step('composer: platform checks block, then schedule with a picture', async () => {
  await page.goto(`${URL}#/compose`);
  await page.getByRole('heading', { name: 'Create post' }).waitFor();
  await acc('Instagram').click();
  await acc('Facebook').click();
  await page.getByPlaceholder(/What do you want to say/).fill('Test post from the walk-through 🍞 #Kumasi');
  await page.getByText('Instagram needs a photo or video.').waitFor();
  await page.getByRole('button', { name: /^Schedule$/ }).click();
  await toast(/Fix the problems first/);
  await page.getByRole('button', { name: 'Library' }).click();
  await page.getByRole('dialog').locator('button.aspect-square').first().click();
  await page.getByRole('button', { name: /Use 1 file/ }).click();
  await page.getByText(/Ready for/).waitFor();
  await page.getByRole('button', { name: 'Tomorrow 12 pm' }).click();
  await shot('04-composer');
  await page.getByRole('button', { name: /^Schedule$/ }).click();
  await toast(/Scheduled/);
});

await step('own text per platform + X limit', async () => {
  await page.goto(`${URL}#/compose`);
  await acc('X').click();
  await page.getByPlaceholder(/What do you want to say/).fill('x'.repeat(300));
  await page.getByText(/300 characters; X allows 280/).waitFor();
  await page.getByText('Change it for one platform').locator('xpath=..').getByRole('button').first().click();
  await page.getByLabel('Text for X').fill('Short version for X');
  await page.getByText(/Ready for X/).waitFor();
});

await step('post now → published in test mode', async () => {
  await page.goto(`${URL}#/compose`);
  await acc('Facebook').click();
  await page.getByPlaceholder(/What do you want to say/).fill('Posting right now');
  await page.getByRole('button', { name: /Post now/ }).click();
  await toast(/Posting now/);
  await page.goto(`${URL}#/posts?tab=sent`);
  await page.getByText('Posting right now').first().click();
  await page.getByText(/Test — not sent/).first().waitFor({ timeout: 8000 });
  await shot('05-post-view-published');
  await page.keyboard.press('Escape');
});

await step('staff post needs approval', async () => {
  await viewAs('Esi Boateng');
  await page.goto(`${URL}#/compose`);
  await acc('Facebook').click();
  await page.getByPlaceholder(/What do you want to say/).fill('Staff idea: free tea with every loaf');
  await page.getByRole('button', { name: /Send for approval/ }).click();
  await toast(/Sent for approval/);
  await page.goto(`${URL}#/team`);
  await page.getByRole('heading', { name: 'Asante Bakery' }).waitFor();   // staff are sent home from Team
});

await step('manager approves one post and sends another back', async () => {
  await viewAs('Kofi Mensah');
  await page.goto(`${URL}#/posts?tab=pending`);
  await page.getByText('Staff idea: free tea with every loaf').click();
  await shot('06-approval');
  await page.getByRole('button', { name: /^Approve$/ }).click();
  await toast(/Approved and scheduled/);
  await page.keyboard.press('Escape');
  await page.getByText(/Our Christmas hampers are going fast/).click();
  await page.getByRole('button', { name: /Send back/ }).click();
  await page.getByPlaceholder(/what to change|e\.g\. Please add/).fill('Say how much a hamper costs');
  await page.getByRole('button', { name: /Send back/ }).click();
  await toast(/Sent back/);
});

await step('staff sees the note on the sent-back post', async () => {
  await viewAs('Esi Boateng');
  await page.goto(URL);
  await page.getByText(/Sent back to you/).waitFor();
  await page.getByText(/Our Christmas hampers/).first().click();
  await page.getByText('Say how much a hamper costs').waitFor();
  await page.keyboard.press('Escape');
});

await step('retry a partly published post (manager)', async () => {
  await viewAs('Ama Owusu');
  await page.goto(`${URL}#/posts?tab=failed`);
  await page.getByText(/Birthday coming up/).click();
  await page.getByText(/connection expired/).waitFor();
  await page.getByRole('button', { name: /Try again/ }).click();
  await toast(/Trying again/);
  await page.keyboard.press('Escape');
});

await step('accounts: add a test account', async () => {
  await page.goto(`${URL}#/accounts`);
  await page.getByRole('button', { name: /Connect account/ }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'LinkedIn' }).click();
  await page.getByPlaceholder(/e\.g\. capitalo2/).fill('Ama Owusu (personal)');
  await page.getByRole('button', { name: 'Add account' }).click();
  await toast(/LinkedIn account added/);
  await shot('07-accounts');
});

await step('team: turn approval off for staff', async () => {
  await page.goto(`${URL}#/team`);
  await page.getByText('Invite code').waitFor();
  await page.getByRole('switch').first().click();
  await toast(/schedule directly/);
  await shot('08-team');
});

await step('media: upload a picture', async () => {
  await page.goto(`${URL}#/media`);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await page.locator('input[type=file]').setInputFiles({ name: 'dot.png', mimeType: 'image/png', buffer: png });
  await toast(/File added/);
  await page.getByText('dot.jpg').waitFor();
  await shot('09-media');
});

await step('workspace switch', async () => {
  await page.goto(URL);
  await page.getByRole('button', { name: /Asante Bakery.*Workspace/ }).click();
  await page.getByRole('dialog').getByText('Kumasi Fitness Club').click();
  await page.getByRole('heading', { name: 'Kumasi Fitness Club' }).waitFor();
  await page.getByRole('button', { name: /Kumasi Fitness Club.*Workspace/ }).click();
  await page.getByRole('dialog').getByText('Asante Bakery').click();
  await page.getByRole('heading', { name: 'Asante Bakery' }).waitFor();
});

await step('bulk import: the real 190-post Publer file', async () => {
  await viewAs('Ama Owusu');
  await page.goto(`${URL}#/import`);
  await page.locator('input[type=file]').setInputFiles('/home/BrandsME/projects/social-schedule/out/publer-import-ready.csv');
  await page.getByText(/publer-import-ready\.csv/).waitFor();
  const ready = Number((await page.getByText(/^\d+ ready/).first().innerText()).match(/\d+/)[0]);
  if (ready < 185) throw new Error(`only ${ready} rows ready`);
  await page.getByText(/Not sent to YouTube/).first().waitFor();
  await shot('14-import-check');
  await page.getByRole('button', { name: new RegExp(`Schedule ${ready} posts`) }).click();
  await toast(/posts imported/);
  await page.getByText('Past imports').waitFor();
  await page.goto(`${URL}#/calendar`);
  await page.getByText(/Meet FCF Tonic|Ladies, meet FCF|Meet Living Bitters/).first().waitFor({ timeout: 10000 }).catch(() => {});
  await shot('15-calendar-after-import');
});

await step('undo the import', async () => {
  await page.goto(`${URL}#/import`);
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: /Undo/ }).first().click();
  await toast(/posts removed/);
});

await step('previews show per platform', async () => {
  await page.goto(`${URL}#/compose`);
  await acc('Instagram').click();
  await acc('X').click();
  await page.getByPlaceholder(/What do you want to say/).fill('A long caption that goes past the Instagram fold so we can see the more link working properly here, yes, quite long indeed for this test #bread');
  await page.getByRole('button', { name: 'Library' }).click();
  await page.getByRole('dialog').locator('button.aspect-square').first().click();
  await page.getByRole('button', { name: /Use 1 file/ }).click();
  await page.getByText('Preview', { exact: true }).waitFor();
  await page.getByText('… more').first().waitFor();
  await page.locator('button[title="X"]').click();
  await page.getByText(/asantebakery · Just now|@asantebakery · /).first().waitFor();
  await page.getByText('Preview', { exact: true }).scrollIntoViewIfNeeded();
  await shot('16-preview');
});

await step('alerts: staff submits → manager gets an alert → approves many at once', async () => {
  await page.goto(`${URL}#/team`);   // turn approval back on for Esi
  await page.getByText('Invite code').waitFor();
  await page.getByRole('switch').first().click();
  await toast(/approv/);
  await viewAs('Esi Boateng');
  await page.goto(`${URL}#/compose`);
  await acc('Facebook').click();
  await page.getByPlaceholder(/What do you want to say/).fill('Alert test post');
  await page.getByRole('button', { name: /Send for approval/ }).first().click();
  await toast(/Sent for approval/);
  await viewAs('Kofi Mensah');
  await page.goto(URL);
  await page.getByRole('button', { name: /Alerts, \d+ new/ }).first().click();
  await page.getByText('Esi Boateng sent a post for approval').first().waitFor();
  await shot('17-alerts');
  await page.getByText(/Alert test post/).first().click();
  await page.getByRole('button', { name: /^Approve$/ }).waitFor();
  await page.keyboard.press('Escape');
  await page.goto(`${URL}#/posts?tab=pending`);
  await page.getByRole('button', { name: /^Select$/ }).click();
  await page.getByRole('button', { name: /^Select all$/ }).click();
  await page.getByRole('button', { name: /Approve \d+/ }).click();
  await toast(/approved/);
  await viewAs('Esi Boateng');
  await page.goto(URL);
  await page.getByRole('button', { name: /Alerts, \d+ new/ }).first().click();
  await page.getByText('Your post was approved').first().waitFor();
  await page.keyboard.press('Escape');
});

await step('AI writer: write 3 options, use one, then improve it', async () => {
  await viewAs('Ama Owusu');
  await page.goto(`${URL}#/compose`);
  await acc('Facebook').click();
  await acc('X').click();
  await page.getByRole('button', { name: /Write with AI/ }).click();
  await page.getByPlaceholder(/Christmas cakes now taking orders/).fill('Christmas cakes now taking orders, three sizes, order on WhatsApp three days ahead');
  await page.getByRole('button', { name: /Write 3 options/ }).click();
  await page.getByText('Option 3').waitFor();
  await page.getByText(/AI requests left this month/).waitFor();
  await shot('18-ai-writer');
  await page.getByRole('button', { name: /Use this/ }).first().click();
  await toast(/Text added/);
  const text = await page.getByPlaceholder(/What do you want to say/).inputValue();
  if (!/Christmas cakes/i.test(text)) throw new Error(`text not filled: ${text}`);
  await page.getByRole('button', { name: /Write with AI/ }).click();
  await page.getByRole('button', { name: /Add call to action/ }).click();
  await page.getByText('Option 2').waitFor();
  await page.keyboard.press('Escape');
});

await step('settings: brand voice', async () => {
  await page.goto(`${URL}#/settings`);
  await page.getByText(/AI writer: brand voice/).waitFor();
  await page.getByText(/AI requests this month/).waitFor();
});

await step('connect Facebook & Instagram (demo login), post goes out for real', async () => {
  await viewAs('Ama Owusu');
  await page.goto(`${URL}#/accounts`);
  await page.getByRole('button', { name: /Connect account/ }).click();
  await page.getByRole('button', { name: /Facebook & Instagram/ }).click();
  await page.getByText('Choose accounts to connect').waitFor();
  await shot('19-connect-pick');
  await page.getByRole('button', { name: /^Connect 3$/ }).click();
  await toast(/3 accounts connected/);
  await page.getByText('Connected').first().waitFor();
  await page.goto(`${URL}#/compose`);
  await page.locator('button[aria-pressed]').filter({ has: page.locator('svg[aria-label="Facebook"]') }).filter({ hasText: 'Deliveries' }).click();
  await page.getByPlaceholder(/What do you want to say/).fill('Live demo post to a connected Page');
  await page.getByRole('button', { name: /Post now/ }).click();
  await toast(/Posting now/);
  await page.goto(`${URL}#/posts?tab=sent`);
  await page.getByText('Live demo post to a connected Page').first().click();
  await page.getByText(/^Published$/).first().waitFor({ timeout: 20000 });
  await page.keyboard.press('Escape');
});

await step('setup guides', async () => {
  await page.goto(`${URL}#/guides`);
  await page.getByText('Facebook Pages + Instagram').waitFor();
  await page.getByText('jepkzvunetajsgscoelv.supabase.co/functions/v1/socialsplus-connect').waitFor();
  await shot('20-guides');
});

// ---------------------------------------------------------------- phone
const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Africa/Accra' });
const p2 = await phone.newPage();
p2.on('pageerror', (e) => errors.push(`phone: ${e.message}`));
await step('phone layout: home, calendar, composer', async () => {
  await p2.goto(URL);
  await p2.getByText('Up next').waitFor({ timeout: 15000 });
  await shot('10-phone-home', p2);
  await p2.goto(`${URL}#/calendar`);
  await p2.getByText('Drag a post').waitFor();
  await shot('11-phone-calendar', p2);
  await p2.goto(`${URL}#/compose`);
  await p2.getByRole('heading', { name: 'Create post' }).waitFor();
  await shot('12-phone-composer', p2);
  const w = await p2.evaluate(() => document.documentElement.scrollWidth);
  if (w > 392) throw new Error(`page is ${w}px wide — sideways scrolling`);
});
await step('dark mode', async () => {
  await page.goto(`${URL}#/settings`);
  await page.getByRole('button', { name: /Dark/ }).click();
  await page.goto(`${URL}#/calendar`);
  await page.getByText('Drag a post').waitFor();
  await shot('13-dark-calendar');
});

await browser.close();
server.kill();
for (const r of results) console.log(r.join('  '));
if (errors.length) console.log('\nPage errors:\n' + [...new Set(errors)].join('\n'));
const bad = results.filter((r) => r[0] === '✖').length;
console.log(`\n${results.length - bad}/${results.length} passed`);
process.exit(bad || errors.length ? 1 : 0);
