// Socials Assist Plus AI caption writer (Claude). Any active member of the workspace can use it, up to the
// workspace's monthly limit. Input: { workspace_id, mode: 'write'|'improve', brief?, text?, action?, platforms[],
// tone?, language?, length?, emojis?, hashtags?, count? }. Returns { options: [...], used, limit }.
// Secrets: GEMINI_API_KEY (free Google AI Studio key) and/or ANTHROPIC_API_KEY. Gemini is used when its key is set
// (or AI_PROVIDER=gemini), else Claude. Optional: GEMINI_MODEL, SOCIALSPLUS_AI_MODEL (Claude model).
import Anthropic from 'npm:@anthropic-ai/sdk';
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const PLATFORMS: Record<string, { name: string; limit: number; title?: number; note: string }> = {
  facebook: { name: 'Facebook', limit: 63206, note: 'conversational; first ~2 lines show before "See more"; 1-3 hashtags at most' },
  instagram: { name: 'Instagram', limit: 2200, note: 'hook in the first 125 characters; hashtags at the end (5-15 is good, max 30)' },
  tiktok: { name: 'TikTok', limit: 2200, note: 'short and punchy, trend-aware; 3-5 hashtags' },
  youtube: { name: 'YouTube', limit: 5000, title: 100, note: 'needs a TITLE (max 100 characters, searchable, no hashtags); description can be longer' },
  x: { name: 'X', limit: 280, note: 'HARD LIMIT 280 characters including hashtags and spaces; 1-2 hashtags' },
  linkedin: { name: 'LinkedIn', limit: 3000, note: 'professional, value-first; 3-5 hashtags' },
  threads: { name: 'Threads', limit: 500, note: 'HARD LIMIT 500 characters; casual; 1 hashtag at most' },
  pinterest: { name: 'Pinterest', limit: 500, title: 100, note: 'needs a TITLE (max 100 characters); HARD LIMIT 500 characters; keyword-rich description' },
  gbp: { name: 'Google Business Profile', limit: 1500, note: 'local customers searching Google; clear offer and call to action; NO hashtags' },
};
const TONES: Record<string, string> = { friendly: 'friendly and warm', fun: 'fun and playful', professional: 'professional and trustworthy', bold: 'bold and exciting, salesy', calm: 'calm and caring', inspiring: 'inspiring and motivational' };
const LANGS: Record<string, string> = { en: 'English', pidgin: 'Ghanaian Pidgin English', twi_mix: 'English with a few natural Twi words or phrases mixed in (keep it understandable to English readers)', fr: 'French' };
const LENGTHS: Record<string, string> = { short: 'short (1-2 sentences)', medium: 'medium (2-4 sentences)', long: 'long (a short paragraph or a list)' };
const ACTIONS: Record<string, string> = {
  shorter: 'Make it shorter and tighter. Keep the key message.',
  longer: 'Expand it with a bit more detail and a stronger call to action.',
  friendlier: 'Make it friendlier and warmer.',
  professional: 'Make it more professional.',
  emojis: 'Add a few fitting emojis (do not overdo it).',
  fix: 'Fix spelling, grammar and punctuation only. Keep the wording and style.',
  cta: 'Add or strengthen a clear call to action.',
  hook: 'Give it a stronger opening line that stops people scrolling.',
};

const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['options'],
  properties: {
    options: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['caption', 'hashtags', 'title', 'platform_texts'],
        properties: {
          caption: { type: 'string', description: 'Main post text WITHOUT hashtags' },
          hashtags: { type: 'array', items: { type: 'string' }, description: 'Hashtags for the main text, each starting with #' },
          title: { type: 'string', description: 'Video/pin title (max 100 characters) when YouTube or Pinterest is chosen, else empty' },
          platform_texts: {
            type: 'array',
            description: 'Only for chosen platforms where the main text + hashtags would break a hard limit or clearly need a different style. Complete text including any hashtags.',
            items: { type: 'object', additionalProperties: false, required: ['platform', 'text'], properties: { platform: { type: 'string', enum: Object.keys(PLATFORMS) }, text: { type: 'string' } } },
          },
        },
      },
    },
  },
};

