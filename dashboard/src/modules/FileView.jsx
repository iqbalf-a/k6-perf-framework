import React from 'react';
import { getJson } from '../lib/api.js';
import { fmtDay } from '../lib/format.js';
import { BTN_OUTLINE, cx } from '../lib/ui.js';
import { useUploads } from '../components/BodyFields.jsx';
import { Icon } from '../components/Icon.jsx';
import { Empty, Link, Main, Messages, Notice, Panel } from '../components/common.jsx';

const IMAGE = /^image\/(jpeg|png|gif|webp|bmp)$/;
const sizeText = (n) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
const NONE = [];

/* A file that requests send, such as a photo or a PDF: what it is, and replacing its content. */
export function FileView({ tabs, active, channel, bp, file, go, onSaved }) {
  const [info, setInfo] = React.useState(null);
  const [error, setError] = React.useState('');
  const [note, setNote] = React.useState('');
  const input = React.useRef(null);
  const query = new URLSearchParams({ channel, bp, file }), folder = `${channel}/${bp}`;
  const load = () => getJson(`/api/scripts/files?${query}`).then((r) => { setInfo(r); setError(''); }).catch((e) => { setInfo(null); setError(e.message); });
  React.useEffect(() => { if (active) load(); }, [active, channel, bp, file]); // eslint-disable-line react-hooks/exhaustive-deps
  const { upload } = useUploads({ channel, bp, files: NONE, enabled: true, onDone: async () => { await load(); await onSaved(); } });
  const replace = async (e) => {
    const picked = e.target.files[0];
    e.target.value = '';
    if (!picked) return;
    setError(''); setNote('');
    // The name stays, because the script refers to it.
    try { if (await upload(new File([picked], file))) setNote(`Replaced with the content of ${picked.name}. The previous content is in ${file}.bak.`); } catch (err) { setError(err.message); }
  };
  if (!info) return <Main tabs={tabs}>{error && <Empty title={`Cannot open ${file}`}>{error}</Empty>}</Main>;
  const url = `/api/scripts/files/content?${query}`, row = (label, value) => <><dt className="text-muted">{label}</dt><dd className="m-0 min-w-0 break-words">{value}</dd></>;
  return (
    <Main tabs={tabs} className="grid grid-rows-[auto_minmax(0,1fr)] gap-px" actions={(
      <>
        <a className={BTN_OUTLINE} href={url} download={file}><Icon name="downArrow" />Download</a>
        {channel !== '_template' && <button type="button" className={BTN_OUTLINE} onClick={() => input.current.click()}><Icon name="reload" />Replace</button>}
        <input ref={input} type="file" hidden aria-label="Replacement file" onChange={replace} />
      </>
    )}>
      <Messages>
        {error && <Notice onClose={() => setError('')}>{error}</Notice>}
        {note && <Notice tone="good" onClose={() => setNote('')}>{note}</Notice>}
      </Messages>
      <Panel title={file} className="row-start-2" bodyClass="p-3.5 overflow-auto scroll-thin">
        <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 gap-y-2 m-0">
          {row('Size', sizeText(info.size))}
          {row('Sent as', <code className="font-mono text-[13px]">{info.type}</code>)}
          {row('Changed', fmtDay(info.modified))}
          {row('Location', <code className="font-mono text-[13px]">{info.path}</code>)}
          {row('Used', info.used ? <>by the script <Link to={`script/${folder}`} go={go} className="text-accent">{bp}</Link></> : <>not yet. In the script, open a request, then Body, and choose it under Form with files or File only.</>)}
        </dl>
        {IMAGE.test(info.type) && <img src={`${url}&v=${info.modified}`} alt={file} className={cx('block mt-5 max-w-full max-h-[420px] rounded border border-border')} />}
      </Panel>
    </Main>
  );
}
