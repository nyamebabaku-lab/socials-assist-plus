import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileSpreadsheet, Upload, Download, CheckCircle2, AlertCircle, AlertTriangle, Film, Image as ImageIcon, Undo2, CalendarDays, ArrowLeft, RotateCcw } from 'lucide-react';
import { useStore, importPosts, undoImport } from '../data/store';
import { Button, Card, Field, Select, Input, Toggle, AccountAvatar, PlatformIcon, Segmented, cx } from '../components/ui';
import { toast } from '../components/toast';
import { parseCSV, guessColumns, buildRows, FIELDS, whenLabel } from '../lib/importer';
import { canManage, saveMode, SENT } from '../lib/posts';
import { uid, plural } from '../lib/format';
import { fmtDay, zoned } from '../lib/time';

const TEMPLATE = 'Date,Time,Text,Media URL,Platforms,Title,Label\n2027-01-05,19:00,"Fresh bread every morning 🍞 #Kumasi",https://example.com/bread.jpg,"Facebook, Instagram",,Promo\n2027-01-06,07:30,"How we bake — watch the video",https://example.com/bake.mp4,"Facebook, Instagram, TikTok, YouTube","How we bake 60 loaves",Video\n';

/** Reads a CSV/TSV/Excel file into rows of text. */
async function readFile(file) {
  if (/\.(xlsx|xlsm|xls|ods)$/i.test(file.name)) {
    const XLSX = await import('xlsx');
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true, UTC: true });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '', UTC: true });
    return rows
      .map((r) => r.map((c) => (c instanceof Date ? c.toISOString().slice(0, 16).replace('T', ' ') : String(c ?? ''))))
      .filter((r) => r.some((c) => c.trim()));
  }
  return parseCSV(await file.text());
}