const TOWNS = ['accra', 'kumasi', 'tamale', 'takoradi', 'capecoast', 'cape coast', 'tema', 'koforidua', 'sunyani', 'kasoa', 'obuasi', 'techiman', 'bolgatanga', 'lagos', 'abuja', 'eastlegon', 'madina', 'spintex', 'adenta', 'ashaiman', 'nkawkaw', 'winneba'];
const clip = (x: unknown, n: number) => String(x ?? '').slice(0, n).trim();

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { db: { schema: 'socialsplus' } });
    const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
    const { data: u } = await userClient.auth.getUser();
    if (!u?.user) return json({ error: 'Please sign in' }, 401);

    const body = await req.json().catch(() => ({}));
    const wsId = String(body.workspace_id || '');
    const { data: m } = await admin.from('members').select('status, name').eq('workspace_id', wsId).eq('user_id', u.user.id).maybeSingle();
    if (!m || m.status !== 'active') return json({ error: 'You are not in this workspace' }, 403);
    const { data: ws } = await admin.from('workspaces').select('name, brand_voice, ai_monthly_limit').eq('id', wsId).single();
    const { data: used } = await admin.rpc('ai_used', { ws: wsId });
    if ((used ?? 0) >= ws.ai_monthly_limit) return json({ error: `This workspace has used all ${ws.ai_monthly_limit} AI requests for this month.`, used, limit: ws.ai_monthly_limit }, 429);

    const claudeKey = (Deno.env.get('ANTHROPIC_API_KEY') || '').trim();
    const geminiKey = (Deno.env.get('GEMINI_API_KEY') || '').trim();
    const hasClaude = claudeKey.startsWith('sk-ant-');
    const hasGemini = geminiKey.length > 20;
    const provider = Deno.env.get('AI_PROVIDER') === 'claude' && hasClaude ? 'claude' : hasGemini ? 'gemini' : hasClaude ? 'claude' : '';
    if (!provider) return json({ error: 'The AI writer is not switched on yet.' }, 503);

    const mode = body.mode === 'improve' ? 'improve' : 'write';
    const platforms = (Array.isArray(body.platforms) ? body.platforms : []).filter((p: string) => PLATFORMS[p]).slice(0, 9);
    const brief = clip(body.brief, 2000), text = clip(body.text, 6000);
    if (mode === 'write' && !brief) return json({ error: 'Say what the post is about' }, 400);
    if (mode === 'improve' && !text) return json({ error: 'Write some text first' }, 400);
    const count = mode === 'improve' ? 2 : Math.min(Math.max(Number(body.count) || 3, 1), 4);

    const system = [
      'You write social media posts for small businesses, mostly in Ghana and West Africa. Write like a skilled local social media manager: natural, specific and human, never generic marketing filler.',
      'Rules: never invent facts, prices, phone numbers, dates, addresses, towns or cities, or offers that are not in the brief or the business notes; if something is missing, write around it. Only use a place in a hashtag if that place is given. No fake reviews or claims. Keep hashtags relevant (mix of local and topic tags), no spaces inside a hashtag.',
      'The main caption is used on every chosen platform unless you give a platform its own text in platform_texts. Give platform_texts for a platform only when the main caption plus its hashtags would break that platform\'s hard limit, or the platform clearly needs a different style. Respect every hard limit exactly.',
    ].join('\n');
    const lines = [
      `Business: ${clip(ws.name, 120)}`,
      ws.brand_voice ? `Business notes and brand voice (from the owner):\n${clip(ws.brand_voice, 1500)}` : '',
      platforms.length ? `Chosen platforms:\n${platforms.map((p: string) => `- ${p} (${PLATFORMS[p].name}): ${PLATFORMS[p].note}; limit ${PLATFORMS[p].limit} characters`).join('\n')}` : 'No platforms chosen yet: write for Facebook and Instagram.',
      platforms.some((p: string) => PLATFORMS[p].title) ? `REQUIRED: every option must have a non-empty "title" (max 100 characters, catchy, searchable, no hashtags) for ${platforms.filter((p: string) => PLATFORMS[p].title).map((p: string) => PLATFORMS[p].name).join(' and ')}.` : 'Leave "title" empty.',
      `Language: ${LANGS[body.language] || LANGS.en}`,
      `Tone: ${TONES[body.tone] || TONES.friendly}`,
      body.emojis === false ? 'Do not use emojis.' : 'Use a few fitting emojis.',
      body.hashtags === false ? 'Return an empty hashtags list and no hashtags in any text.' : '',
      mode === 'write'
        ? `Write ${count} different options (vary the angle and the opening line). Length: ${LENGTHS[body.length] || LENGTHS.medium}.\n\nWhat the post is about:\n${brief}`
        : `Rewrite this post. ${ACTIONS[body.action] || clip(body.action, 300) || 'Improve it.'} Give ${count} options. Put any hashtags already in the text into the hashtags list instead.\n\nThe post:\n${text}`,
    ].filter(Boolean).join('\n\n');

    let out: { options?: unknown[] };
    let usedModel = '', tokensIn = 0, tokensOut = 0;
    if (provider === 'gemini') {
      const g = await askGemini(geminiKey, system, lines);
      if ('error' in g) return json({ error: g.error }, g.status);
      out = g.out; usedModel = g.model; tokensIn = g.tokensIn; tokensOut = g.tokensOut;
    } else {
    const client = new Anthropic({ apiKey: claudeKey });
    const model = Deno.env.get('SOCIALSPLUS_AI_MODEL') || 'claude-opus-5-5';
    const base = {
      model, max_tokens: 8000, system,
      messages: [{ role: 'user' as const, content: lines }],
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    };
    let msg;
    try {
      // On a safety decline, the API retries on a fallback model in the same call.
      msg = await client.beta.messages.create({ ...base, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } as never);
    } catch (e) {
      if (!(e instanceof Anthropic.BadRequestError)) throw e;
      msg = await client.messages.create(base as never);   // fallbacks not accepted with this setup: plain call
    }
    if (msg.stop_reason === 'refusal') return json({ error: 'The AI would not write this one. Try different wording.' }, 422);
    if (msg.stop_reason === 'max_tokens') return json({ error: 'The answer was too long. Try a shorter brief.' }, 502);
    const textBlock = msg.content.find((b: { type: string }) => b.type === 'text') as { text: string } | undefined;
    out = JSON.parse(textBlock?.text || '{}');
    usedModel = msg.model; tokensIn = msg.usage?.input_tokens ?? 0; tokensOut = msg.usage?.output_tokens ?? 0;
    }
    // Drop hashtags naming a town that the brief / business notes never mention (the AI sometimes guesses one).
    const known = `${brief} ${text} ${ws.brand_voice} ${ws.name}`.toLowerCase();
    const wrongPlace = (h: string) => TOWNS.some((t) => h.toLowerCase().includes(t) && !known.includes(t));
    const options = ((out.options || []) as never[]).slice(0, 4).map((o: { caption: string; hashtags: string[]; title: string; platform_texts: { platform: string; text: string }[] }) => ({
      caption: String(o.caption || '').trim(),
      hashtags: (o.hashtags || []).map((h) => `#${String(h).replace(/^#+/, '').replace(/\s+/g, '')}`).filter((h) => h.length > 1 && !wrongPlace(h)).slice(0, 30),
      title: (String(o.title || '').trim() || (platforms.some((p: string) => PLATFORMS[p].title) ? String(o.caption || '').split(/(?<=[.!?])\s|\n/)[0].replace(/#\S+/g, '').trim() : '')).slice(0, 100),
      platform_texts: (o.platform_texts || []).filter((x) => platforms.includes(x.platform) && x.text),
    })).filter((o: { caption: string }) => o.caption);
    if (!options.length) return json({ error: 'The AI gave no usable text. Please try again.' }, 502);

    await admin.from('ai_usage').insert({ workspace_id: wsId, user_id: u.user.id, kind: mode, model: usedModel, input_tokens: tokensIn, output_tokens: tokensOut });
    return json({ options, used: (used ?? 0) + 1, limit: ws.ai_monthly_limit });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json({ error: 'The AI is busy. Try again in a minute.' }, 429);
    if (e instanceof Anthropic.AuthenticationError) return json({ error: 'The AI key is not working. Tell the app owner.' }, 503);
    if (e instanceof Anthropic.APIError) return json({ error: 'The AI service had a problem. Please try again.' }, 502);
    return json({ error: (e as Error).message || 'Something went wrong' }, 500);
  }
});

