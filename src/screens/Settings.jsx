import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut, Moon, Sun, Monitor, Trash2, DoorOpen, Plus, RotateCcw, KeyRound, Sparkles } from 'lucide-react';
import { useStore, aiUsed, updateWorkspace, deleteWorkspace, removeMember, signOut, setPrefs, viewAs, boot } from '../data/store';
import { Card, Button, Field, Input, Select, Segmented, Avatar, Toggle, Textarea, cx } from '../components/ui';
import { toast } from '../components/toast';
import { TIMEZONES } from '../lib/time';
import { canManage, ROLES } from '../lib/posts';
import { DEMO } from '../config';
import { api } from '../data/store';
import { DEMO_PEOPLE } from '../data/demo';

const COLORS = ['#0f766e', '#f59e0b', '#0284c7', '#16a34a', '#e11d48', '#7c3aed', '#db2777', '#0f172a'];

export default function Settings() {
  const { workspace, me, session, prefs } = useStore();
  const nav = useNavigate();
  const [name, setName] = useState(workspace.name);
  const [tz, setTz] = useState(workspace.timezone);
  const [busy, setBusy] = useState('');
  const [pw, setPw] = useState('');
  const manager = canManage(me);
  const tzs = TIMEZONES.includes(workspace.timezone) ? TIMEZONES : [workspace.timezone, ...TIMEZONES];
  const run = (k, fn) => async () => { setBusy(k); try { await fn(); } catch (e) { toast.error('That didn\'t work', e.message); } finally { setBusy(''); } };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-2xl font-extrabold tracking-tight">Settings</h1>

      {DEMO && (
        <Card className="border-brand-200 p-5 dark:border-brand-500/30">
          <h2 className="font-bold">Demo: view as</h2>
          <p className="mb-3 text-sm text-slate-500">Try the app as each person to see how approvals work.</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {DEMO_PEOPLE.map((p) => (
              <button type="button" key={p.user_id} onClick={run(p.user_id, async () => { await viewAs(p.user_id); toast.success(`Now viewing as ${p.name}`); nav('/'); })} className={cx('flex items-center gap-2.5 rounded-xl border p-2.5 text-left', session.userId === p.user_id ? 'border-brand-400 bg-brand-50 dark:bg-brand-500/15' : 'border-slate-200 dark:border-white/10')}>
                <Avatar name={p.name} className="!h-8 !w-8 text-xs" />
                <span><span className="block text-sm font-semibold">{p.name}</span><span className="block text-xs text-slate-500">{ROLES[p.role].label}{p.role === 'staff' ? ' (needs approval)' : ''}</span></span>
              </button>
            ))}
          </div>
          <Button variant="ghost" size="sm" className="mt-3" loading={busy === 'reset'} onClick={run('reset', async () => { if (!confirm('Put the demo back to how it started?')) return; await api.reset(); await boot(); toast.success('Demo reset'); nav('/'); })}><RotateCcw className="h-4 w-4" /> Reset demo</Button>
        </Card>
      )}

      <Card className="p-5">
        <h2 className="mb-4 font-bold">Workspace</h2>
        <div className="space-y-4">
          <Field label="Name"><Input value={name} disabled={!manager} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Time zone" hint="Post times are in this zone for everyone on the team."><Select value={tz} disabled={!manager} onChange={(e) => setTz(e.target.value)}>{tzs.map((z) => <option key={z}>{z}</option>)}</Select></Field>
          <Field label="Colour">
            <div className="flex flex-wrap gap-2">
              {COLORS.map((c) => <button type="button" key={c} disabled={!manager} aria-label={`Colour ${c}`} onClick={run('color', () => updateWorkspace({ color: c }))} className={cx('h-8 w-8 rounded-full ring-offset-2 transition dark:ring-offset-ink-900', workspace.color === c && 'ring-2 ring-slate-900 dark:ring-white')} style={{ background: c }} />)}
            </div>
          </Field>
          {manager && <Button loading={busy === 'ws'} disabled={!name.trim() || (name === workspace.name && tz === workspace.timezone)} onClick={run('ws', async () => { await updateWorkspace({ name: name.trim(), timezone: tz }); toast.success('Saved'); })}>Save</Button>}
        </div>
      </Card>

      <BrandVoice manager={manager} />

      <Card className="p-5">
        <h2 className="mb-1 font-bold">Alerts</h2>
        <p className="mb-2 text-sm text-slate-500">The bell shows when posts need approval, are approved or sent back, or don't go out.</p>
        <Toggle
          checked={!!prefs.deviceAlerts && typeof Notification !== 'undefined' && Notification.permission === 'granted'}
          onChange={async (v) => {
            if (!v) return setPrefs({ deviceAlerts: false });
            if (typeof Notification === 'undefined') return toast.error('This browser can\'t show alerts');
            const p = await Notification.requestPermission();
            if (p !== 'granted') return toast.error('Alerts are blocked', 'Allow notifications for this site in your browser settings.');
            setPrefs({ deviceAlerts: true });
            toast.success('Alerts on', 'You\'ll get a pop-up while the app is open.');
          }}
          label="Pop-up alerts on this device"
          sub="Shows a notice even when the app is in the background (while it's open). Full phone alerts come with the Android app."
        />
      </Card>

      <Card className="p-5">
        <h2 className="mb-3 font-bold">Appearance</h2>
        <Segmented value={prefs.dark == null ? 'auto' : prefs.dark ? 'dark' : 'light'} onChange={(v) => setPrefs({ dark: v === 'auto' ? null : v === 'dark' })} options={[{ value: 'auto', label: <span className="inline-flex items-center gap-1.5"><Monitor className="h-4 w-4" /> Auto</span> }, { value: 'light', label: <span className="inline-flex items-center gap-1.5"><Sun className="h-4 w-4" /> Light</span> }, { value: 'dark', label: <span className="inline-flex items-center gap-1.5"><Moon className="h-4 w-4" /> Dark</span> }]} />
      </Card>

      <Card className="p-5">
        <h2 className="mb-1 font-bold">Your account</h2>
        <p className="mb-4 text-sm text-slate-500">{session.email} · {ROLES[me.role].label} in {workspace.name}</p>
        {!DEMO && (
          <div className="mb-4 flex gap-2">
            <Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="New password" autoComplete="new-password" />
            <Button variant="outline" loading={busy === 'pw'} disabled={pw.length < 6} onClick={run('pw', async () => { await api.changePassword(pw); setPw(''); toast.success('Password changed'); })}><KeyRound className="h-4 w-4" /> Change</Button>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => nav('/start')}><Plus className="h-4 w-4" /> Add workspace</Button>
          {!DEMO && <Button variant="outline" onClick={signOut}><LogOut className="h-4 w-4" /> Sign out</Button>}
        </div>
      </Card>

      <Card className="border-rose-200 p-5 dark:border-rose-500/20">
        <h2 className="mb-3 font-bold text-rose-600">Leave or delete</h2>
        {me.role === 'owner' ? (
          <Button variant="danger" loading={busy === 'del'} onClick={run('del', async () => {
            const typed = prompt(`This deletes ${workspace.name} with all its posts, files and accounts for everyone. Type the workspace name to confirm.`);
            if (typed == null) return;
            if (typed.trim() !== workspace.name) return toast.error('Name didn\'t match — nothing deleted');
            await deleteWorkspace(); toast.success('Workspace deleted'); nav('/');
          })}><Trash2 className="h-4 w-4" /> Delete workspace</Button>
        ) : (
          <Button variant="danger" loading={busy === 'leave'} onClick={run('leave', async () => { if (!confirm(`Leave ${workspace.name}? You'll need a new invite code to come back.`)) return; await removeMember(me.user_id); toast.success('You left the workspace'); nav('/'); })}><DoorOpen className="h-4 w-4" /> Leave workspace</Button>
        )}
      </Card>
      <p className="pb-4 text-center text-xs text-slate-400">Socials Assist Plus · version 0.1 (stage 1)</p>
    </div>
  );
}

