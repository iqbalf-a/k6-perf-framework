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

const RolePicker = ({ value = 'penguji' }) => (
  <fieldset className="m-0 p-0 border-0 grid gap-2">
    <legend className="p-0 mb-1 text-[12.5px] text-muted">Peran</legend>
    {ROLES.map(([id, label, text]) => (
      <label key={id} className="flex items-start gap-2.5 cursor-pointer">
        <input type="radio" name="role" value={id} defaultChecked={id === value} className="m-0 mt-0.5 w-4 h-4 shrink-0 accent-accent" />
        <span><span className="block font-medium text-head">{label}</span><span className="block text-[12.5px] text-muted">{text}</span></span>
      </label>
    ))}
  </fieldset>
);

/* Halaman admin: siapa saja yang boleh memakai dashboard dan sebagai apa. */
export function UsersModule({ active, go }) {
  const { open, canSetup } = useStore(session);
  const me = useMe();
  React.useEffect(() => { if (active) system.set({ path: '' }); }, [active]);
  if (open) return canSetup ? <Setup active={active} /> : (
    <Empty title="Login belum diaktifkan" actions={<button type="button" className={BTN_OUTLINE} onClick={() => go('docs/pengguna')}>Baca panduannya</button>}>
      Semua orang di jaringan ini punya hak penuh. Admin pertama dibuat dari komputer yang menjalankan dashboard, lewat http://localhost.
    </Empty>
  );
  if (me.role !== 'admin') return <Empty title="Halaman ini untuk admin">Minta admin bila akunmu perlu diubah.</Empty>;
  return <UserList active={active} me={me} />;
}

