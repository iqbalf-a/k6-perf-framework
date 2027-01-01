import React from 'react';
import { getJson, postJson, sendDelete } from '../lib/api.js';
import { fmtDay } from '../lib/format.js';
import { system } from '../lib/runs.js';
import { ROLES, roleLabel, session, setup, useMe } from '../lib/session.js';
import { useStore } from '../lib/store.js';
import { BTN, BTN_GHOST, BTN_OUTLINE, cx } from '../lib/ui.js';
import { Avatar, whereIs } from '../components/Account.jsx';
import { Icon } from '../components/Icon.jsx';
import { ServerStatus } from '../components/ServerStatus.jsx';
import { CopyButton, Empty, FormDialog, Modal, Notice, Panel, TextInput } from '../components/common.jsx';
import { GateForm, NewPassword, readPassword } from './Gate.jsx';

const RolePicker = ({ value = 'tester' }) => (
  <fieldset className="m-0 p-0 border-0 grid gap-2">
    <legend className="p-0 mb-1 text-[12.5px] text-muted">Role</legend>
    {ROLES.map(([id, label, text]) => (
      <label key={id} className="flex items-start gap-2.5 cursor-pointer">
        <input type="radio" name="role" value={id} defaultChecked={id === value} className="m-0 mt-0.5 w-4 h-4 shrink-0 accent-accent" />
        <span><span className="block font-medium text-head">{label}</span><span className="block text-[12.5px] text-muted">{text}</span></span>
      </label>
    ))}
  </fieldset>
);

/* Admin page: who may use the dashboard and in which role. */
export function UsersModule({ active, go }) {
  const { open, canSetup } = useStore(session);
  const me = useMe();
  React.useEffect(() => { if (active) system.set({ path: '' }); }, [active]);
  if (open) return canSetup ? <Setup active={active} /> : (
    <Empty title="Sign-in is not enabled" actions={<button type="button" className={BTN_OUTLINE} onClick={() => go('docs/users')}>Read the guide</button>}>
      Everyone on this network has full access. The first admin is created from the computer running the dashboard, at http://localhost.
    </Empty>
  );
  if (me.role !== 'admin') return <Empty title="This page is for admins">Ask an admin if your account needs to be changed.</Empty>;
  return <UserList active={active} me={me} />;
}

const Setup = ({ active }) => (
  <div className="grid grid-cols-[minmax(0,1fr)_300px] gap-px h-full">
    <div className="bg-surface overflow-auto scroll-thin p-10">
      <div className="grid grid-cols-[minmax(0,1fr)_340px] gap-14 items-start max-w-[960px]">
        <div>
          <h1 className="m-0 text-[22px] font-semibold text-head">Use this dashboard with your team</h1>
          <p className="mt-2 mb-7 text-[15px]">Anyone on this network can currently open the dashboard with full access. Create the first admin to enable sign-in. After that, everyone must sign in with their own account.</p>
          <dl className="m-0 grid gap-4">
            {ROLES.map(([id, label, text]) => <div key={id} className="grid grid-cols-[80px_minmax(0,1fr)] pt-4 border-t border-border-soft"><dt className="font-semibold text-head">{label}</dt><dd className="m-0">{text}</dd></div>)}
          </dl>
        </div>
        <div className="p-6 border border-border rounded-md">
          <GateForm title="First admin" submit="Enable sign-in" onSubmit={(f) => setup({ name: f.get('name'), username: f.get('username'), password: readPassword(f) })}>
            <TextInput label="Name" name="name" autoComplete="name" required maxLength={60} />
            <TextInput label="Username" name="username" autoComplete="username" autoCapitalize="none" spellCheck="false" required maxLength={32} hint="Letters, digits, periods, _ and -." />
            <NewPassword />
          </GateForm>
        </div>
      </div>
    </div>
    <ServerStatus active={active} />
  </div>
);

