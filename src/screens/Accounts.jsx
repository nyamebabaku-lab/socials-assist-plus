import { useState } from 'react';
import { Plus, Pencil, Trash2, FlaskConical, ShieldCheck, AlertTriangle, ArrowLeft } from 'lucide-react';
import { useStore, addAccount, updateAccount, deleteAccount } from '../data/store';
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
          <p className="mt-1">Signing in to {P.name} directly switches on once {P.name} approves Socials Assist Plus. Until then you can add the account as a <b>test account</b> and plan everything. Posts are marked as published, but nothing is sent.</p>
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
  const close = () => { setAdding(false); setPlatform(null); setEditing(null); };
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
        <p className="mb-4 text-sm text-slate-500">Each platform must approve the app before real posting is switched on. Until then, accounts are added in test mode.</p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {PLATFORM_IDS.map((p) => (
            <div key={p} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 dark:border-white/10">
              <PlatformIcon platform={p} size={14} />
              <div className="min-w-0 flex-1"><p className="text-sm font-semibold">{PLATFORMS[p].name}</p><p className="truncate text-xs text-slate-500">{PLATFORMS[p].what}</p></div>
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">TEST MODE</span>
            </div>
          ))}
        </div>
      </Card>

      <Modal open={adding} onClose={close} title={platform ? `Add ${PLATFORMS[platform].name} account` : 'Connect an account'}>
        {!platform ? (
          <div className="grid grid-cols-2 gap-2">
            {PLATFORM_IDS.map((p) => (
              <button type="button" key={p} onClick={() => setPlatform(p)} className={cx('flex items-center gap-2.5 rounded-xl border border-slate-200 p-3 text-left text-sm font-semibold transition hover:border-brand-300 hover:bg-brand-50 dark:border-white/10 dark:hover:bg-brand-500/10')}>
                <PlatformIcon platform={p} size={13} /> {PLATFORMS[p].name}
              </button>
            ))}
          </div>
        ) : <AccountForm platform={platform} onDone={close} onBack={() => setPlatform(null)} />}
      </Modal>
      <Modal open={!!editing} onClose={close} title="Edit account">
        {editing && <AccountForm platform={editing.platform} account={editing} onDone={close} />}
      </Modal>
    </div>
  );
}
