// Sends queued live posts (Facebook Pages, Instagram). Woken by pg_cron (socialsplus.kick_publisher) with the
// x-cron-secret header. Deploy with --no-verify-jwt. Secrets: SOCIALSPLUS_CRON_SECRET, SOCIALSPLUS_TOKEN_KEY,
// META_GRAPH_VERSION (optional, default v27.0).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { open } from '../_shared/crypto.ts';
import { MetaError, publishFacebook, startInstagram, stepInstagram, type IgState, type Media } from '../_shared/meta.ts';

const VER = Deno.env.get('META_GRAPH_VERSION') || 'v27.0';
const MAX_TRIES = 6;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

Deno.serve(async (req) => {
  const secret = Deno.env.get('SOCIALSPLUS_CRON_SECRET');
  if (!secret || req.headers.get('x-cron-secret') !== secret) return new Response('no', { status: 401 });
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { db: { schema: 'socialsplus' } });
  const started = Date.now();
  let done = 0;
  while (Date.now() - started < 80_000) {
    const { data: work, error } = await db.rpc('claim_work', { n: 10 });
    if (error) { console.error('claim_work', error.message); break; }
    if (!work?.length) break;
    for (let i = 0; i < work.length; i += 3) await Promise.all(work.slice(i, i + 3).map((w: Row) => handle(db, w).catch((e) => console.error('handle', w.id, e))));
    done += work.length;
  }
  return new Response(JSON.stringify({ done }), { headers: { 'Content-Type': 'application/json' } });
});

type Row = { id: string; post_id: string; account_id: string; platform: string; status: string; extra: Record<string, unknown>; tries: number };
// deno-lint-ignore no-explicit-any
type Db = any;

async function handle(db: Db, w: Row) {
  const save = async (patch: Record<string, unknown>) => {
    await db.from('post_results').update({ ...patch, at: new Date().toISOString() }).eq('id', w.id);
    if (patch.status === 'published' || patch.status === 'failed') await db.rpc('finish_post', { p_id: w.post_id });
  };
  const fail = (msg: string) => save({ status: 'failed', error: msg.slice(0, 500), locked_until: null });
  try {
    const [{ data: post }, { data: acc }, { data: tok }] = await Promise.all([
      db.from('posts').select('*').eq('id', w.post_id).single(),
      db.from('accounts').select('*').eq('id', w.account_id).single(),
      db.from('account_tokens').select('*').eq('account_id', w.account_id).maybeSingle(),
    ]);
    if (!post || post.status !== 'publishing') return save({ status: 'failed', error: 'The post was changed or deleted before it went out.', locked_until: null });
    if (!acc) return fail('This account was removed.');
    if (!tok?.access_token) return fail('This account is not connected. Connect it again in Accounts.');
    const token = await open(tok.access_token);
    const text = String(post.overrides?.[acc.platform]?.caption || post.caption || '');
    const { data: files } = post.media_ids?.length ? await db.from('media').select('id, kind, url, name').in('id', post.media_ids) : { data: [] };
    const media: Media[] = (post.media_ids || []).map((id: string) => (files || []).find((m: { id: string }) => m.id === id)).filter(Boolean);

    if (acc.platform === 'facebook') {
      const r = await publishFacebook(fetch, VER, acc.external_id, token, text, media);
      await save({ status: 'published', external_id: r.id, url: r.url, error: null, locked_until: null });
    } else if (acc.platform === 'instagram') {
      let state = (w.extra?.ig as IgState) || (await startInstagram(fetch, VER, acc.external_id, token, text, media));
      // pictures are usually ready in seconds: check a few times now; videos carry on next minute
      for (let k = 0; k < 4; k++) {
        const step = await stepInstagram(fetch, VER, acc.external_id, token, text, state);
        if (step.done) return save({ status: 'published', external_id: step.id, url: step.url, error: null, extra: {}, locked_until: null });
        state = step.state;
        await sleep(k < 2 ? 3000 : 6000);
      }
      if (w.tries >= 20) return fail('Instagram took too long to process this file. Try a smaller or shorter video.');
      await save({ status: 'processing', extra: { ig: state }, locked_until: new Date(Date.now() + 45_000).toISOString() });
    } else {
      await fail(`Live posting to ${acc.platform} is not available yet.`);
    }
    if (acc.status !== 'ok') await db.from('accounts').update({ status: 'ok' }).eq('id', acc.id);
  } catch (e) {
    const err = e as MetaError;
    if (err.auth || err.code === 190) await db.from('accounts').update({ status: 'expired' }).eq('id', w.account_id);
    if (err.transient && w.tries < MAX_TRIES) {
      await save({ status: w.status, error: err.message, locked_until: new Date(Date.now() + Math.min(w.tries, 5) * 60_000).toISOString() });
      return;
    }
    await fail(err.message || 'Something went wrong while posting.');
  }
}
