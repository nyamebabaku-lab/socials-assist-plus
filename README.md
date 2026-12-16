# Socials Assist Plus

Plan social media posts once, schedule them ahead, and they publish themselves on the right day and time —
Facebook, Instagram, TikTok, YouTube, X, LinkedIn, Threads, Pinterest and Google Business.

- Live app: https://nyamebabaku-lab.github.io/socials-assist-plus/ (after go-live)
- Demo (nothing is posted; switch between owner / manager / staff in Settings): `/demo/`

## Stage 1 (this version)
- Email sign-in; workspaces (one per brand or client), invite codes
- Roles: Owner, Manager, Staff — per-staff "posts need approval"; approve / send back with a note
- Composer: one post → many accounts, own text/title per platform, live checks against each platform's rules
- Media library (pictures and videos, 50 MB each, Supabase Storage bucket `socialsplus`)
- Calendar: month and week, drag a post to another day (phone: week view, press and hold)
- Publisher: `socialsplus.run_due()` runs every minute (pg_cron). **Test mode**: accounts are test accounts and
  posts are marked published without being sent. Real posting comes in stage 4 when each platform approves the app.

## Code
- `src/lib/` pure logic (platform rules, time zones, approval rules) — `npm test`
- `src/data/live.js` (Supabase) and `src/data/demo.js` (on-device pretend server) have the same shape
- `supabase/migrations/0001_socialsplus.sql` schema, row-level security, publisher; `tests/rls.test.mjs` checks it on PGlite
- Browser walk-through of the demo: `npm run build && node tests/e2e-demo.mjs` (needs Chromium; see the script)

## Run
```
npm install
npm run dev:demo      # demo with pretend data
npm run dev           # live, needs .env.local with VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
npm test
```