export default function Import() {
  const { accounts, media, posts, me, workspace, members } = useStore();
  const tz = workspace?.timezone || 'Africa/Accra';
  const fileRef = useRef(null);
  const [file, setFile] = useState(null);         // { name, rows }
  const [map, setMap] = useState(null);
  const [dayFirst, setDayFirst] = useState(true);
  const [chosen, setChosen] = useState(accounts.map((a) => a.id));
  const [defaultTime, setDefaultTime] = useState('09:00');
  const [asDraft, setAsDraft] = useState(false);
  const [show, setShow] = useState('all');
  const [busy, setBusy] = useState(null);         // { done, total }
  const [result, setResult] = useState(null);     // { n, batch }

  async function pick(e) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const rows = await readFile(f);
      if (rows.length < 2) throw new Error('The file has no rows under the header.');
      if (rows.length > 2001) throw new Error('Up to 2,000 posts at a time, please split the file.');
      setFile({ name: f.name, rows });
      setMap(guessColumns(rows[0]));
      setResult(null);
    } catch (x) { toast.error('Could not read that file', x.message); }
  }

  const built = useMemo(() => (file && map ? buildRows(file.rows.slice(1), { map, tz, dayFirst, accounts, media, defaultAccounts: chosen, defaultTime, asDraft }) : []), [file, map, tz, dayFirst, accounts, media, chosen, defaultTime, asDraft]);
  const ok = built.filter((r) => !r.issues.some((i) => i.level === 'error'));
  const bad = built.length - ok.length;
  const warned = ok.filter((r) => r.issues.length).length;
  const shown = built.filter((r) => show === 'all' || (show === 'bad' ? r.issues.some((i) => i.level === 'error') : r.issues.length));
  const mode = saveMode(me);

  const imports = useMemo(() => {
    const g = {};
    for (const p of posts) if (p.import_batch) (g[p.import_batch] ||= []).push(p);
    return Object.entries(g).map(([batch, list]) => {
      const dates = list.map((p) => p.scheduled_at).filter(Boolean).sort();
      return { batch, n: list.length, sent: list.filter((p) => SENT.includes(p.status)).length, at: list.reduce((a, p) => (p.created_at < a ? p.created_at : a), list[0].created_at), by: list[0].created_by, from: dates[0], to: dates[dates.length - 1] };
    }).sort((a, b) => b.at.localeCompare(a.at));
  }, [posts]);

  async function go() {
    if (!ok.length) return;
    const batch = uid();
    setBusy({ done: 0, total: ok.length });
    try {
      const n = await importPosts(ok, { batch, status: asDraft ? 'draft' : 'scheduled', onProgress: (done, total) => setBusy({ done, total }) });
      setResult({ n, batch });
      setFile(null);
      toast.success(`${plural(n, 'post')} imported`, asDraft ? 'Saved as drafts.' : mode === 'submit' ? 'Sent for approval.' : 'They will go out at their times.');
    } catch (x) { toast.error('Import stopped', x.message); } finally { setBusy(null); }
  }
  async function undo(b) {
    if (!confirm(`Delete the ${b.n - b.sent} posts from this import that haven't gone out yet?`)) return;
    try { const n = await undoImport(b.batch); toast.success(`${plural(n, 'post')} removed`); if (result?.batch === b.batch) setResult(null); } catch (x) { toast.error('Could not undo', x.message); }
  }
  const template = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿', TEMPLATE], { type: 'text/csv' }));
    a.download = 'socials-assist-plus-template.csv';
    a.click();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link to="/posts" className="mb-1 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 dark:text-brand-300"><ArrowLeft className="h-4 w-4" /> Posts</Link>
          <h1 className="text-2xl font-extrabold tracking-tight">Bulk import</h1>
          <p className="text-sm text-slate-500">Schedule hundreds of posts at once from a spreadsheet (CSV or Excel). Publer files work as they are.</p>
        </div>
        <Button variant="outline" onClick={template}><Download className="h-4 w-4" /> Template</Button>
      </div>

      {result && (
        <Card className="flex flex-wrap items-center gap-4 border-emerald-200 p-5 dark:border-emerald-500/30">
          <CheckCircle2 className="h-8 w-8 text-emerald-600" />
          <div className="flex-1"><p className="font-bold">{plural(result.n, 'post')} imported</p><p className="text-sm text-slate-500">{asDraft ? 'They are in Drafts.' : mode === 'submit' ? 'A manager will check them before they go out.' : 'They will go out by themselves at their times.'}</p></div>
          <Link to="/calendar"><Button variant="soft"><CalendarDays className="h-4 w-4" /> See calendar</Button></Link>
        </Card>
      )}

      {!file ? (
        <Card className="p-2">
          <button type="button" onClick={() => fileRef.current?.click()} className="flex w-full flex-col items-center gap-3 rounded-xl border-2 border-dashed border-slate-200 px-6 py-12 text-center transition hover:border-brand-400 hover:bg-brand-50/50 dark:border-white/10 dark:hover:bg-brand-500/5">
            <span className="rounded-2xl bg-brand-50 p-4 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300"><FileSpreadsheet className="h-8 w-8" /></span>
            <span className="text-lg font-bold">Choose a spreadsheet</span>
            <span className="max-w-md text-sm text-slate-500">One row per post. Columns for the date (and time), the text, and optionally picture/video links, platforms, a title and a label. CSV, Excel (.xlsx) or Publer export.</span>
            <span className="inline-flex items-center gap-2 rounded-xl bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white"><Upload className="h-4 w-4" /> Choose file</span>
          </button>
          <input ref={fileRef} type="file" accept=".csv,.tsv,.txt,.xlsx,.xls,.xlsm,.ods,text/csv" hidden onChange={pick} />
        </Card>
      ) : (
        <>
          <Card className="p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-bold"><FileSpreadsheet className="h-5 w-5 text-brand-600" /> {file.name} <span className="font-normal text-slate-400">· {plural(file.rows.length - 1, 'row')}</span></h2>
              <Button variant="ghost" size="sm" onClick={() => setFile(null)}><RotateCcw className="h-4 w-4" /> Another file</Button>
            </div>
            <p className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-200">Which column holds what?</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {Object.entries(FIELDS).map(([f, label]) => (
                <Field key={f} label={label}>
                  <Select value={map[f]} onChange={(e) => setMap({ ...map, [f]: Number(e.target.value) })} className={cx(map[f] < 0 && 'text-slate-400')}>
                    <option value={-1}>— none —</option>
                    {file.rows[0].map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
                  </Select>
                </Field>
              ))}
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <Field label="Dates like 03/04/2027 mean"><Select value={dayFirst ? 'd' : 'm'} onChange={(e) => setDayFirst(e.target.value === 'd')}><option value="d">3 April (day first)</option><option value="m">March 4 (month first)</option></Select></Field>
              <Field label="Time when a row has none"><Input type="time" value={defaultTime} onChange={(e) => e.target.value && setDefaultTime(e.target.value)} /></Field>
              <div className="rounded-xl bg-slate-50 px-3 dark:bg-white/5"><Toggle checked={asDraft} onChange={setAsDraft} label="Import as drafts" sub="Nothing is scheduled until you open each one." /></div>
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold">Post to these accounts</h2>
                <p className="text-xs text-slate-500">{map.platforms >= 0 ? 'Rows that name platforms go to those of these accounts.' : 'Every row goes to these. '}Accounts that can't take a row (e.g. YouTube for a picture) are left out for that row.</p>
              </div>
              <button type="button" className="text-sm font-semibold text-brand-700" onClick={() => setChosen(chosen.length === accounts.length ? [] : accounts.map((a) => a.id))}>{chosen.length === accounts.length ? 'Clear' : 'Select all'}</button>
            </div>
            <div className="flex flex-wrap gap-2">
              {accounts.map((a) => {
                const on = chosen.includes(a.id);
                return (
                  <button type="button" key={a.id} aria-pressed={on} onClick={() => setChosen(on ? chosen.filter((x) => x !== a.id) : [...chosen, a.id])} className={cx('flex items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-sm font-semibold transition', on ? 'border-brand-400 bg-brand-50 text-brand-800 dark:border-brand-500/50 dark:bg-brand-500/15 dark:text-brand-100' : 'border-slate-200 text-slate-500 opacity-70 dark:border-white/10')}>
                    <AccountAvatar account={a} size={26} /><span className="max-w-[140px] truncate">{a.name}</span>
                  </button>
                );
              })}
              {!accounts.length && <p className="text-sm text-slate-500">No accounts yet. {canManage(me) ? <Link className="font-semibold text-brand-700" to="/accounts">Connect accounts</Link> : 'Ask a manager to connect them.'}</p>}
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4 dark:border-white/5">
              <div className="flex-1 text-sm">
                <p className="font-bold"><span className="text-emerald-700 dark:text-emerald-400">{ok.length} ready</span>{bad > 0 && <span className="text-rose-600"> · {bad} with problems (skipped)</span>}</p>
                {warned > 0 && <p className="text-xs text-slate-500">{warned} ready rows have notes worth a look.</p>}
              </div>
              <Segmented value={show} onChange={setShow} options={[{ value: 'all', label: 'All', count: built.length }, { value: 'notes', label: 'With notes', count: built.filter((r) => r.issues.length).length }, { value: 'bad', label: 'Problems', count: bad }]} />
            </div>
            <div className="max-h-[60vh] overflow-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="sticky top-0 z-10 bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-ink-800">
                  <tr><th className="px-3 py-2">#</th><th className="px-3 py-2">When</th><th className="px-3 py-2">Text</th><th className="px-3 py-2">Where</th><th className="px-3 py-2">Files</th><th className="px-3 py-2">Notes</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                  {shown.slice(0, 500).map((r) => {
                    const err = r.issues.some((i) => i.level === 'error');
                    const ps = [...new Set(r.account_ids.map((id) => accounts.find((a) => a.id === id)?.platform).filter(Boolean))];
                    return (
                      <tr key={r.n} className={cx(err && 'bg-rose-50/60 dark:bg-rose-500/5')}>
                        <td className="px-3 py-2 align-top text-xs text-slate-400">{r.n + 1}</td>
                        <td className="whitespace-nowrap px-3 py-2 align-top text-xs font-semibold">{r.scheduled_at ? <>{fmtDay(zoned(r.scheduled_at, tz).ymd, tz)}<br /><span className="font-normal text-slate-500">{whenLabel(r.scheduled_at, tz).slice(11)}</span></> : '—'}</td>
                        <td className="max-w-xs px-3 py-2 align-top"><p className="line-clamp-2">{r.caption || <i className="text-slate-400">no text</i>}</p>{r.label && <span className="mt-1 inline-block rounded bg-slate-100 px-1.5 text-[10px] font-semibold text-slate-500 dark:bg-white/10">{r.label}</span>}</td>
                        <td className="px-3 py-2 align-top"><span className="flex -space-x-1">{ps.map((p) => <PlatformIcon key={p} platform={p} size={9} className="ring-2 ring-white dark:ring-ink-900" />)}</span></td>
                        <td className="whitespace-nowrap px-3 py-2 align-top text-xs text-slate-500">{r.mediaRefs.map((m, k) => <span key={k} className="mr-1 inline-flex items-center gap-0.5" title={m.ref}>{m.kind === 'video' ? <Film className="h-3.5 w-3.5" /> : <ImageIcon className="h-3.5 w-3.5" />}</span>)}{!r.mediaRefs.length && '—'}</td>
                        <td className="px-3 py-2 align-top text-xs">
                          {r.issues.length ? r.issues.map((i, k) => <p key={k} className={cx('flex gap-1', i.level === 'error' ? 'text-rose-600' : 'text-amber-700 dark:text-amber-400')}>{i.level === 'error' ? <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" /> : <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />}{i.msg}</p>) : <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="h-3.5 w-3.5" /> Ready</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {shown.length > 500 && <p className="p-3 text-center text-xs text-slate-500">Showing the first 500 rows.</p>}
            </div>
            <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 p-4 dark:border-white/5">
              <p className="flex-1 text-xs text-slate-500">Web links are added to your media library. Times are {tz.replace('_', ' ')} time.</p>
              <Button size="lg" variant="sun" disabled={!ok.length || !!busy} loading={!!busy} onClick={go}>
                {busy ? `Importing ${busy.done}/${busy.total}…` : asDraft ? `Import ${plural(ok.length, 'draft')}` : mode === 'submit' ? `Send ${plural(ok.length, 'post')} for approval` : `Schedule ${plural(ok.length, 'post')}`}
              </Button>
            </div>
          </Card>
        </>
      )}

      {imports.length > 0 && (
        <Card className="p-4 sm:p-5">
          <h2 className="mb-3 font-bold">Past imports</h2>
          <div className="divide-y divide-slate-100 dark:divide-white/5">
            {imports.map((b) => (
              <div key={b.batch} className="flex flex-wrap items-center gap-3 py-2.5">
                <FileSpreadsheet className="h-5 w-5 text-slate-400" />
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-semibold">{plural(b.n, 'post')}{b.from ? ` · ${fmtDay(zoned(b.from, tz).ymd, tz)} – ${fmtDay(zoned(b.to, tz).ymd, tz)}` : ''}</p>
                  <p className="text-xs text-slate-500">By {members.find((m) => m.user_id === b.by)?.name || '—'}{b.sent ? ` · ${b.sent} already went out` : ''}</p>
                </div>
                {(canManage(me) || b.by === me.user_id) && b.n > b.sent && <Button size="sm" variant="ghost" className="text-rose-600" onClick={() => undo(b)}><Undo2 className="h-4 w-4" /> Undo</Button>}
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
