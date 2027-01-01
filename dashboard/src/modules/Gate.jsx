import React from 'react';
import { changePassword, loadMe, login, session } from '../lib/session.js';
import { useStore } from '../lib/store.js';
import { BTN, BTN_OUTLINE, cx } from '../lib/ui.js';
import { Notice, TextInput } from '../components/common.jsx';

const FIELD = { required: true, maxLength: 200 };
/* New password + repetition, used wherever a password is created. */
export const NewPassword = ({ autoFocus }) => (
  <>
    <TextInput label="New password" name="password" type="password" autoComplete="new-password" minLength={8} hint="At least 8 characters." autoFocus={autoFocus} {...FIELD} />
    <TextInput label="Repeat new password" name="again" type="password" autoComplete="new-password" {...FIELD} />
  </>
);
export function readPassword(form) {
  if (form.get('password') !== form.get('again')) throw new Error('The new passwords do not match.');
  return form.get('password');
}

export function GateForm({ title, text, submit, onSubmit, children }) {
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const send = async (e) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true); setError('');
    try { await onSubmit(form); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={send} className="grid gap-4" aria-label={title}>
      <div><h1 className="m-0 text-[20px] font-semibold text-head">{title}</h1>{text && <p className="m-0 mt-1 text-muted">{text}</p>}</div>
      {children}
      {error && <Notice>{error}</Notice>}
      <button type="submit" disabled={busy} className={cx(BTN, '!h-9')}>{busy ? 'Please wait…' : submit}</button>
    </form>
  );
}

/* Screen before the app: sign-in, new password, or a server that does not respond. */
export function Gate() {
  const { user, error, loaded } = useStore(session);
  const [typed, setTyped] = React.useState('');   // the temporary password just used to sign in
  return (
    <main className="fixed inset-0 z-40 grid grid-rows-[52px_minmax(0,1fr)] bg-bg overflow-auto">
      <header className="flex items-center gap-2.5 pl-3 bg-bar text-bar-text border-b border-bar-edge text-[15px] font-semibold">
        <span className="grid place-items-center w-7 h-7 rounded-[5px] bg-[#6cb2ff] text-[#0d1b2a] text-[13px]">k6</span>Performance Studio
      </header>
      <div className="relative grid place-items-center p-6">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-x-0 bottom-0 w-full h-[46%]"><polygon points="0,100 26,22 78,22 100,100" fill="var(--plan)" /></svg>
        <div className="relative w-[380px] p-6 bg-surface border border-border rounded-md shadow-xl">
          {!loaded ? (
            <div className="grid gap-4"><Notice>{error}</Notice><button type="button" className={BTN_OUTLINE} onClick={loadMe}>Try again</button></div>
          ) : user ? (
            <GateForm key="new" title="Create a new password" text={`Hello ${user.name}. The temporary password from your admin is only valid until you replace it.`} submit="Save and sign in"
              onSubmit={(f) => changePassword({ current: typed || f.get('current'), password: readPassword(f) })}>
              {!typed && <TextInput label="Temporary password" name="current" type="password" autoComplete="current-password" autoFocus {...FIELD} />}
              <NewPassword autoFocus={Boolean(typed)} />
            </GateForm>
          ) : (
            <GateForm key="login" title="Sign in" submit="Sign in" onSubmit={async (f) => { await login({ username: f.get('username'), password: f.get('password') }); setTyped(f.get('password')); }}>
              <TextInput label="Username" name="username" autoComplete="username" autoCapitalize="none" spellCheck="false" autoFocus {...FIELD} />
              <TextInput label="Password" name="password" type="password" autoComplete="current-password" {...FIELD} />
              <p className="m-0 text-[12.5px] text-muted">No account, or forgot your password? Ask your admin.</p>
            </GateForm>
          )}
        </div>
      </div>
    </main>
  );
}
