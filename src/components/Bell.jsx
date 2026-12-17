import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell as BellIcon, Hourglass, Check, Undo2, AlertTriangle, FileSpreadsheet, CheckCheck } from 'lucide-react';
import { useStore, readNotifications } from '../data/store';
import { openPost } from '../data/ui';
import { Modal, Button, Empty, cx } from './ui';
import { fmtWhen } from '../lib/time';

const KIND = {
  pending: [Hourglass, 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'],
  approved: [Check, 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'],
  rejected: [Undo2, 'bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300'],
  failed: [AlertTriangle, 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'],
  import: [FileSpreadsheet, 'bg-brand-100 text-brand-800 dark:bg-brand-500/15 dark:text-brand-200'],
};

/** Bell with the unread count; opens the list of alerts. */
export default function Bell({ className }) {
  const { notifications, workspace } = useStore();
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  const tz = workspace?.timezone || 'Africa/Accra';
  const unread = notifications.filter((n) => !n.read_at);
  const go = (n) => {
    readNotifications([n.id]);
    setOpen(false);
    if (n.post_id) setTimeout(() => openPost(n.post_id), 0);
    else if (n.kind === 'import') nav('/posts?tab=pending');
  };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`Alerts${unread.length ? `, ${unread.length} new` : ''}`} className={cx('relative rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-ink-900 dark:hover:bg-white/5 dark:hover:text-white', className)}>
        <BellIcon className="h-5 w-5" />
        {unread.length > 0 && <span className="absolute right-0.5 top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-sun-400 px-1 text-[10px] font-extrabold text-ink-950 ring-2 ring-white dark:ring-ink-900">{unread.length > 99 ? '99+' : unread.length}</span>}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Alerts" bare
        footer={unread.length > 0 && <Button variant="ghost" size="sm" className="ml-auto" onClick={() => readNotifications(unread.map((n) => n.id))}><CheckCheck className="h-4 w-4" /> Mark all as read</Button>}>
        {notifications.length ? (
          <div className="divide-y divide-slate-100 dark:divide-white/5">
            {notifications.map((n) => {
              const [Icon, cls] = KIND[n.kind] || KIND.import;
              return (
                <button type="button" key={n.id} onClick={() => go(n)} className={cx('flex w-full gap-3 px-5 py-3 text-left transition hover:bg-slate-50 dark:hover:bg-white/5', !n.read_at && 'bg-brand-50/50 dark:bg-brand-500/5')}>
                  <span className={cx('mt-0.5 rounded-lg p-1.5', cls)}><Icon className="h-4 w-4" /></span>
                  <span className="min-w-0 flex-1">
                    <span className={cx('block text-sm', n.read_at ? 'font-medium text-slate-600 dark:text-slate-300' : 'font-bold text-ink-900 dark:text-white')}>{n.title}</span>
                    {n.body && <span className="line-clamp-2 block text-xs text-slate-500">{n.body}</span>}
                    <span className="mt-0.5 block text-[11px] text-slate-400">{fmtWhen(n.created_at, tz)}</span>
                  </span>
                  {!n.read_at && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-sun-400" />}
                </button>
              );
            })}
          </div>
        ) : <Empty icon={BellIcon} title="No alerts yet">You'll hear here when posts need approval, are approved or sent back, or don't go out.</Empty>}
      </Modal>
    </>
  );
}
