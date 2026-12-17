# Socials Assist Plus

Plan social media posts once, schedule them ahead, and they publish themselves on the right day and time —
Facebook, Instagram, TikTok, YouTube, X, LinkedIn, Threads, Pinterest and Google Business.

- Live app: https://nyamebabaku-lab.github.io/socials-assist-plus/ (after go-live)
- Demo (nothing is posted; switch between owner / manager / staff in Settings): `/demo/`

## Stage 1
- Email sign-in; workspaces (one per brand or client), invite codes
- Roles: Owner, Manager, Staff — per-staff "posts need approval"; approve / send back with a note
- Composer: one post → many accounts, own text/title per platform, live checks against each platform's rules
- Media library (pictures and videos, 50 MB each, Supabase Storage bucket `socialsplus`)
- Calendar: month and week, drag a post to another day (phone: week view, press and hold)
- Publisher: `socialsplus.run_due()` runs every minute (pg_cron). **Test mode**: accounts are test accounts and
  posts are marked published without being sent. Real posting comes in stage 4 when each platform approves the app.

## Stage 2
- Bulk import (`/import`): CSV, Excel or Publer files; column matching; per-row checks; accounts that can't take a
  row are left out for that row; undo an import. Previews for each platform. Alerts bell (+ pop-ups on this device).
  Select many posts to approve or delete.

## Stage 3: AI caption writer
- "Write with AI" in the composer: write 3 options from a short brief, or improve your text (shorter, friendlier,
  call to action…). Fits each chosen platform (own short text for X, titles for YouTube/Pinterest).
- Settings → Brand voice: business details and style the AI uses every time. 300 AI requests per workspace a month
  (`workspaces.ai_monthly_limit`, changed only with SQL).
- Edge Function `supabase/functions/socialsplus-ai`. **Free option: secret `GEMINI_API_KEY`** (Google AI Studio key,
  no card; free-tier content may be used by Google to improve its products; tries `GEMINI_MODEL`, then current
  flash models). **Paid option: `ANTHROPIC_API_KEY`** (Claude `claude-opus-5-5`); used when it's the only key or
  `AI_PROVIDER=claude`. With no valid key the writer says "not switched on yet".
  Deploy: `npx supabase functions deploy socialsplus-ai --project-ref jepkzvunetajsgscoelv --use-api --yes`
- The demo uses a template writer (no AI).

## Stage 4: real posting (Facebook Pages + Instagram first)
- Accounts → Connect account → "Facebook & Instagram": Facebook Login, pick Pages and their Instagram accounts.
  Edge Function `socialsplus-connect` (deploy with `--no-verify-jwt`); Page tokens stored AES-GCM encrypted
  (`SOCIALSPLUS_TOKEN_KEY`) in `account_tokens`, which the app can't read.
- Publisher: `run_due()` queues live accounts in `post_results` (queued → processing → published/failed); cron then
  calls `kick_publisher()`, which wakes Edge Function `socialsplus-publish` (`--no-verify-jwt`, checks
  `SOCIALSPLUS_CRON_SECRET`; URL + secret also in `socialsplus.server_config`). Facebook: text, photo(s), video.
  Instagram: picture, Reel, carousel (waits for processing across runs). Expired logins mark the account
  "Needs reconnecting". New PNG/WebP uploads are converted to JPEG (Instagram only takes JPEG).
- **Needs the Meta app** (see the in-app Setup guides, `/guides`): secrets `META_APP_ID`, `META_APP_SECRET`,
  optional `META_CONFIG_ID`, `META_GRAPH_VERSION` (default v27.0). Redirect URI:
  `https://jepkzvunetajsgscoelv.supabase.co/functions/v1/socialsplus-connect`
- Other platforms: test accounts until their update (guides list what each needs).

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