const Setup = ({ active }) => (
  <div className="grid grid-cols-[minmax(0,1fr)_420px] gap-px h-full">
    <div className="bg-surface overflow-auto scroll-thin p-10">
      <h1 className="m-0 text-[22px] font-semibold text-head">Pakai dashboard ini bersama tim</h1>
      <p className="mt-2 mb-7 max-w-[560px] text-[15px]">Sekarang siapa pun di jaringan ini bisa membuka dashboard dengan hak penuh. Buat admin pertama untuk mengaktifkan login. Setelah itu semua orang harus masuk dengan akunnya masing-masing.</p>
      <dl className="m-0 grid gap-4 max-w-[560px]">
        {ROLES.map(([id, label, text]) => <div key={id} className="grid grid-cols-[110px_minmax(0,1fr)] pt-4 border-t border-border-soft"><dt className="font-semibold text-head">{label}</dt><dd className="m-0">{text}</dd></div>)}
      </dl>
    </div>
    <div className="grid grid-rows-[auto_minmax(0,1fr)] gap-px min-h-0"><div className="bg-surface p-7">
      <GateForm title="Admin pertama" submit="Aktifkan login" onSubmit={(f) => setup({ name: f.get('name'), username: f.get('username'), password: readPassword(f) })}>
        <TextInput label="Nama" name="name" autoComplete="name" required maxLength={60} />
        <TextInput label="Username" name="username" autoComplete="username" autoCapitalize="none" spellCheck="false" required maxLength={32} hint="Huruf, angka, titik, _ dan -." />
        <NewPassword />
      </GateForm>
    </div><ServerStatus active={active} /></div>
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
      <Panel title="Pengguna" actions={<button type="button" className={cx(BTN, '!h-7')} onClick={() => setDialog({ kind: 'new' })}><Icon name="plus" />Tambah pengguna</button>}>
        {error && <Notice className="m-2">{error}</Notice>}
        <table className="grid-table" aria-label="Pengguna">
          <thead><tr><th className="l">Nama</th><th className="l">Peran</th><th className="l">Sekarang</th><th className="l">Terakhir masuk</th><th aria-label="Tindakan" /></tr></thead>
          <tbody>
            {(users || []).map((u) => {
              const now = online.find((o) => o.id === u.id);
              return (
                <tr key={u.id} className={cx(!u.active && 'text-muted')}>
                  <th scope="row"><span className="flex items-center gap-3 py-1"><Avatar name={u.name} className={cx(!u.active && 'opacity-50')} /><span><span className={cx('block', !u.active && 'text-muted')}>{u.name}{u.id === me.id && <span className="font-normal text-muted"> (kamu)</span>}</span><span className="block text-[12.5px] font-normal text-muted">{u.username}</span></span></span></th>
                  <td className="l">{roleLabel(u.role)}</td>
                  <td className="l">{!u.active ? 'Dinonaktifkan' : now ? <span className="flex items-center gap-2 text-head"><span className="w-2 h-2 rounded-full bg-good shrink-0" /><span className="max-w-[240px] truncate" title={now.at.map(whereIs).join('; ')}>{whereIs(now.at[0]) || 'Online'}</span></span> : <span className="text-muted">Tidak online</span>}</td>
                  <td className="l text-muted">{u.mustChange ? 'Belum mengganti password sementara' : u.lastLogin ? fmtDay(u.lastLogin) : 'Belum pernah'}</td>
                  <td><span className="flex justify-end">
                    <button type="button" className={BTN_GHOST} aria-label={`Ubah ${u.name}`} onClick={() => setDialog({ kind: 'edit', user: u })}>Ubah</button>
                    {u.id !== me.id && <><button type="button" className={BTN_GHOST} aria-label={`Reset password ${u.name}`} onClick={() => setDialog({ kind: 'reset', user: u })}>Reset password</button>
                      <button type="button" className={cx(BTN_GHOST, '!text-bad')} aria-label={`Hapus ${u.name}`} onClick={() => setDialog({ kind: 'delete', user: u })}>Hapus</button></>}
                  </span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Panel>
      <div className="grid grid-rows-[minmax(0,1fr)_minmax(0,1fr)] gap-px min-h-0"><ServerStatus active={active} /><Panel title="Peran">
        <dl className="m-0 grid">{ROLES.map(([id, label, text]) => <div key={id} className="p-3.5 border-b border-border-soft"><dt className="font-semibold text-head">{label}</dt><dd className="m-0 mt-0.5 text-muted">{text}</dd></div>)}</dl>
        <p className="m-0 p-3.5 text-muted">Script dijalankan di komputer dashboard. Beri peran Penguji hanya ke orang yang kamu percaya.</p>
      </Panel></div>

      {kind === 'new' && (
        <FormDialog title="Tambah pengguna" submit="Tambah" onClose={close} onSubmit={async (f) => { const d = await postJson('/api/users', Object.fromEntries(f)); saved({ kind: 'password', ...d }); }}>
          <TextInput label="Nama" name="name" required maxLength={60} autoFocus />
          <TextInput label="Username" name="username" autoCapitalize="none" spellCheck="false" autoComplete="off" required maxLength={32} hint="Dipakai untuk masuk. Huruf, angka, titik, _ dan -." />
          <RolePicker />
        </FormDialog>
      )}
      {kind === 'edit' && (
        <FormDialog title={`Ubah ${user.name}`} submit="Simpan" onClose={close} onSubmit={async (f) => { await postJson(url, { name: f.get('name'), role: f.get('role'), active: user.id === me.id || f.get('active') === 'on' }); saved(); }}>
          <TextInput label="Nama" name="name" defaultValue={user.name} required maxLength={60} autoFocus />
          <RolePicker value={user.role} />
          {user.id !== me.id && <label className="flex items-start gap-2.5 cursor-pointer"><input type="checkbox" name="active" defaultChecked={user.active} className="m-0 mt-0.5 w-4 h-4 shrink-0 accent-accent" /><span><span className="block font-medium text-head">Boleh masuk</span><span className="block text-[12.5px] text-muted">Bila dimatikan, orang ini langsung dikeluarkan. Akunnya tetap ada.</span></span></label>}
        </FormDialog>
      )}
      {kind === 'reset' && (
        <FormDialog title={`Reset password ${user.name}?`} submit="Reset password" onClose={close} onSubmit={async () => { const d = await postJson(`${url}/reset`); saved({ kind: 'password', user, ...d }); }}>
          <p className="m-0">{user.name} langsung dikeluarkan dari semua perangkat dan masuk lagi dengan password sementara yang dibuatkan di sini.</p>
        </FormDialog>
      )}
      {kind === 'delete' && (
        <FormDialog title={`Hapus ${user.name}?`} submit="Hapus" danger onClose={close} onSubmit={async () => { await sendDelete(url); saved(); }}>
          <p className="m-0">Akunnya dihapus dan orang ini langsung dikeluarkan. Script, scenario, dan hasil test yang pernah dibuatnya tetap ada.</p>
        </FormDialog>
      )}
      {kind === 'password' && (
        <Modal label="Password sementara" onClose={close} className="w-[440px]">
          <div className="grid gap-4 p-5">
            <h2 className="m-0 text-[16px] font-semibold text-head">Password sementara untuk {user.name}</h2>
            <div className="flex items-center justify-between gap-3 py-3 px-3.5 rounded bg-surface-2"><code className="font-mono text-[18px] text-head select-all">{dialog.password}</code><CopyButton text={dialog.password} /></div>
            <p className="m-0">Username: <strong className="text-head">{user.username}</strong>. Berikan keduanya ke orangnya. Password ini hanya tampil sekali, dan harus diganti saat pertama masuk.</p>
            <div className="flex justify-end"><button type="button" className={BTN} onClick={close}>Selesai</button></div>
          </div>
        </Modal>
      )}
    </div>
  );
}