// ---------------------------------------------------------------- Gemini (free tier from Google AI Studio)
// Google renames models often, so try a few: the first one that exists is used.
const GEMINI_MODELS = () => [...new Set([Deno.env.get('GEMINI_MODEL'), 'gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-flash-lite-latest', 'gemini-flash-latest', 'gemini-2.5-flash'].filter(Boolean) as string[])];
const JSON_RULES = `Reply with ONLY a JSON object, no markdown, in exactly this shape:
{"options":[{"caption":"main text WITHOUT hashtags","hashtags":["#Tag"],"title":"video/pin title or empty string","platform_texts":[{"platform":"x","text":"complete text for that platform"}]}]}
platform must be one of: ${Object.keys(PLATFORMS).join(', ')}. Use an empty array when no platform needs its own text.`;

function parseJson(t: string) {
  const s = t.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  try { return JSON.parse(s); } catch { /* try the outer braces */ }
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  return a >= 0 && b > a ? JSON.parse(s.slice(a, b + 1)) : null;
}

async function askGemini(key: string, system: string, prompt: string) {
  const headers = { 'x-goog-api-key': key, 'Content-Type': 'application/json' };
  let last = '';
  for (const model of GEMINI_MODELS()) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', headers,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: `${system}\n\n${JSON_RULES}` }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.9, maxOutputTokens: 8192 },
      }),
    });
    const body = await r.json().catch(() => ({}));
    if (r.status === 404 || (r.status === 400 && /not found|not supported|unknown name/i.test(body?.error?.message || ''))) { last = body?.error?.message || `${model} not found`; continue; }
    if (r.status === 400 && /api key/i.test(body?.error?.message || '')) return { error: 'The AI key is not working. Tell the app owner.', status: 503 };
    if (r.status === 401 || r.status === 403) return { error: 'The AI key is not working. Tell the app owner.', status: 503 };
    if (r.status === 429) return { error: 'The free AI is busy (too many requests). Try again in a minute.', status: 429 };
    if (!r.ok) { console.error('gemini', model, r.status, JSON.stringify(body).slice(0, 600)); return { error: 'The AI service had a problem. Please try again.', status: 502 }; }
    const cand = body.candidates?.[0];
    if (!cand || cand.finishReason === 'SAFETY' || body.promptFeedback?.blockReason) return { error: 'The AI would not write this one. Try different wording.', status: 422 };
    const text = (cand.content?.parts || []).filter((p: { text?: string; thought?: boolean }) => p.text && !p.thought).map((p: { text: string }) => p.text).join('');
    const out = parseJson(text);
    if (!out?.options) return { error: 'The AI gave no usable text. Please try again.', status: 502 };
    return { out, model, tokensIn: body.usageMetadata?.promptTokenCount ?? 0, tokensOut: body.usageMetadata?.candidatesTokenCount ?? 0 };
  }
  console.error('no Gemini model available', last);
  return { error: 'The AI model is not available right now. Tell the app owner.', status: 502 };
}
