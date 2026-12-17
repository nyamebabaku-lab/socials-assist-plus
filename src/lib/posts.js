// Post states, who may do what, and the same approval rules the server applies (used by the demo too).

export const STATUS = {
  draft: { label: 'Draft', cls: 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300', dot: '#94a3b8' },
  pending: { label: 'Needs approval', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300', dot: '#f59e0b' },
  rejected: { label: 'Sent back', cls: 'bg-orange-100 text-orange-800 dark:bg-orange-500/15 dark:text-orange-300', dot: '#f97316' },
  scheduled: { label: 'Scheduled', cls: 'bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300', dot: '#0284c7' },
  publishing: { label: 'Publishing…', cls: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/15 dark:text-indigo-300', dot: '#6366f1' },
  published: { label: 'Published', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300', dot: '#16a34a' },
  partial: { label: 'Partly published', cls: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300', dot: '#f43f5e' },
  failed: { label: 'Failed', cls: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300', dot: '#e11d48' },
};
export const SENT = ['publishing', 'published', 'partial'];
export const isSent = (p) => SENT.includes(p.status);

export const ROLES = {
  owner: { label: 'Owner', sub: 'Everything, including deleting the workspace' },
  manager: { label: 'Manager', sub: 'Approves posts, connects accounts, manages staff' },
  staff: { label: 'Staff', sub: 'Writes and schedules posts' },
};
export const canManage = (me) => me?.role === 'owner' || me?.role === 'manager';

/** May this member change this post? (Server checks the same.) */
export function canEdit(me, post) {
  if (!me || isSent(post)) return false;
  return canManage(me) || post.created_by === me.user_id;
}

/**
 * Applies the server's rules to a post being saved. Returns the row to store, or throws.
 * me = { user_id, role, needs_approval }. old = the saved post (or null when new).
 */
export function applyRules(me, old, row, now = new Date().toISOString()) {
  if (!me) throw new Error('You are not in this workspace');
  const next = { ...old, ...row };
  if (old) {
    if (SENT.includes(old.status)) throw new Error('This post has already gone out and can\'t be changed');
    if (me.role === 'staff' && old.created_by !== me.user_id) throw new Error('You can only change your own posts');
    next.created_by = old.created_by;
  } else {
    next.created_by = me.user_id;
  }
  if (['publishing', 'published', 'partial', 'failed'].includes(next.status) && (!old || next.status !== old.status)) throw new Error('Only the publisher can set that status');
  if (next.status === 'rejected' && me.role === 'staff') throw new Error('Only a manager can reject posts');
  if (next.status === 'scheduled' || next.status === 'pending') {
    if (!next.scheduled_at) throw new Error('Pick a date and time first');
    if (!next.account_ids?.length) throw new Error('Pick at least one account');
    if (me.role === 'staff' && me.needs_approval) {
      next.status = 'pending';
      next.approved_by = null; next.approved_at = null;
    } else if (next.status === 'scheduled' && (!old || old.status !== 'scheduled')) {
      next.approved_by = me.user_id; next.approved_at = now;
    }
  }
  next.published_at = old ? old.published_at ?? null : null;
  return next;
}

/** Overall result after publishing: published / partial / failed. */
export function outcome(results) {
  const ok = results.filter((r) => r.status === 'published' || r.status === 'test').length;
  const bad = results.filter((r) => r.status === 'failed').length;
  return bad === 0 && ok > 0 ? 'published' : ok > 0 ? 'partial' : 'failed';
}

/** What the save button does for this member: 'schedule' or 'submit' (for approval). */
export const saveMode = (me) => (me?.role === 'staff' && me?.needs_approval ? 'submit' : 'schedule');