function UserList({ active, me }) {
  const online = useStore(system, (s) => s.online);
  const [users, setUsers] = React.useState(null);
  const [error, setError] = React.useState('');
  const [dialog, setDialog] = React.useState(null);     // { kind: 'new' | 'edit' | 'reset' | 'delete' | 'password', user, password }
  const reload = React.useCallback(() => getJson('/api/users').then((d) => { setUsers(d.users); setError(''); }).catch((e) => setError(e.message)), []);
  React.useEffect(() => { if (active) reload(); }, [active, reload]);
  const close = () => setDialog(null);
  const saved = (next = null) => { reload(); setDialog(next); };
  const { kind, user } = dialog || {};
  const url = user && `/api/users/${user.id}`;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_300px] gap-px h-full">
      <Panel title="Users" actions={<button type="button" className={cx(BTN, '!h-7')} onClick={() => setDialog({ kind: 'new' })}><Icon name="plus" />Add user</button>}>
        {error && <Notice className="m-2">{error}</Notice>}
        <table className="grid-table" aria-label="Users">
          <thead><tr><th className="l">Name</th><th className="l">Role</th><th className="l">Now</th><th className="l">Last sign-in</th><th aria-label="Actions" /></tr></thead>
          <tbody>
            {(users || []).map((u) => {
              const now = online.find((o) => o.id === u.id);
              return (
                <tr key={u.id} className={cx(!u.active && 'text-muted')}>
                  <th scope="row"><span className="flex items-center gap-3 py-1"><Avatar name={u.name} className={cx(!u.active && 'opacity-50')} /><span><span className={cx('block', !u.active && 'text-muted')}>{u.name}{u.id === me.id && <span className="font-normal text-muted"> (you)</span>}</span><span className="block text-[12.5px] font-normal text-muted">{u.username}</span></span></span></th>
                  <td className="l">{roleLabel(u.role)}</td>
                  <td className="l">{!u.active ? 'Disabled' : now ? <span className="flex items-center gap-2 text-head"><span className="w-2 h-2 rounded-full bg-good shrink-0" /><span className="max-w-[240px] truncate" title={now.at.map(whereIs).join('; ')}>{whereIs(now.at[0]) || 'Online'}</span></span> : <span className="text-muted">Offline</span>}</td>
                  <td className="l text-muted">{u.mustChange ? 'Temporary password not changed yet' : u.lastLogin ? fmtDay(u.lastLogin) : 'Never'}</td>
                  <td><span className="flex justify-end">
                    <button type="button" className={BTN_GHOST} aria-label={`Edit ${u.name}`} onClick={() => setDialog({ kind: 'edit', user: u })}>Edit</button>
                    {u.id !== me.id && <><button type="button" className={BTN_GHOST} aria-label={`Reset password for ${u.name}`} onClick={() => setDialog({ kind: 'reset', user: u })}>Reset password</button>
                      <button type="button" className={cx(BTN_GHOST, '!text-bad')} aria-label={`Delete ${u.name}`} onClick={() => setDialog({ kind: 'delete', user: u })}>Delete</button></>}
                  </span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Panel>
      <div className="grid grid-rows-[minmax(0,1fr)_minmax(0,1fr)] gap-px min-h-0"><ServerStatus active={active} /><Panel title="Role">
        <dl className="m-0 grid">{ROLES.map(([id, label, text]) => <div key={id} className="p-3.5 border-b border-border-soft"><dt className="font-semibold text-head">{label}</dt><dd className="m-0 mt-0.5 text-muted">{text}</dd></div>)}</dl>
        <p className="m-0 p-3.5 text-muted">Scripts run on the dashboard computer. Only give the Tester role to people you trust.</p>
      </Panel></div>

      {kind === 'new' && (
        <FormDialog title="Add user" submit="Add" onClose={close} onSubmit={async (f) => { const d = await postJson('/api/users', Object.fromEntries(f)); saved({ kind: 'password', ...d }); }}>
          <TextInput label="Name" name="name" required maxLength={60} autoFocus />
          <TextInput label="Username" name="username" autoCapitalize="none" spellCheck="false" autoComplete="off" required maxLength={32} hint="Used to sign in. Letters, digits, periods, _ and -." />
          <RolePicker />
        </FormDialog>
      )}
      {kind === 'edit' && (
        <FormDialog title={`Edit ${user.name}`} submit="Save" onClose={close} onSubmit={async (f) => { await postJson(url, { name: f.get('name'), role: f.get('role'), active: user.id === me.id || f.get('active') === 'on' }); saved(); }}>
          <TextInput label="Name" name="name" defaultValue={user.name} required maxLength={60} autoFocus />
          <RolePicker value={user.role} />
          {user.id !== me.id && <label className="flex items-start gap-2.5 cursor-pointer"><input type="checkbox" name="active" defaultChecked={user.active} className="m-0 mt-0.5 w-4 h-4 shrink-0 accent-accent" /><span><span className="block font-medium text-head">Can sign in</span><span className="block text-[12.5px] text-muted">When turned off, this person is signed out immediately. The account is kept.</span></span></label>}
        </FormDialog>
      )}
      {kind === 'reset' && (
        <FormDialog title={`Reset password for ${user.name}?`} submit="Reset password" onClose={close} onSubmit={async () => { const d = await postJson(`${url}/reset`); saved({ kind: 'password', user, ...d }); }}>
          <p className="m-0">{user.name} is signed out on all devices and must sign in again with the temporary password generated here.</p>
        </FormDialog>
      )}
      {kind === 'delete' && (
        <FormDialog title={`Delete ${user.name}?`} submit="Delete" danger onClose={close} onSubmit={async () => { await sendDelete(url); saved(); }}>
          <p className="m-0">The account is deleted and this person is signed out immediately. Scripts, scenarios, and test results they created are kept.</p>
        </FormDialog>
      )}
      {kind === 'password' && (
        <Modal label="Temporary password" onClose={close} className="w-[440px]">
          <div className="grid gap-4 p-5">
            <h2 className="m-0 text-[16px] font-semibold text-head">Temporary password for {user.name}</h2>
            <div className="flex items-center justify-between gap-3 py-3 px-3.5 rounded bg-surface-2"><code className="font-mono text-[18px] text-head select-all">{dialog.password}</code><CopyButton text={dialog.password} /></div>
            <p className="m-0">Username: <strong className="text-head">{user.username}</strong>. Give both to this person. The password is shown only once and must be changed at first sign-in.</p>
            <div className="flex justify-end"><button type="button" className={BTN} onClick={close}>Done</button></div>
          </div>
        </Modal>
      )}
    </div>
  );
}
