import React from 'react';
import { getJson, postJson } from '../lib/api.js';
import { fmtDay } from '../lib/format.js';
import { system } from '../lib/runs.js';
import { useStore } from '../lib/store.js';
import { BTN_OUTLINE, CHECKBOX, LABEL } from '../lib/ui.js';
import { FormDialog, Notice, Segmented, SideButton, TextInput } from './common.jsx';

const SERVICE = { teams: 'Teams', slack: 'Slack' };
const WHEN = {
  off: 'No messages are sent.',
  problems: 'The SLA failed or has missing data, k6 stopped with an error, or a run did not start at its time.',
  all: 'Every run that finishes, and scheduled runs that did not start. Script tests are never reported.',
};

/* Message to Teams or Slack when a run finishes. Admins only. */
export function NotificationItem({ active }) {
  const [state, setState] = React.useState(null);      // null = no access, or still loading
  const [open, setOpen] = React.useState(false);
  const rev = useStore(system, (s) => s.rev);
  React.useEffect(() => { if (active) getJson('/api/settings/notifications').then(setState, () => setState(null)); }, [active, rev]);
  if (!state) return null;
  const failed = state.when !== 'off' && state.last?.error;
  return (
    <>
      <SideButton icon={failed ? 'warn' : 'bell'} label="Notifications" title={failed ? `The last message was not sent. ${failed}` : 'Message to Teams or Slack when a run finishes'}
        end={state.when === 'off' ? 'Off' : failed ? 'Not sent' : SERVICE[state.service]} endTone={failed && 'text-bad'} onClick={() => setOpen(true)} />
      {open && <NotificationDialog state={state} onClose={() => setOpen(false)} onSaved={(next) => { setState(next); setOpen(false); }} />}
    </>
  );
}

function NotificationDialog({ state, onClose, onSaved }) {
  const [form, setForm] = React.useState({ when: state.when, service: state.service, url: '', scheduledOnly: state.scheduledOnly, address: state.address, proxy: state.proxy });
  const [test, setTest] = React.useState(null);         // { busy } | { ok } | { error }
  const set = (key) => (value) => { setForm((f) => ({ ...f, [key]: value })); setTest(null); };
  const typed = (key) => ({ value: form[key], onChange: (e) => set(key)(e.target.value) });
  const saved = state.host && form.service === state.service;       // another service has another webhook
  const tryIt = async () => {
    setTest({ busy: true });
    try { await postJson('/api/settings/notifications/test', form); setTest({ ok: true }); } catch (e) { setTest({ error: e.message }); }
  };
  const on = form.when !== 'off', { last } = state;
  return (
    <FormDialog title="Notifications" submit="Save" width={520} onClose={onClose} onSubmit={async () => onSaved(await postJson('/api/settings/notifications', form))}>
      {on && last && (last.error ? <Notice>The last message, {fmtDay(last.at)}, was not sent. {last.error}</Notice> : <p className="m-0 text-muted">Last message sent {fmtDay(last.at)}.</p>)}
      <div className={LABEL}>Send a message for<Segmented label="Send a message for" value={form.when} onChange={set('when')} options={[['off', 'Nothing'], ['problems', 'Problems only'], ['all', 'Every run']]} /><span>{WHEN[form.when]}</span></div>
      {on && (
        <>
          <label className={CHECKBOX}><input type="checkbox" className="m-0 w-4 h-4 accent-accent" checked={form.scheduledOnly} onChange={(e) => set('scheduledOnly')(e.target.checked)} />Scheduled runs only</label>
          <div className={LABEL}>Send to<Segmented label="Send to" value={form.service} onChange={set('service')} options={[['teams', 'Microsoft Teams'], ['slack', 'Slack']]} /></div>
          <TextInput label="Webhook URL" type="url" autoComplete="off" spellCheck="false" required={!saved} placeholder={saved ? `Saved (${state.host}). Enter a new one to replace it.` : 'https://'} {...typed('url')}
            hint={<>Created in {SERVICE[form.service]}, for one channel. <a href="/docs/running-tests" target="_blank" rel="noreferrer" className="text-accent">How to get one</a></>} />
          <TextInput label="Dashboard address" type="url" spellCheck="false" {...typed('address')} hint="For the link to the result. Other people must be able to open this address." />
          <TextInput label="Proxy, optional" type="url" spellCheck="false" placeholder="http://proxy.company.com:8080" {...typed('proxy')} hint="Only if this computer reaches the internet through one." />
          <div className="flex items-center gap-3 min-h-[30px]">
            <button type="button" className={BTN_OUTLINE} disabled={test?.busy || (!saved && !form.url.trim())} onClick={tryIt}>{test?.busy ? 'Sending…' : 'Send test message'}</button>
            {test?.ok && <span role="status" className="text-good">Sent. Check the channel.</span>}
          </div>
          {test?.error && <Notice>{test.error}</Notice>}
        </>
      )}
    </FormDialog>
  );
}