function BrandVoice({ manager }) {
  const { workspace } = useStore();
  const [voice, setVoice] = useState(workspace?.brand_voice || '');
  const [busy, setBusy] = useState(false);
  const [used, setUsed] = useState(null);
  useEffect(() => { setVoice(workspace?.brand_voice || ''); aiUsed().then(setUsed); }, [workspace?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const limit = workspace?.ai_monthly_limit ?? 300;
  return (
    <Card className="p-5">
      <h2 className="mb-1 flex items-center gap-2 font-bold"><Sparkles className="h-4 w-4 text-sun-500" /> AI writer: brand voice</h2>
      <p className="mb-3 text-sm text-slate-500">Tell the AI about the business and how you like to sound. It uses this for every caption, and won't make up details that aren't here or in your request.</p>
      <Textarea rows={4} maxLength={1500} disabled={!manager} value={voice} onChange={(e) => setVoice(e.target.value)} placeholder="e.g. Family bakery in Kumasi since 2009. Fresh bread, meat pies, cakes to order. Warm and homely, a little playful. We deliver in Kumasi. Order on WhatsApp 024 000 0000." />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {manager && <Button loading={busy} disabled={voice === (workspace?.brand_voice || '')} onClick={async () => { setBusy(true); try { await updateWorkspace({ brand_voice: voice.trim() }); toast.success('Brand voice saved'); } catch (e) { toast.error('Could not save', e.message); } finally { setBusy(false); } }}>Save</Button>}
        {used != null && (
          <div className="min-w-[180px] flex-1">
            <div className="mb-1 flex justify-between text-xs text-slate-500"><span>AI requests this month</span><b>{used} / {limit}</b></div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10"><div className="h-full rounded-full bg-sun-400" style={{ width: `${Math.min(100, (used / Math.max(limit, 1)) * 100)}%` }} /></div>
          </div>
        )}
      </div>
    </Card>
  );
}
