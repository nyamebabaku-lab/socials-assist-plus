import { Link } from 'react-router-dom';
import { Image, AtSign, Users, Settings, ListChecks, FileSpreadsheet, BookOpen } from 'lucide-react';
import { useStore } from '../data/store';
import { Card } from '../components/ui';
import { canManage } from '../lib/posts';

export default function More() {
  const me = useStore((s) => s.me);
  const items = [
    ['/import', 'Bulk import', 'Schedule many posts from a spreadsheet', FileSpreadsheet],
    ['/media', 'Media library', 'Pictures and videos', Image],
    ['/guides', 'Setup guides', 'Switch on real posting for each platform', BookOpen],
    ['/accounts', 'Accounts', 'Your connected social accounts', AtSign],
    canManage(me) && ['/team', 'Team', 'Staff, roles and approvals', Users],
    ['/posts?tab=drafts', 'Drafts', 'Posts you haven\'t scheduled yet', ListChecks],
    ['/settings', 'Settings', 'Workspace, appearance, account', Settings],
  ].filter(Boolean);
  return (
    <div>
      <h1 className="mb-5 text-2xl font-extrabold tracking-tight">More</h1>
      <div className="grid gap-3 sm:grid-cols-2">
        {items.map(([to, t, s, Icon]) => (
          <Link key={to} to={to}>
            <Card className="flex items-center gap-3 p-4 transition hover:border-brand-200">
              <span className="rounded-xl bg-brand-50 p-2.5 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300"><Icon className="h-5 w-5" /></span>
              <span><span className="block font-bold">{t}</span><span className="block text-xs text-slate-500">{s}</span></span>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
