import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Pencil, Trash2, FlaskConical, ShieldCheck, AlertTriangle, ArrowLeft, Zap, BookOpen, RefreshCw, Check } from 'lucide-react';
import { useStore, addAccount, updateAccount, deleteAccount, metaStart, metaList, metaFinish } from '../data/store';
import { Card, Button, Modal, Field, Input, AccountAvatar, PlatformIcon, Empty, cx } from '../components/ui';
import { toast } from '../components/toast';
import { PLATFORMS, PLATFORM_IDS } from '../lib/platforms';
import { canManage } from '../lib/posts';

function AccountForm({ platform, account, onDone, onBack }) {
  const [name, setName] = useState(account?.name || '');
  const [handle, setHandle] = useState(account?.handle || '');
  const [busy, setBusy] = useState(false);
  const P = PLATFORMS[platform];
  async function go(e) {
    e.preventDefault();
    if (!name.trim()) return toast.error('Enter the account name');
    setBusy(true);
    try {
      if (account) await updateAccount(account.id, { name: name.trim(), handle: handle.trim() });
      else await addAccount({ platform, name: name.trim(), handle: handle.trim(), mode: 'test' });
      toast.success(account ? 'Account updated' : `${P.name} account added`, account ? undefined : 'As a test account for now.');
      onDone();
    } catch (x) { toast.error('Could not save', x.message); } finally { setBusy(false); }
  }
  return (
    <form onSubmit={go} className="space-y-4">
      {!account && (
        <div className="rounded-2xl bg-amber-50 p-3.5 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-100">
          <p className="flex items-center gap-1.5 font-bold"><FlaskConical className="h-4 w-4" /> Test account for now</p>
          <p className="mt-1">Real posting to {P.name} comes in a later update (see <Link to="/guides" className="font-semibold underline">Setup guides</Link>). Until then add it as a <b>test account</b> and plan everything. Posts are marked as published, but nothing is sent.</p>
        </div>
      )}
      <Field label="Account or page name"><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={platform === 'facebook' ? 'e.g. Capital O2 Estates' : 'e.g. capitalo2'} /></Field>
      <Field label="Handle or link" hint="Optional — helps your team tell accounts apart."><Input value={handle} onChange={(e) => setHandle(e.target.value)} placeholder={platform === 'facebook' ? 'facebook.com/yourpage' : '@yourname'} /></Field>
      <div className="flex gap-2">
        {onBack && <Button variant="ghost" onClick={onBack}><ArrowLeft className="h-4 w-4" /> Back</Button>}
        <span className="flex-1" />
        <Button type="submit" loading={busy}>{account ? 'Save' : 'Add account'}</Button>
      </div>
    </form>
  );
}

