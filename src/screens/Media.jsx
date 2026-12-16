import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Image, Trash2, Send, Search } from 'lucide-react';
import { useStore, deleteMedia } from '../data/store';
import { Card, Button, Empty, Segmented, Modal, MediaThumb, Input, cx } from '../components/ui';
import { UploadButton } from '../components/MediaPicker';
import { toast } from '../components/toast';
import { canManage } from '../lib/posts';
import { fmtBytes } from '../lib/format';
import { DEMO } from '../config';

export default function Media() {
  const { media, posts, me, members } = useStore();
  const [kind, setKind] = useState('all');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);
  const nav = useNavigate();
  const uses = useMemo(() => {
    const m = {};
    for (const p of posts) for (const id of p.media_ids) m[id] = (m[id] || 0) + 1;
    return m;
  }, [posts]);
  const list = media.filter((m) => (kind === 'all' || m.kind === kind) && (!q || m.name.toLowerCase().includes(q.toLowerCase())));
  const total = media.reduce((s, m) => s + (m.size || 0), 0);
  const cur = media.find((m) => m.id === open);
  const mayDelete = (m) => canManage(me) || m.created_by === me.user_id;

  async function del(m) {
    if (!confirm(uses[m.id] ? `This file is used in ${uses[m.id]} post(s). Delete it anyway? Posts that already went out are not affected.` : 'Delete this file?')) return;
    try { await deleteMedia(m); setOpen(null); toast.success('File deleted'); } catch (e) { toast.error('Could not delete', e.message); }
  }

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Media library</h1>
          <p className="text-sm text-slate-500">{media.length} files · {fmtBytes(total)}. Upload once, use in many posts.</p>
        </div>
        <UploadButton variant="primary" />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Segmented value={kind} onChange={setKind} options={[{ value: 'all', label: 'All', count: media.length }, { value: 'image', label: 'Pictures', count: media.filter((m) => m.kind === 'image').length }, { value: 'video', label: 'Videos', count: media.filter((m) => m.kind === 'video').length }]} />
        <div className="relative min-w-[180px] flex-1 sm:max-w-xs"><Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-400" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name" className="pl-9" /></div>
      </div>
      {list.length ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {list.map((m) => (
            <button type="button" key={m.id} onClick={() => setOpen(m.id)} className="group text-left">
              <MediaThumb m={m} className="aspect-square w-full transition group-hover:ring-2 group-hover:ring-brand-400" />
              <p className="mt-1.5 truncate text-xs font-semibold text-slate-700 dark:text-slate-200">{m.name}</p>
              <p className="text-[11px] text-slate-400">{fmtBytes(m.size)}{uses[m.id] ? ` · in ${uses[m.id]} post${uses[m.id] > 1 ? 's' : ''}` : ''}</p>
            </button>
          ))}
        </div>
      ) : (
        <Card><Empty icon={Image} title={media.length ? 'Nothing matches' : 'Your library is empty'}>Upload pictures and videos (50 MB each at most). {DEMO && 'In the demo, big files stay only until you reload.'}</Empty></Card>
      )}
      <Modal open={!!cur} onClose={() => setOpen(null)} title={cur?.name || ''} wide
        footer={cur && <>
          {mayDelete(cur) && <Button variant="ghost" className="text-rose-600" onClick={() => del(cur)}><Trash2 className="h-4 w-4" /> Delete</Button>}
          <span className="flex-1" />
          <Button onClick={() => { const id = cur.id; setOpen(null); nav(`/compose?media=${id}`); }}><Send className="h-4 w-4" /> Use in a new post</Button>
        </>}>
        {cur && (
          <div className="space-y-3">
            <div className="flex justify-center rounded-2xl bg-slate-100 p-2 dark:bg-white/5">
              {cur.kind === 'video' && !cur.poster ? <video src={cur.url} controls playsInline className="max-h-[50vh] rounded-xl" /> : <img src={cur.poster || cur.url} alt={cur.name} className="max-h-[50vh] rounded-xl object-contain" />}
            </div>
            <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              {[['Type', cur.kind === 'video' ? `Video${cur.duration ? ` · ${Math.round(cur.duration)} s` : ''}` : 'Picture'], ['Size', fmtBytes(cur.size)], ['Shape', cur.width ? `${cur.width} × ${cur.height}` : '—'], ['Added by', members.find((x) => x.user_id === cur.created_by)?.name || '—']].map(([k, v]) => (
                <div key={k} className={cx('rounded-xl bg-slate-50 p-2.5 dark:bg-white/5')}><dt className="text-xs text-slate-400">{k}</dt><dd className="font-semibold">{v}</dd></div>
              ))}
            </dl>
          </div>
        )}
      </Modal>
    </div>
  );
}
