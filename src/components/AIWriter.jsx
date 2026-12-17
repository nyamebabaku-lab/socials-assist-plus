import { useEffect, useState } from 'react';
import { Sparkles, RefreshCw, Check, Copy, AlertTriangle, Wand2 } from 'lucide-react';
import { aiWrite, aiUsed, useStore } from '../data/store';
import { Modal, Button, Field, Select, Textarea, Segmented, Toggle, PlatformIcon } from './ui';
import { toast } from './toast';
import { TONES, LANGUAGES, LENGTHS, ACTIONS, fullText, tooLong } from '../lib/ai';
import { PLATFORMS, charCount } from '../lib/platforms';
import { DEMO } from '../config';

const PREFS_KEY = 'sap-ai-prefs';
const loadPrefs = () => { try { return JSON.parse(localStorage.getItem(PREFS_KEY)) || {}; } catch { return {}; } };

/** "Write with AI" panel. onUse(option) puts the chosen text into the post. */
export default function AIWriter({ open, onClose, platforms, currentText, onUse }) {
  const { workspace } = useStore();
  const [mode, setMode] = useState(currentText?.trim() ? 'improve' : 'write');
  const [brief, setBrief] = useState('');
  const [p, setP] = useState(() => ({ tone: 'friendly', language: 'en', length: 'medium', emojis: true, hashtags: true, ...loadPrefs() }));
  const [busy, setBusy] = useState('');
  const [options, setOptions] = useState([]);
  const [usage, setUsage] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!open) return;
    setMode(currentText?.trim() ? 'improve' : 'write');
    setOptions([]); setErr('');
    aiUsed().then((n) => n != null && setUsage((u) => ({ used: n, limit: u?.limit ?? workspace?.ai_monthly_limit ?? 300 })));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const setPref = (patch) => { const n = { ...p, ...patch }; setP(n); localStorage.setItem(PREFS_KEY, JSON.stringify(n)); };

  async function run(action) {
    setBusy(action || 'write'); setErr('');
    try {
      const r = await aiWrite({ mode, brief, text: currentText, action, platforms, ...p, count: 3 });
      setOptions(r.options);
      setUsage({ used: r.used, limit: r.limit });
    } catch (e) { setErr(e.message); } finally { setBusy(''); }
  }
  const left = usage ? Math.max(usage.limit - usage.used, 0) : null;

  return (
    <Modal open={open} onClose={onClose} wide title={<span className="flex items-center gap-2"><Sparkles className="h-5 w-5 text-sun-500" /> Write with AI</span>}
      footer={<p className="mr-auto text-xs text-slate-500">{DEMO ? 'Demo: sample text from templates. The real app uses Claude AI. ' : 'Written by Claude AI. Check facts and prices before posting. '}{left != null && <b>{left} of {usage.limit} AI requests left this month.</b>}</p>}>
      <div className="space-y-4">
        <Segmented value={mode} onChange={(v) => { setMode(v); setOptions([]); setErr(''); }} options={[{ value: 'write', label: 'Write new' }, { value: 'improve', label: 'Improve my text' }]} />

        {mode === 'write' ? (
          <Field label="What is the post about?" hint="Say what's new, any price or offer, and what people should do. The AI won't make up details.">
            <Textarea autoFocus rows={3} value={brief} maxLength={2000} onChange={(e) => setBrief(e.target.value)} placeholder="e.g. Christmas cakes now taking orders, 3 sizes from GH₵150, order 3 days ahead on WhatsApp" />
          </Field>
        ) : (
          <div className="rounded-xl bg-slate-50 p-3 text-sm dark:bg-white/5">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Your text</p>
            <p className="line-clamp-4 whitespace-pre-wrap">{currentText?.trim() || <i className="text-slate-400">Write something in the post first.</i>}</p>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Tone"><Select value={p.tone} onChange={(e) => setPref({ tone: e.target.value })}>{TONES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
          <Field label="Language"><Select value={p.language} onChange={(e) => setPref({ language: e.target.value })}>{LANGUAGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
          {mode === 'write' && <Field label="Length"><Select value={p.length} onChange={(e) => setPref({ length: e.target.value })}>{LENGTHS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>}
        </div>
        <div className="flex flex-wrap gap-x-6">
          <Toggle checked={p.emojis} onChange={(v) => setPref({ emojis: v })} label="Emojis" />
          <Toggle checked={p.hashtags} onChange={(v) => setPref({ hashtags: v })} label="Hashtags" />
        </div>
        {platforms.length > 0 && <p className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">Fitted for {platforms.map((x) => <PlatformIcon key={x} platform={x} size={8} />)}</p>}

        {mode === 'write' ? (
          <Button variant="sun" size="lg" className="w-full" disabled={!brief.trim() || !!busy} loading={busy === 'write'} onClick={() => run()}>
            <Sparkles className="h-4 w-4" /> {options.length ? 'Write again' : 'Write 3 options'}
          </Button>
        ) : (
          <div className="flex flex-wrap gap-2">
            {ACTIONS.map(([v, l]) => (
              <Button key={v} size="sm" variant="outline" disabled={!currentText?.trim() || !!busy} loading={busy === v} onClick={() => run(v)}><Wand2 className="h-3.5 w-3.5" /> {l}</Button>
            ))}
          </div>
        )}

        {err && <p className="flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{err}</p>}
        {!workspace?.brand_voice && !err && <p className="text-xs text-slate-500">Tip: add your business details and style in <b>Settings → Brand voice</b> so every caption sounds like you.</p>}

        {options.length > 0 && (
          <div className="space-y-3">
            {options.map((o, i) => {
              const long = tooLong(o, platforms);
              return (
                <div key={i} className="rounded-2xl border border-slate-200 p-4 dark:border-white/10">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wide text-brand-700 dark:text-brand-300">Option {i + 1}</span>
                    <span className="text-xs text-slate-400">{charCount(fullText(o))} characters</span>
                  </div>
                  {o.title && platforms.some((x) => PLATFORMS[x].title) && <p className="mb-1 text-sm"><span className="text-slate-400">Title: </span><b>{o.title}</b></p>}
                  <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{o.caption}</p>
                  {o.hashtags.length > 0 && <p className="mt-2 text-sm text-sky-700 dark:text-sky-300">{o.hashtags.join(' ')}</p>}
                  {o.platform_texts.length > 0 && (
                    <div className="mt-3 space-y-1.5">
                      {o.platform_texts.map((t) => <p key={t.platform} className="flex gap-2 rounded-lg bg-slate-50 p-2 text-xs dark:bg-white/5"><PlatformIcon platform={t.platform} size={8} className="mt-0.5 shrink-0" /><span className="whitespace-pre-wrap">{t.text}</span></p>)}
                    </div>
                  )}
                  {long.length > 0 && <p className="mt-2 text-xs text-amber-700">Too long for {long.map((x) => PLATFORMS[x].name).join(', ')}.</p>}
                  <div className="mt-3 flex gap-2">
                    <Button size="sm" onClick={() => { onUse(o); onClose(); toast.success('Text added', o.platform_texts.length ? `With its own text for ${o.platform_texts.map((t) => PLATFORMS[t.platform].name).join(', ')}.` : undefined); }}><Check className="h-4 w-4" /> Use this</Button>
                    <Button size="sm" variant="ghost" onClick={() => { navigator.clipboard?.writeText(fullText(o)); toast.success('Copied'); }}><Copy className="h-4 w-4" /> Copy</Button>
                  </div>
                </div>
              );
            })}
            {mode === 'write' && <Button variant="ghost" size="sm" className="w-full" disabled={!!busy} onClick={() => run()}><RefreshCw className="h-4 w-4" /> Different options</Button>}
          </div>
        )}
      </div>
    </Modal>
  );
}
