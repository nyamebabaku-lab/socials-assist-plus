// Connects Facebook Pages + Instagram accounts with Facebook Login. Deploy with --no-verify-jwt (Facebook redirects
// here without a Supabase login); the POST actions check the user themselves.
//   POST { action: 'start', workspace_id, return_to }  -> { url }   (managers only)
//   GET  ?code&state (from Facebook)                    -> redirect to the app: #/accounts?connect=<pending id>
//   POST { action: 'list', id }                          -> { platform, items: [...] } (no tokens)
//   POST { action: 'finish', id, keys: [...] }           -> { added }
// Secrets: META_APP_ID, META_APP_SECRET, optional META_CONFIG_ID (Facebook Login for Business), META_GRAPH_VERSION,
// SOCIALSPLUS_TOKEN_KEY, SOCIALSPLUS_APP_ORIGINS (comma list of allowed app addresses).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { seal } from '../_shared/crypto.ts';
import { listMetaAccounts, MetaError } from '../_shared/meta.ts';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const VER = Deno.env.get('META_GRAPH_VERSION') || 'v27.0';
const SCOPES = ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts', 'business_management', 'instagram_basic', 'instagram_content_publish'];
const ORIGINS = (Deno.env.get('SOCIALSPLUS_APP_ORIGINS') || 'https://nyamebabaku-lab.github.io,http://localhost:5173,http://localhost:4173').split(',').map((s) => s.trim());
const selfUrl = () => `${Deno.env.get('SUPABASE_URL')}/functions/v1/socialsplus-connect`;
const back = (to: string, q: string) => Response.redirect(`${to.split('#')[0]}#/accounts?${q}`, 302);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const url = Deno.env.get('SUPABASE_URL')!;
  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { db: { schema: 'socialsplus' } });
  const appId = Deno.env.get('META_APP_ID'), secret = Deno.env.get('META_APP_SECRET');

  // ---------------------------------------------------------------- Facebook sends the person back here
  if (req.method === 'GET') {
    const q = new URL(req.url).searchParams;
    const { data: st } = await db.from('oauth_states').delete().eq('state', q.get('state') || '-').select().maybeSingle();
    if (!st) return new Response('This sign-in link has expired. Go back to the app and try again.', { status: 400 });
    if (Date.now() - Date.parse(st.created_at) > 20 * 60_000) return back(st.return_to, 'connect_error=' + encodeURIComponent('That took too long. Please try again.'));
    if (q.get('error') || !q.get('code')) return back(st.return_to, 'connect_error=' + encodeURIComponent(q.get('error_description') || 'Facebook sign-in was cancelled.'));
    try {
      const found = await listMetaAccounts(fetch, VER, appId!, secret!, selfUrl(), q.get('code')!);
      if (!found.length) return back(st.return_to, 'connect_error=' + encodeURIComponent('No Facebook Pages were shared. Try again and tick your Pages (and their Instagram accounts) when Facebook asks.'));
      const items = await Promise.all(found.map(async (x) => ({ ...x, token: await seal(x.token) })));
      const { data: pend } = await db.from('oauth_pending').insert({ workspace_id: st.workspace_id, user_id: st.user_id, platform: 'meta', items }).select('id').single();
      return back(st.return_to, `connect=${pend.id}`);
    } catch (e) {
      console.error('callback', (e as Error).message);
      return back(st.return_to, 'connect_error=' + encodeURIComponent(e instanceof MetaError ? e.message : 'Could not finish connecting. Please try again.'));
    }
  }

  // ---------------------------------------------------------------- app calls (signed in)
  try {
    const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
    const { data: u } = await userClient.auth.getUser();
    if (!u?.user) return json({ error: 'Please sign in' }, 401);
    const body = await req.json().catch(() => ({}));
    const isManager = async (ws: string) => {
      const { data: m } = await db.from('members').select('role, status').eq('workspace_id', ws).eq('user_id', u.user.id).maybeSingle();
      return !!m && m.status === 'active' && (m.role === 'owner' || m.role === 'manager');
    };

    if (body.action === 'start') {
      if (!appId || !secret || !Deno.env.get('SOCIALSPLUS_TOKEN_KEY')) return json({ error: 'Facebook and Instagram connection is not set up yet. See the setup guide.', setup: true }, 503);
      if (!(await isManager(body.workspace_id))) return json({ error: 'Only owners and managers can connect accounts' }, 403);
      const to = String(body.return_to || '');
      if (!ORIGINS.some((o) => to.startsWith(`${o}/`) || to === o)) return json({ error: 'This app address is not allowed' }, 400);
      const state = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');
      await db.from('oauth_states').delete().lt('created_at', new Date(Date.now() - 3600_000).toISOString());
      await db.from('oauth_states').insert({ state, workspace_id: body.workspace_id, user_id: u.user.id, platform: 'meta', return_to: to });
      const p = new URLSearchParams({ client_id: appId, redirect_uri: selfUrl(), state, response_type: 'code' });
      const config = Deno.env.get('META_CONFIG_ID');
      if (config) p.set('config_id', config); else p.set('scope', SCOPES.join(','));
      return json({ url: `https://www.facebook.com/${VER}/dialog/oauth?${p}` });
    }

    const { data: pend } = await db.from('oauth_pending').select('*').eq('id', body.id || '00000000-0000-0000-0000-000000000000').maybeSingle();
    if (!pend || pend.user_id !== u.user.id || Date.now() - Date.parse(pend.created_at) > 60 * 60_000) return json({ error: 'This connection has expired. Please connect again.' }, 404);
    if (!(await isManager(pend.workspace_id))) return json({ error: 'Only owners and managers can connect accounts' }, 403);
    const { data: existing } = await db.from('accounts').select('id, platform, external_id').eq('workspace_id', pend.workspace_id).in('platform', ['facebook', 'instagram']);
    const has = (x: { platform: string; external_id: string }) => (existing || []).find((a: { platform: string; external_id: string }) => a.platform === x.platform && a.external_id === x.external_id);

    if (body.action === 'list') {
      return json({ workspace_id: pend.workspace_id, items: pend.items.map(({ token: _t, ...x }: { token: string }) => ({ ...x, already: !!has(x as never) })) });
    }
    if (body.action === 'finish') {
      const keys: string[] = Array.isArray(body.keys) ? body.keys : [];
      let added = 0;
      for (const x of pend.items.filter((i: { key: string }) => keys.includes(i.key))) {
        const row = { name: String(x.name).slice(0, 120), handle: x.handle || '', avatar: x.avatar, mode: 'live', status: 'ok', external_id: x.external_id };
        const old = has(x);
        let id = old?.id;
        if (old) await db.from('accounts').update(row).eq('id', old.id);
        else id = (await db.from('accounts').insert({ ...row, workspace_id: pend.workspace_id, platform: x.platform }).select('id').single()).data?.id;
        if (!id) continue;
        await db.from('account_tokens').upsert({ account_id: id, access_token: x.token, refresh_token: null, expires_at: null, extra: { page_id: x.page_id, page_name: x.page_name, connected_by: u.user.id, connected_at: new Date().toISOString() } });
        added++;
      }
      await db.from('oauth_pending').delete().eq('id', pend.id);
      return json({ added });
    }
    return json({ error: 'Unknown action' }, 400);
  } catch (e) {
    console.error('connect', (e as Error).message);
    return json({ error: 'Something went wrong. Please try again.' }, 500);
  }
});
