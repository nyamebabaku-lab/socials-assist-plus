import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Copy, RefreshCw, Trash2, Share2 } from 'lucide-react';
import { useStore, updateMember, removeMember, newInvite } from '../data/store';
import { Card, Button, Avatar, Select, Toggle, cx } from '../components/ui';
import { toast } from '../components/toast';
import { ROLES, canManage } from '../lib/posts';
import { APP_NAME } from '../config';

export default function Team() {
  const { members, me, inviteCode, workspace, posts } = useStore();
  const [busy, setBusy] = useState('');
  if (!canManage(me)) return <Navigate to="/" replace />;
  const owner = me.role === 'owner';
  const link = location.href.split('#')[0];
  const msg = `Join ${workspace.name} on ${APP_NAME}: open ${link} , create an account, choose "Join with a code" and enter ${inviteCode}`;

  const change = async (m, patch, ok) => {
    setBusy(m.user_id);
    try { await updateMember(m.user_id, patch); if (ok) toast.success(ok); } catch (e) { toast.error('Could not change that', e.message); } finally { setBusy(''); }
  };
  const remove = async (m) => {
    if (!confirm(`Remove ${m.name} from ${workspace.name}? Their posts stay.`)) return;
    try { await removeMember(m.user_id); toast.success(`${m.name} removed`); } catch (e) { toast.error('Could not remove', e.message); }
  };
  const canTouch = (m) => m.user_id !== me.user_id && (owner || m.role !== 'owner');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">Team</h1>
        <p className="text-sm text-slate-500">Add staff to help with posts, and choose whose posts need approval first.</p>
      </div>

      <Card className="overflow-hidden">
        <div className="relative overflow-hidden bg-gradient-to-br from-brand-900 to-brand-700 p-5 text-white">
          <div className="pointer-events-none absolute -right-10 -top-14 h-44 w-44 rounded-full bg-brand-300/25 blur-2xl" />
          <p className="text-sm font-semibold text-white/80">Invite code</p>
          <p className="relative mt-1 font-mono text-4xl font-extrabold tracking-[.3em] text-sun-300">{inviteCode || '······'}</p>
          <p className="mt-2 text-sm text-white/80">New people create an account, choose <b>Join with a code</b> and enter this. They join as staff whose posts need approval — you can change that below.</p>
        </div>
        <div className="flex flex-wrap gap-2 p-4">
          <Button variant="soft" size="sm" onClick={() => { navigator.clipboard?.writeText(inviteCode); toast.success('Code copied'); }}><Copy className="h-4 w-4" /> Copy code</Button>
          <Button variant="soft" size="sm" onClick={async () => { if (navigator.share) { try { await navigator.share({ text: msg }); } catch { /* closed */ } } else { navigator.clipboard?.writeText(msg); toast.success('Invite message copied'); } }}><Share2 className="h-4 w-4" /> Share invite</Button>
          <span className="flex-1" />
          <Button variant="ghost" size="sm" loading={busy === 'code'} onClick={async () => { if (!confirm('Make a new code? The old one stops working.')) return; setBusy('code'); try { await newInvite(); toast.success('New code made'); } catch (e) { toast.error('Could not change it', e.message); } finally { setBusy(''); } }}><RefreshCw className="h-4 w-4" /> New code</Button>
        </div>
      </Card>

      <div className="grid gap-3 lg:grid-cols-2">
        {members.map((m) => {
          const n = posts.filter((p) => p.created_by === m.user_id).length;
          return (
            <Card key={m.user_id} className={cx('p-4', busy === m.user_id && 'opacity-60')}>
              <div className="flex items-start gap-3">
                <Avatar name={m.name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold">{m.name}{m.user_id === me.user_id && <span className="ml-1.5 text-xs font-medium text-slate-400">(you)</span>}</p>
                  <p className="truncate text-xs text-slate-500">{m.email || '—'} · {n} post{n === 1 ? '' : 's'}</p>
                </div>
                {canTouch(m) && <button type="button" aria-label={`Remove ${m.name}`} onClick={() => remove(m)} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"><Trash2 className="h-4 w-4" /></button>}
              </div>
              <div className="mt-3 grid gap-2">
                <Select value={m.role} disabled={!canTouch(m)} onChange={(e) => change(m, { role: e.target.value, needs_approval: e.target.value === 'staff' ? m.needs_approval : false }, 'Role changed')} aria-label="Role">
                  {Object.entries(ROLES).filter(([k]) => owner || k !== 'owner').map(([k, r]) => <option key={k} value={k}>{r.label} — {r.sub}</option>)}
                </Select>
                {m.role === 'staff' && (
                  <div className="rounded-xl bg-slate-50 px-3 dark:bg-white/5">
                    <Toggle checked={m.needs_approval} disabled={!canTouch(m)} onChange={(v) => change(m, { needs_approval: v }, v ? 'Their posts now need approval' : 'They can now schedule directly')} label="Posts need approval" sub={m.needs_approval ? 'A manager checks each post before it goes out.' : 'Their posts go out without a check.'} />
                  </div>
                )}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
