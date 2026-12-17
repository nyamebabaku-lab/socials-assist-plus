import { useState } from 'react';
import { CalendarClock, Layers, Users, BarChart3 } from 'lucide-react';
import Logo from '../components/Logo';
import { Button, Card, Field, Input, PlatformIcon } from '../components/ui';
import { signIn } from '../data/store';
import { PLATFORM_IDS } from '../lib/platforms';

const POINTS = [
  [Layers, 'Write once, post everywhere', 'One post to Facebook, Instagram, TikTok, YouTube and more.'],
  [CalendarClock, 'Schedule ahead', 'Plan weeks of posts. They go out on time, even with your phone off.'],
  [Users, 'Work as a team', 'Staff write, managers approve.'],
  [BarChart3, 'See what works', 'Likes, views and the best times to post.'],
];

export default function Auth() {
  const [mode, setMode] = useState('in');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function go(e) {
    e.preventDefault();
    setErr('');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setErr('Enter a valid email address.');
    if (pw.length < 6) return setErr('Password must be at least 6 characters.');
    setBusy(true);
    try { await signIn(email, pw, mode === 'up'); } catch (x) { setErr(x.message); } finally { setBusy(false); }
  }
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-gradient-to-br from-ink-950 via-brand-900 to-brand-700 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-brand-400/20 blur-3xl" />
        <div className="absolute inset-0 opacity-[.06] [background-image:radial-gradient(#fff_1px,transparent_1px)] [background-size:20px_20px]" />
        <div className="relative"><Logo light /></div>
        <div className="relative space-y-6">
          <h1 className="max-w-md text-4xl font-extrabold leading-tight">Your social media, <span className="text-sun-300">planned and posted</span> for you.</h1>
          <div className="space-y-4">
            {POINTS.map(([Icon, t, s]) => (
              <div key={t} className="flex gap-3"><span className="rounded-xl bg-sun-400 p-2 text-ink-950"><Icon className="h-5 w-5" /></span><div><p className="font-bold">{t}</p><p className="text-sm text-white/70">{s}</p></div></div>
            ))}
          </div>
        </div>
        <div className="relative flex flex-wrap gap-2">{PLATFORM_IDS.map((p) => <PlatformIcon key={p} platform={p} size={14} className="ring-2 ring-white/20" />)}</div>
      </div>
      <div className="flex items-center justify-center p-5">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden"><Logo /></div>
          <h2 className="text-2xl font-extrabold tracking-tight">{mode === 'in' ? 'Welcome back' : 'Create your account'}</h2>
          <p className="mt-1 text-sm text-slate-500">{mode === 'in' ? 'Sign in to plan and publish your posts.' : 'Free to start. Connect your accounts once and plan ahead.'}</p>
          <Card className="mt-6 p-5">
            <form onSubmit={go} className="space-y-4">
              <Field label="Email"><Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@business.com" /></Field>
              <Field label="Password"><Input type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={pw} onChange={(e) => setPw(e.target.value)} placeholder="At least 6 characters" /></Field>
              {err && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{err}</p>}
              <Button type="submit" className="w-full" size="lg" loading={busy}>{mode === 'in' ? 'Sign in' : 'Create account'}</Button>
            </form>
          </Card>
          <p className="mt-5 text-center text-sm text-slate-500">
            {mode === 'in' ? 'New here? ' : 'Already have an account? '}
            <button type="button" className="font-semibold text-brand-700" onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setErr(''); }}>{mode === 'in' ? 'Create an account' : 'Sign in'}</button>
          </p>
        </div>
      </div>
    </div>
  );
}
