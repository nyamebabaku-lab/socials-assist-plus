import { useRef, useState } from 'react';
import { Upload, Check, Loader2, ImageOff } from 'lucide-react';
import { useStore, uploadFiles } from '../data/store';
import { Modal, Button, MediaThumb, Segmented, cx } from './ui';
import { toast } from './toast';
import { MAX_UPLOAD } from '../config';

/** Hidden file input + button that uploads to the library. onDone(rows). */
export function UploadButton({ onDone, variant = 'outline', size = 'md', children, className }) {
  const ref = useRef(null);
  const uploads = useStore((s) => s.uploads);
  async function pick(e) {
    const files = [...e.target.files];
    e.target.value = '';
    if (!files.length) return;
    try {
      const rows = await uploadFiles(files, MAX_UPLOAD);
      toast.success(rows.length === 1 ? 'File added' : `${rows.length} files added`);
      onDone?.(rows);
    } catch (x) { toast.error('Upload failed', x.message); }
  }
  return (
    <>
      <input ref={ref} type="file" accept="image/*,video/*" multiple hidden onChange={pick} />
      <Button variant={variant} size={size} className={className} onClick={() => ref.current?.click()} disabled={uploads.length > 0}>
        {uploads.length ? <><Loader2 className="h-4 w-4 animate-spin" /> Uploading {uploads.length}…</> : children || <><Upload className="h-4 w-4" /> Upload</>}
      </Button>
    </>
  );
}

/** Choose files from the library (or upload new ones). */
export default function MediaPicker({ open, onClose, selected = [], onChoose }) {
  const media = useStore((s) => s.media);
  const [pick, setPick] = useState(selected);
  const [kind, setKind] = useState('all');
  const list = media.filter((m) => kind === 'all' || m.kind === kind);
  const toggle = (id) => setPick(pick.includes(id) ? pick.filter((x) => x !== id) : [...pick, id]);
  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title="Media library"
      footer={<>
        <UploadButton onDone={(rows) => setPick([...pick, ...rows.map((r) => r.id)])} />
        <span className="flex-1" />
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button onClick={() => { onChoose(pick); onClose(); }}>Use {pick.length || ''} {pick.length === 1 ? 'file' : 'files'}</Button>
      </>}
    >
      <Segmented value={kind} onChange={setKind} className="mb-3" options={[{ value: 'all', label: 'All' }, { value: 'image', label: 'Pictures' }, { value: 'video', label: 'Videos' }]} />
      {list.length ? (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {list.map((m) => {
            const n = pick.indexOf(m.id);
            return (
              <button type="button" key={m.id} onClick={() => toggle(m.id)} className={cx('relative aspect-square overflow-hidden rounded-xl ring-2 transition', n >= 0 ? 'ring-brand-500' : 'ring-transparent hover:ring-slate-300')}>
                <MediaThumb m={m} className="h-full w-full" />
                <span className={cx('absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold', n >= 0 ? 'bg-brand-600 text-white' : 'bg-white/80 text-transparent ring-1 ring-slate-300')}>{n >= 0 ? n + 1 : <Check className="h-3 w-3" />}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="py-10 text-center text-sm text-slate-500"><ImageOff className="mx-auto mb-2 h-8 w-8 text-slate-300" />No files yet. Upload pictures or videos to use them in posts.</div>
      )}
    </Modal>
  );
}