export default function Accounts() {
  const { accounts, posts, me } = useStore();
  const manager = canManage(me);
  const [adding, setAdding] = useState(false);
  const [platform, setPlatform] = useState(null);
  const [editing, setEditing] = useState(null);
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();
  const [pick, setPick] = useState(null);       // { id, items, chosen }
  const [busy, setBusy] = useState('');
  const close = () => { setAdding(false); setPlatform(null); setEditing(null); };

  async function connectMeta() {
    setBusy('meta');
    try {
      const r = await metaStart();
      if (r.demo) return openPicker(r.id);
      window.location.href = r.url;   // Facebook login, then back here with ?connect=
    } catch (e) {
      toast.error('Could not start', e.message);
      if (e.setup) nav('/guides');
      setBusy('');
    }
  }
  async function openPicker(id) {
    setBusy('list'); setAdding(false);
    try {
      const r = await metaList(id);
      setPick({ id, items: r.items, chosen: r.items.map((x) => x.key) });
    } catch (e) { toast.error('Could not load your Pages', e.message); } finally { setBusy(''); }
  }
  async function finish() {
    setBusy('finish');
    try {
      const r = await metaFinish(pick.id, pick.chosen);
      toast.success(`${r.added} account${r.added === 1 ? '' : 's'} connected`, 'Posts to them now really go out.');
      setPick(null);
    } catch (e) { toast.error('Could not connect', e.message); } finally { setBusy(''); }
  }
  useEffect(() => {
    const id = params.get('connect'), err = params.get('connect_error');
    if (!id && !err) return;
    setParams({}, { replace: true });
    if (err) toast.error('Not connected', err); else openPicker(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const queued = (id) => posts.filter((p) => ['scheduled', 'pending'].includes(p.status) && p.account_ids.includes(id)).length;

  async function remove(a) {
    const n = queued(a.id);
    if (!confirm(`Remove ${a.name}?${n ? ` ${n} upcoming post(s) will no longer go to it.` : ''}`)) return;
    try { await deleteAccount(a.id); toast.success('Account removed'); } catch (e) { toast.error('Could not remove', e.message); }
  }

  const byPlatform = PLATFORM_IDS.map((p) => [p, accounts.filter((a) => a.platform === p)]).filter(([, l]) => l.length);

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Social accounts</h1>
          <p className="text-sm text-slate-500">Connect once — then choose them in any post.</p>
        </div>
        {manager && <Button onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Connect account</Button>}
      </div>

      {accounts.length ? (
        <div className="grid gap-3 md:grid-cols-2">
          {byPlatform.flatMap(([, list]) => list).map((a) => (
            <Card key={a.id} className="flex items-center gap-3 p-4">
              <AccountAvatar account={a} size={44} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">{a.name}</p>
                <p className="truncate text-xs text-slate-500">{PLATFORMS[a.platform].name}{a.handle ? ` · ${a.handle}` : ''}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {a.mode === 'test' ? <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"><FlaskConical className="h-3 w-3" /> Test account</span>
                    : a.status === 'ok' ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"><ShieldCheck className="h-3 w-3" /> Connected</span>
                      : <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"><AlertTriangle className="h-3 w-3" /> Needs reconnecting</span>}
                  {manager && a.mode === 'live' && a.status !== 'ok' && ['facebook', 'instagram'].includes(a.platform) && <button type="button" onClick={connectMeta} className="inline-flex items-center gap-1 rounded-full bg-brand-700 px-2 py-0.5 text-[11px] font-semibold text-white"><RefreshCw className="h-3 w-3" /> Reconnect</button>}
                  {queued(a.id) > 0 && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">{queued(a.id)} upcoming</span>}
                </div>
              </div>
              {manager && (
                <div className="flex shrink-0">
                  <button type="button" aria-label="Edit" onClick={() => setEditing(a)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/5"><Pencil className="h-4 w-4" /></button>
                  <button type="button" aria-label="Remove" onClick={() => remove(a)} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"><Trash2 className="h-4 w-4" /></button>
                </div>
              )}
            </Card>
          ))}
        </div>
      ) : (
        <Card><Empty icon={Plus} title="No accounts yet">{manager ? 'Connect your Facebook Page, Instagram, TikTok and the rest to start posting.' : 'Ask the owner or a manager to connect the accounts.'}</Empty></Card>
      )}

      <Card className="mt-6 p-5">
        <h2 className="font-bold">Platforms</h2>
        <p className="mb-4 text-sm text-slate-500">Facebook and Instagram post for real once connected. The others work as test accounts until their update arrives. <Link to="/guides" className="font-semibold text-brand-700 dark:text-brand-300">Setup guides →</Link></p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {PLATFORM_IDS.map((p) => (
            <div key={p} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 dark:border-white/10">
              <PlatformIcon platform={p} size={14} />
              <div className="min-w-0 flex-1"><p className="text-sm font-semibold">{PLATFORMS[p].name}</p><p className="truncate text-xs text-slate-500">{PLATFORMS[p].what}</p></div>
              {['facebook', 'instagram'].includes(p) ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">REAL POSTING</span>
                : <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">TEST MODE</span>}
            </div>
          ))}
        </div>
      </Card>

      <Modal open={adding} onClose={close} title={platform ? `Add ${PLATFORMS[platform].name} account` : 'Connect an account'}>
        {!platform ? (
          <div className="space-y-4">
          <button type="button" onClick={connectMeta} disabled={!!busy} className="flex w-full items-center gap-3 rounded-2xl border-2 border-brand-500 bg-brand-50 p-4 text-left transition hover:bg-brand-100 disabled:opacity-60 dark:bg-brand-500/10">
            <span className="flex -space-x-1.5"><PlatformIcon platform="facebook" size={16} className="ring-2 ring-white" /><PlatformIcon platform="instagram" size={16} className="ring-2 ring-white" /></span>
            <span className="flex-1"><span className="block font-bold">Facebook & Instagram</span><span className="block text-xs text-slate-600 dark:text-slate-300">Log in with Facebook once: pick your Pages and their Instagram accounts. Real posting.</span></span>
            <Zap className="h-5 w-5 text-brand-700" />
          </button>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Or add a test account</p>
          <div className="grid grid-cols-2 gap-2">
            {PLATFORM_IDS.map((p) => (
              <button type="button" key={p} onClick={() => setPlatform(p)} className={cx('flex items-center gap-2.5 rounded-xl border border-slate-200 p-3 text-left text-sm font-semibold transition hover:border-brand-300 hover:bg-brand-50 dark:border-white/10 dark:hover:bg-brand-500/10')}>
                <PlatformIcon platform={p} size={13} /> {PLATFORMS[p].name}
              </button>
            ))}
          </div>
          <Link to="/guides" className="flex items-center gap-1.5 text-sm font-semibold text-brand-700 dark:text-brand-300"><BookOpen className="h-4 w-4" /> Setup guides for each platform</Link>
          </div>
        ) : <AccountForm platform={platform} onDone={close} onBack={() => setPlatform(null)} />}
      </Modal>
      <Modal open={!!pick} onClose={() => setPick(null)} title="Choose accounts to connect"
        footer={pick && <><Button variant="ghost" onClick={() => setPick(null)}>Cancel</Button><Button loading={busy === 'finish'} disabled={!pick.chosen.length} onClick={finish}>Connect {pick.chosen.length}</Button></>}>
        {pick && (
          <div className="space-y-2">
            <p className="text-sm text-slate-500">These are the Pages and Instagram accounts you shared. Tick the ones this workspace should post to.</p>
            {pick.items.map((x) => {
              const on = pick.chosen.includes(x.key);
              return (
                <button type="button" key={x.key} aria-pressed={on} onClick={() => setPick({ ...pick, chosen: on ? pick.chosen.filter((k) => k !== x.key) : [...pick.chosen, x.key] })}
                  className={cx('flex w-full items-center gap-3 rounded-xl border p-3 text-left transition', on ? 'border-brand-500 bg-brand-50 dark:bg-brand-500/10' : 'border-slate-200 dark:border-white/10')}>
                  <AccountAvatar account={x} size={36} />
                  <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{x.name}</span><span className="block truncate text-xs text-slate-500">{x.platform === 'instagram' ? `Instagram ${x.handle} · linked to ${x.page_name}` : 'Facebook Page'}{x.already ? ' · already connected (will refresh)' : ''}</span></span>
                  <span className={cx('flex h-5 w-5 items-center justify-center rounded-md border-2', on ? 'border-brand-700 bg-brand-700 text-white' : 'border-slate-300')}>{on && <Check className="h-3.5 w-3.5" strokeWidth={3} />}</span>
                </button>
              );
            })}
            {!pick.items.some((x) => x.platform === 'instagram') && <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-100">No Instagram account came through. Make sure it's a Professional account linked to your Page, then connect again and tick it when Facebook asks.</p>}
          </div>
        )}
      </Modal>
      <Modal open={!!editing} onClose={close} title="Edit account">
        {editing && <AccountForm platform={editing.platform} account={editing} onDone={close} />}
      </Modal>
    </div>
  );
}
