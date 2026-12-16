import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Building2, KeyRound, LogOut } from 'lucide-react';
import Logo from '../components/Logo';
import { Button, Card, Field, Input, Select, Segmented } from '../components/ui';
import { createWorkspace, joinWorkspace, signOut, useStore } from '../data/store';
import { TIMEZONES } from '../lib/time';
import { toast } from '../components/toast';

/** First run (and "add workspace"): make a workspace for a brand/client, or join one with a code. */
export default function Start({ first }) {
  const nav = useNavigate();
  const email = useStore((s) => s.session?.email || '');
  const [mode, setMode] = useState('new');
  const [name, setName] = useState('');
  const [myName, setMyName] = useState('');
  const [tz, setTz] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone && TIMEZONES.includes(Intl.DateTimeFormat().resolvedOptions().timeZone) ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'Africa/Accra');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function go(e) {
    e.preventDefault();
    setErr('');
    if (!myName.trim()) return setErr('Enter your name.');
    if (mode === 'new' && !name.trim()) return setErr('Enter the business or brand name.');
    if (mode === 'join' && code.trim().length < 6) return setErr('Enter the 6-letter invite code.');
    setBusy(true);
    try {
      if (mode === 'new') { await createWorkspace(name, myName, tz); toast.success('Workspace ready', 'Next: connect your social accounts.'); nav('/accounts'); }
      else { await joinWorkspace(code, myName); toast.success('You joined the team'); nav('/'); }
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-brand-50 to-[#f7f6fb] p-5 dark:from-ink-900 dark:to-ink-950">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-between"><Logo />{!first && <Link to="/" className="text-sm font-semibold text-brand-600">Cancel</Link>}</div>
        <h1 className="text-2xl font-extrabold tracking-tight">{first ? 'Let\'s set you up' : 'Add a workspace'}</h1>
        <p className="mt-1 text-sm text-slate-500">A workspace holds one brand's accounts, posts and team. Managing several clients? Make one for each.</p>
        <Segmented className="mt-5" value={mode} onChange={(v) => { setMode(v); setErr(''); }} options={[{ value: 'new', label: 'Start a workspace' }, { value: 'join', label: 'Join with a code' }]} />
        <Card className="mt-4 p-5">
          <form onSubmit={go} className="space-y-4">
            <Field label="Your name"><Input value={myName} onChange={(e) => setMyName(e.target.value)} placeholder="e.g. Ama Owusu" autoComplete="name" /></Field>
            {mode === 'new' ? (
              <>
                <Field label="Business or brand name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Capital O2" /></Field>
                <Field label="Time zone" hint="Posts go out at this place's time."><Select value={tz} onChange={(e) => setTz(e.target.value)}>{TIMEZONES.map((z) => <option key={z}>{z}</option>)}</Select></Field>
              </>
            ) : (
              <Field label="Invite code" hint="Ask the owner or a manager — it's on their Team page."><Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={6} placeholder="ABC123" className="font-mono tracking-[.3em]" /></Field>
            )}
            {err && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{err}</p>}
            <Button type="submit" size="lg" className="w-full" loading={busy}>{mode === 'new' ? <><Building2 className="h-4 w-4" /> Create workspace</> : <><KeyRound className="h-4 w-4" /> Join team</>}</Button>
          </form>
        </Card>
        {first && <p className="mt-5 text-center text-xs text-slate-500">Signed in as {email} · <button type="button" className="font-semibold text-brand-600" onClick={signOut}><LogOut className="inline h-3 w-3" /> Sign out</button></p>}
      </div>
    </div>
  );
}
