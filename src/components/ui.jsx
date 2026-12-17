import { useEffect, useId } from 'react';
import { X, CheckCircle2, AlertTriangle, Info, Loader2, Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useToasts } from './toast';
import { initials } from '../lib/format';
import { PLATFORMS } from '../lib/platforms';
import { STATUS } from '../lib/posts';

export const cx = (...a) => a.filter(Boolean).join(' ');

export function Button({ variant = 'primary', size = 'md', className, loading, children, ...p }) {
  const v = {
    primary: 'bg-brand-700 text-white hover:bg-brand-800 active:bg-brand-900 shadow-sm shadow-brand-700/20',
    sun: 'bg-sun-400 text-ink-950 hover:bg-sun-300 shadow-sun',
    dark: 'bg-ink-900 text-white hover:bg-ink-800 dark:bg-white dark:text-ink-900',
    soft: 'bg-brand-50 text-brand-800 hover:bg-brand-100 dark:bg-brand-500/15 dark:text-brand-200 dark:hover:bg-brand-500/25',
    ghost: 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5',
    outline: 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-transparent dark:text-slate-200 dark:hover:bg-white/5',
    danger: 'bg-rose-600 text-white hover:bg-rose-700',
    success: 'bg-emerald-600 text-white hover:bg-emerald-700',
  }[variant];
  const s = { xs: 'h-8 px-2.5 text-xs', sm: 'h-9 px-3 text-sm', md: 'h-11 px-4 text-sm', lg: 'h-12 px-6 text-base' }[size];
  return (
    <button type="button" className={cx('inline-flex shrink-0 items-center justify-center gap-2 rounded-xl font-semibold transition disabled:pointer-events-none disabled:opacity-50', v, s, className)} disabled={loading || p.disabled} {...p}>
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export const Card = ({ className, children, ...p }) => (
  <div className={cx('rounded-2xl border border-slate-200/80 bg-white shadow-soft dark:border-white/[.06] dark:bg-ink-900', className)} {...p}>{children}</div>
);

export function Field({ label, hint, error, children, className, right }) {
  return (
    <label className={cx('block', className)}>
      {label && <span className="mb-1.5 flex items-center justify-between text-sm font-medium text-slate-700 dark:text-slate-300">{label}{right}</span>}
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
      {error && <span className="mt-1 block text-xs text-rose-600">{error}</span>}
    </label>
  );
}
export const inputCls = 'w-full min-w-0 h-11 rounded-xl border border-slate-200 bg-white px-3 text-[15px] text-slate-900 outline-none transition focus:border-brand-600 focus:ring-4 focus:ring-brand-500/20 dark:border-white/10 dark:bg-ink-950 dark:text-white';
export const Input = ({ className, ...p }) => <input className={cx(inputCls, className)} {...p} />;
export const Select = ({ className, children, ...p }) => <select className={cx(inputCls, 'pr-8', className)} {...p}>{children}</select>;
export const Textarea = ({ className, ...p }) => <textarea className={cx(inputCls, 'h-auto min-h-[80px] py-2.5 leading-relaxed', className)} {...p} />;

export function Modal({ open, onClose, title, children, footer, wide, bare }) {
  const hid = useId();
  useEffect(() => {
    if (!open) return undefined;
    const k = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', k);
    const o = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = o; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink-950/50 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby={hid} className={cx('flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl animate-slide-up sm:rounded-3xl sm:animate-fade-in dark:bg-ink-900', wide === 'xl' ? 'sm:max-w-4xl' : wide ? 'sm:max-w-2xl' : 'sm:max-w-md')} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-white/5">
          <h3 id={hid} className="text-base font-bold text-slate-900 dark:text-white">{title}</h3>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5" aria-label="Close"><X className="h-5 w-5" /></button>
        </div>
        <div className={cx('overflow-y-auto', !bare && 'px-5 py-4')}>{children}</div>
        {footer && <div className="flex flex-wrap gap-2 border-t border-slate-100 px-5 py-3 pb-[max(.75rem,env(safe-area-inset-bottom))] dark:border-white/5">{footer}</div>}
      </div>
    </div>
  );
}

export function Toasts() {
  const list = useToasts((s) => s.list);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[70] flex flex-col items-center gap-2 p-3 pt-[max(.75rem,env(safe-area-inset-top))]">
      {list.map((t) => {
        const Icon = t.kind === 'error' ? AlertTriangle : t.kind === 'info' ? Info : CheckCircle2;
        const c = t.kind === 'error' ? 'text-rose-500' : t.kind === 'info' ? 'text-sky-500' : 'text-emerald-500';
        return (
          <div key={t.id} role="status" className="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl bg-white p-3.5 shadow-xl ring-1 ring-black/5 animate-fade-in dark:bg-ink-800 dark:ring-white/10">
            <Icon className={cx('mt-0.5 h-5 w-5 shrink-0', c)} />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">{t.title}</p>
              {t.body && <p className="text-xs text-slate-500 dark:text-slate-400">{t.body}</p>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export const StatusPill = ({ status, className }) => {
  const s = STATUS[status] || STATUS.draft;
  return <span className={cx('inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold', s.cls, className)}>{s.label}</span>;
};

export const Avatar = ({ name, src, className }) => (
  src ? <img src={src} alt="" className={cx('h-10 w-10 shrink-0 rounded-full object-cover', className)} />
    : <span className={cx('inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-800 text-sm font-bold text-white', className)}>{initials(name)}</span>
);

/** The platform's mark in its colour. size in px. */
export function PlatformIcon({ platform, size = 16, className, plain }) {
  const P = PLATFORMS[platform];
  if (!P) return null;
  if (plain) {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} className={className} fill={P.color} aria-label={P.name}><path d={P.path} /></svg>
    );
  }
  const box = Math.round(size * 1.6);
  return (
    <span title={P.name} className={cx('inline-flex shrink-0 items-center justify-center rounded-full', className)} style={{ width: box, height: box, background: P.color }}>
      <svg viewBox="0 0 24 24" width={size} height={size} fill="#fff" aria-label={P.name}><path d={P.path} /></svg>
    </span>
  );
}

/** Account picture with a platform badge; just the platform mark when there's no picture. */
export function AccountAvatar({ account, size = 40, className }) {
  if (!account.avatar) return <PlatformIcon platform={account.platform} size={Math.round(size / 1.6)} className={className} />;
  return (
    <span className={cx('relative inline-flex shrink-0', className)} style={{ width: size, height: size }}>
      <Avatar name={account.name} src={account.avatar} className="!h-full !w-full text-xs" />
      <span className="absolute -bottom-1 -right-1 rounded-full ring-2 ring-white dark:ring-ink-900"><PlatformIcon platform={account.platform} size={Math.max(8, Math.round(size / 4.2))} /></span>
    </span>
  );
}

/** Picture or video thumbnail from the library. */
export function MediaThumb({ m, className, controls }) {
  if (!m) return <span className={cx('inline-block rounded-xl bg-slate-100 dark:bg-white/5', className)} />;
  if (m.kind === 'video' && !m.poster) {
    return (
      <span className={cx('relative inline-block overflow-hidden rounded-xl bg-black', className)}>
        <video src={m.url} className="h-full w-full object-cover" muted playsInline preload="metadata" controls={controls} />
        {!controls && <span className="absolute inset-0 flex items-center justify-center"><span className="rounded-full bg-black/50 p-1.5"><Play className="h-4 w-4 fill-white text-white" /></span></span>}
      </span>
    );
  }
  return (
    <span className={cx('relative inline-block overflow-hidden rounded-xl bg-slate-100 dark:bg-white/5', className)}>
      <img src={m.poster || m.url} alt={m.name} loading="lazy" className="h-full w-full object-cover" />
      {m.kind === 'video' && <span className="absolute inset-0 flex items-center justify-center"><span className="rounded-full bg-black/50 p-1.5"><Play className="h-4 w-4 fill-white text-white" /></span></span>}
    </span>
  );
}

export const Empty = ({ icon: Icon, title, children }) => (
  <div className="flex flex-col items-center px-6 py-12 text-center">
    {Icon && <span className="mb-3 rounded-2xl bg-brand-50 p-3 text-brand-500 dark:bg-brand-500/10"><Icon className="h-7 w-7" /></span>}
    <p className="font-semibold text-slate-700 dark:text-slate-200">{title}</p>
    {children && <div className="mt-1 max-w-sm text-sm text-slate-500">{children}</div>}
  </div>
);

export function PageHead({ title, sub, right }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="truncate text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">{title}</h1>
        {sub && <p className="text-sm text-slate-500 dark:text-slate-400">{sub}</p>}
      </div>
      {right && <div className="flex flex-wrap gap-2">{right}</div>}
    </div>
  );
}

export function Toggle({ checked, onChange, label, sub, disabled }) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} className="flex w-full items-center justify-between gap-4 py-3 text-left disabled:opacity-50">
      <span>
        <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100">{label}</span>
        {sub && <span className="block text-xs text-slate-500">{sub}</span>}
      </span>
      <span className={cx('relative h-6 w-11 shrink-0 rounded-full transition', checked ? 'bg-brand-700' : 'bg-slate-300 dark:bg-slate-600')}>
        <span className={cx('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all', checked ? 'left-[22px]' : 'left-0.5')} />
      </span>
    </button>
  );
}

export function Segmented({ value, onChange, options, className }) {
  return (
    <div className={cx('inline-flex max-w-full overflow-x-auto rounded-xl bg-slate-100 p-1 no-scrollbar dark:bg-white/5', className)}>
      {options.map((o) => (
        <button type="button" key={o.value} onClick={() => onChange(o.value)} className={cx('whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-semibold transition', value === o.value ? 'bg-white text-slate-900 shadow-sm dark:bg-ink-700 dark:text-white' : 'text-slate-500')}>
          {o.label}{o.count ? <span className="ml-1.5 rounded-full bg-slate-200 px-1.5 text-[11px] dark:bg-white/10">{o.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Stat({ label, value, sub, icon: Icon, tone = 'brand', to }) {
  const t = { brand: 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300', green: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300', amber: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300', rose: 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300' }[tone];
  const body = (
    <Card className="h-full p-4 transition hover:border-brand-200 dark:hover:border-brand-500/30">
      <div className="flex items-center gap-2">
        {Icon && <span className={cx('rounded-lg p-1.5', t)}><Icon className="h-4 w-4" /></span>}
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</span>
      </div>
      <p className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">{value}</p>
      {sub && <p className="text-xs text-slate-500 dark:text-slate-400">{sub}</p>}
    </Card>
  );
  return to ? <Link to={to} className="block">{body}</Link> : body;
}
