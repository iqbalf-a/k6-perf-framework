import React from 'react';
import { MODULES } from '../lib/nav.js';
import { system } from '../lib/runs.js';
import { changePassword, isViewer, logout, roleLabel, session, useMe } from '../lib/session.js';
import { useStore } from '../lib/store.js';
import { cx } from '../lib/ui.js';
import { NewPassword, readPassword } from '../modules/Gate.jsx';
import { Icon } from './Icon.jsx';
import { FormDialog, Link, TextInput } from './common.jsx';

/* 'run/scenario_x' → "Run, scenario_x" */
export function whereIs(at) {
  if (!at) return '';
  const [id, ...rest] = at.split('/');
  const name = id === 'docs' ? 'Panduan' : id === 'pengguna' ? 'Pengguna' : MODULES.find((m) => m.id === id)?.label || id;
  return rest.length && id !== 'docs' ? `${name}, ${rest.at(-1).replace('~', 'semua ')}` : name;
}
export const initials = (name) => name.split(' ').map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
export const Avatar = ({ name, className }) => (
  <span aria-hidden="true" className={cx('grid place-items-center w-7 h-7 shrink-0 rounded-full bg-accent-soft text-head text-[11.5px] font-semibold', className)}>{initials(name)}</span>
);
const ITEM = 'flex items-center gap-2.5 w-full h-9 px-3.5 border-0 bg-transparent text-text text-left no-underline hover:bg-surface-2 -outline-offset-2';

/* Akun sendiri dan siapa saja yang sedang membuka dashboard. */
export function Account({ go, bar }) {
  const me = useMe();
  const online = useStore(system, (s) => s.online);
  const [open, setOpen] = React.useState(false);
  const [changing, setChanging] = React.useState(false);
  const box = React.useRef(null);
  React.useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => { if (!box.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') { setOpen(false); box.current.querySelector('button').focus(); } };
    document.addEventListener('mousedown', outside); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', esc); };
  }, [open]);

  if (me.open) return <Link to="pengguna" go={go} aria-label="Pengguna dan login" title="Pengguna dan login" className={cx(bar, 'justify-center w-9')}><Icon name="user" size={17} /></Link>;
  if (!me.id) return null;
  const others = online.filter((u) => u.id !== me.id);
  const visit = (to) => { setOpen(false); go(to); };
  const reachable = (at) => at && (!isViewer(me) || /^(run|analisa|docs)(\/|$)/.test(at)) && (at !== 'pengguna' || me.role === 'admin');
  return (
    <div ref={box} className="relative">
      <button type="button" aria-expanded={open} aria-label={`Akun ${me.name}, ${others.length} orang lain online`} title={`${me.name}, ${others.length} orang lain online`} onClick={() => setOpen(!open)} className={cx(bar, 'gap-2 px-1.5')}>
        <Avatar name={me.name} className="!bg-bar-hover !text-bar-text border border-bar-line" />
        {others.length > 0 && <span className="flex items-center gap-1.5 pr-1 text-[12.5px] text-bar-dim tabular-nums"><span className="w-2 h-2 rounded-full bg-live" />{others.length + 1}</span>}
      </button>
      {open && (
        <div role="dialog" aria-label="Akun" className="absolute right-0 top-[42px] z-30 w-[300px] bg-surface text-text border border-border rounded-md shadow-2xl overflow-hidden">
          <div className="flex items-center gap-3 p-3.5 border-b border-border">
            <Avatar name={me.name} />
            <span className="min-w-0"><span className="block font-semibold text-head truncate">{me.name}</span><span className="block text-[12.5px] text-muted truncate">{me.username}, {roleLabel(me.role)}</span></span>
          </div>
          <div className="py-2 border-b border-border">
            <h2 className="m-0 px-3.5 pb-1 text-[12.5px] font-normal text-muted">Orang lain yang online</h2>
            {others.length === 0 && <p className="m-0 px-3.5 py-1 text-text">Belum ada.</p>}
            <ul className="m-0 p-0 list-none max-h-[232px] overflow-auto scroll-thin">
              {others.map((u) => (
                <li key={u.id} className="flex items-center gap-2.5 px-3.5 py-1.5">
                  <Avatar name={u.name} />
                  <span className="min-w-0">
                    <span className="block text-head truncate">{u.name}</span>
                    {u.at.slice(0, 2).map((at) => (reachable(at)
                      ? <button key={at} type="button" onClick={() => visit(at)} className="block max-w-full p-0 border-0 bg-transparent text-[12.5px] text-accent hover:underline truncate">{whereIs(at)}</button>
                      : <span key={at} className="block text-[12.5px] text-muted truncate">{whereIs(at)}</span>))}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="py-1.5">
            {me.role === 'admin' && <button type="button" className={ITEM} onClick={() => visit('pengguna')}><Icon name="user" />Atur pengguna</button>}
            <button type="button" className={ITEM} onClick={() => { setOpen(false); setChanging(true); }}><Icon name="key" />Ganti password</button>
            <button type="button" className={ITEM} onClick={() => logout().catch(() => session.set({ user: null }))}><Icon name="exit" />Keluar</button>
          </div>
        </div>
      )}
      {changing && (
        <FormDialog title="Ganti password" submit="Ganti password" width={400} onClose={() => setChanging(false)}
          onSubmit={async (f) => { await changePassword({ current: f.get('current'), password: readPassword(f) }); setChanging(false); }}>
          <TextInput label="Password sekarang" name="current" type="password" autoComplete="current-password" required autoFocus />
          <NewPassword />
          <p className="m-0 text-[12.5px] text-muted">Perangkat lain yang memakai akun ini akan diminta masuk lagi.</p>
        </FormDialog>
      )}
    </div>
  );
}
