import React from 'react';
import { fmtMs } from '../lib/format.js';
import { isHtml, isXml, pageOf, prettyXml } from '../lib/pretty.js';
import { boundaryAt, parseBody, pathOf, summarize, wordBefore } from '../lib/testResults.js';
import { BTN_GHOST, cx, METHOD_COLOR, SELECT } from '../lib/ui.js';
import { Dock, Segmented } from './common.jsx';
import { LogView } from './LogView.jsx';
import { VariableView } from './VariableView.jsx';

const MAX_NODES = 3000; // above this the body is shown as plain text
const VALUE = 'border-0 bg-transparent p-0 font-mono rounded-[2px] text-left break-all';

const sizeOf = (v, left = { n: MAX_NODES }) => { if (left.n-- <= 0) return false; return v === null || typeof v !== 'object' || Object.values(v).every((x) => sizeOf(x, left)); };

/* JSON with clickable values. picked: saved path → variable name. */
function JsonView({ value, onPick, picked }) {
  const leaf = (v, keys) => {
    const path = pathOf(keys), name = picked.get(path);
    return onPick
      ? <button type="button" title={name ? `Saved as ${name}` : `Save ${path}`} onClick={() => !name && onPick({ type: 'jsonpath', rule: path }, keys.at(-1))} className={cx(VALUE, name ? 'bg-accent-soft text-head' : 'text-head hover:bg-accent-soft hover:underline')}>{JSON.stringify(v)}</button>
      : JSON.stringify(v);
  };
  const render = (v, keys, pad) => {
    if (v === null || typeof v !== 'object') return leaf(v, keys);
    const list = Array.isArray(v), entries = list ? v.map((x, i) => [i, x]) : Object.entries(v);
    if (!entries.length) return list ? '[]' : '{}';
    return (
      <>{list ? '[' : '{'}{'\n'}
        {entries.map(([k, x], i) => <React.Fragment key={k}>{`${pad}  `}{!list && <span className="text-muted">{JSON.stringify(k)}: </span>}{render(x, [...keys, k], `${pad}  `)}{i < entries.length - 1 && ','}{'\n'}</React.Fragment>)}
        {pad}{list ? ']' : '}'}</>
    );
  };
  return render(value, [], '');
}

export const reasonOf = (call) => (/timeout/i.test(call.error || '') ? 'the request timed out before the server responded' : call.error || 'not sent');

/* page = { url, type }: an HTML response can be viewed as a page. */
function Body({ title, clip, onPick, picked = new Map(), empty, page }) {
  const [asPage, setAsPage] = React.useState(false);
  const json = React.useMemo(() => parseBody(clip), [clip]);
  const rich = json !== undefined && json !== null && typeof json === 'object' && sizeOf(json);
  const body = clip?.body || '', html = Boolean(page) && json === undefined && isHtml(body, page.type);
  const xml = React.useMemo(() => (json === undefined && !html && isXml(body) ? prettyXml(body) : null), [json, html, body]);
  // Text / HTML response: a value selected with the mouse becomes an extract with text boundaries.
  const pre = React.useRef(null), pickable = onPick && !(html && asPage) && json === undefined && Boolean(clip?.body);
  const [range, setRange] = React.useState(null);
  React.useEffect(() => {
    setRange(null);
    if (!pickable) return undefined;
    const read = () => {
      const s = document.getSelection();
      const inside = s.anchorNode === pre.current?.firstChild && s.focusNode === s.anchorNode && !s.isCollapsed;
      if (!inside) { setRange(null); return; }
      const [a, b] = [Math.min(s.anchorOffset, s.focusOffset), Math.max(s.anchorOffset, s.focusOffset)];
      setRange(xml ? [xml.toRaw(a), xml.toRaw(b - 1) + 1] : [a, b]);
    };
    document.addEventListener('selectionchange', read);
    return () => document.removeEventListener('selectionchange', read);
  }, [pickable, clip, xml]);
  const rule = range && boundaryAt(clip.body, ...range);
  return (
    <div className="grid grid-rows-[auto_minmax(0,1fr)] gap-1 py-2.5 min-w-0 min-h-0">
      <span className="flex items-center gap-2 px-3.5 min-h-[18px] text-[12.5px] text-muted">{title}{onPick && rich && ', click a value to create an extract'}
        {pickable && !range && ', select a value with the mouse to create an extract'}
        {range && (rule ? <button type="button" className={cx(BTN_GHOST, '!h-[22px] text-accent')} onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(rule, wordBefore(clip.body, range[0]))}>Create extract from selection</button> : ', this selection cannot be identified uniquely')}
        {html && <span className="ml-auto text-[12.5px]"><Segmented label="Response view" value={asPage ? 'page' : 'text'} options={[['text', 'Text'], ['page', 'Page', 'JavaScript is disabled']]} onChange={(v) => setAsPage(v === 'page')} /></span>}
      </span>
      {html && asPage ? <iframe title="Response as a page" sandbox="" referrerPolicy="no-referrer" srcDoc={pageOf(body, page.url)} className="w-full h-full border-0 bg-white" /> : <pre ref={pre} tabIndex={0} className="m-0 px-3.5 font-mono text-[12.5px] leading-[1.6] text-head whitespace-pre-wrap break-words overflow-auto scroll-thin -outline-offset-2">
        {!clip?.body ? <span className="font-sans text-muted">{empty}</span> : rich ? <JsonView value={json} onPick={onPick} picked={picked} /> : json !== undefined ? JSON.stringify(json, null, 2) : xml ? xml.text : body}
        {clip?.truncated && <span className="text-muted">{`\n… truncated, ${clip.size.toLocaleString('en-US')} characters in total`}</span>}
      </pre>}
    </div>
  );
}

const HeaderTable = ({ title, headers, onPick, picked }) => (
  <div className="py-2.5 px-3.5 min-w-0 overflow-auto scroll-thin">
    <span className="text-[12.5px] text-muted">{title}</span>
    <table className="w-full mt-1 border-collapse font-mono text-[12.5px]"><tbody>
      {Object.entries(headers || {}).map(([k, v]) => {
        const name = picked?.get(k.toLowerCase());
        return (
          <tr key={k} className="align-top border-b border-border-soft last:border-0">
            <td className="py-1 pr-3 text-muted whitespace-nowrap">{k}</td>
            <td className="py-1 text-head break-all">{onPick
              ? <button type="button" title={name ? `Saved as ${name}` : `Save header ${k}`} onClick={() => !name && onPick({ type: 'header', rule: k }, k)} className={cx(VALUE, name ? 'bg-accent-soft' : 'hover:bg-accent-soft hover:underline')}>{String(v)}</button>
              : String(v)}</td>
          </tr>
        );
      })}
    </tbody></table>
  </div>
);

/* Bottom panel of the script editor: content of the last test.
   iters: start of each iteration · iter / setIter: iteration shown
   trx: completed transactions
   call: request shown · onPick(rule, key): create an extract (null = not possible) */
export function ResponseDock({ calls, iters, trx, onTransaction, iter, setIter, call, at, onSelect, onPick, picked, problems, log, busy, status, tab, setTab }) {
  const two = 'grid grid-cols-2 h-full min-h-0 divide-x divide-border-soft';
  const nothing = (
    <p className="m-0 p-3.5 text-muted">{busy ? 'Waiting for the first request…' : calls.length ? 'Select a request above to see its content.' : 'Not tested yet. Click Test at the top right: the script runs with one VU, then every request and response appears here.'}</p>
  );
  const many = iters.length > 1;
  const failed = (n) => calls.some((c) => !c.ok && c.iter === n);
  return (
    <Dock label="Test result" height={busy || calls.length || problems.length ? 228 : 84} value={tab} onChange={setTab}
      tabs={[['response', 'Response'], ['headers', 'Headers'], ['vars', 'Variables'], ['trx', 'Transactions'], ['all', `All requests ${calls.length || ''}`], ['problems', `Issues ${problems.length}`], ['log', 'k6 log']]}
      actions={(
        <>
          {call && ['response', 'headers', 'vars'].includes(tab)
            ? <span className="text-muted whitespace-nowrap"><strong className={cx('font-semibold', call.ok ? 'text-good' : 'text-bad')}>{call.status || 'No response'}</strong> in {fmtMs(call.duration)}</span>
            : busy && <span className="text-good whitespace-nowrap">Testing…</span>}
          {many && (
            <select aria-label="Iteration shown" value={iter} onChange={(e) => setIter(Number(e.target.value))} className={cx(SELECT, '!w-auto !h-[26px] !px-1.5 text-[13px]', failed(iter) && '!text-bad')}>
              {iters.map((it) => <option key={it.iter} value={it.iter} className="text-text">Iteration {it.iter}{failed(it.iter) ? ', has failures' : ''}</option>)}
            </select>
          )}
        </>
      )}>
      {tab === 'response' && (call ? (
        <div className={two}><Body title="Sent" clip={call.reqBody} empty="No body." /><Body title="Received" clip={call.resBody} onPick={onPick} picked={picked} page={{ url: call.url, type: Object.entries(call.resHeaders || {}).find(([k]) => k.toLowerCase() === 'content-type')?.[1] }} empty={call.error ? `No response: ${reasonOf(call)}.` : 'Empty response.'} /></div>
      ) : nothing)}
      {tab === 'headers' && (call ? (
        <div className={two}><HeaderTable title={`Sent to ${call.url}`} headers={call.reqHeaders} /><HeaderTable title="Received" headers={call.resHeaders} onPick={onPick} picked={picked} /></div>
      ) : nothing)}
      {tab === 'vars' && (call ? <VariableView calls={calls} at={at} start={iters.find((it) => it.iter === call.iter)} onOpen={(i) => onSelect(i, 'vars')} /> : nothing)}
      {tab === 'trx' && (trx.length ? (
        <div className="h-full overflow-auto scroll-thin">
          <table className="grid-table">
            <thead><tr><th className="l">Transaction</th><th>Passed</th><th>Failed</th><th>Min</th><th>Average</th><th>Max</th></tr></thead>
            <tbody>{summarize(trx).map((t) => (
              <tr key={t.name} onClick={() => onTransaction(t.name)} className="cursor-pointer hover:bg-surface-2">
                <th scope="row"><button type="button" className="border-0 bg-transparent p-0 text-head font-medium">{t.name}</button>{t.init && <span className="pl-2 font-normal text-muted">once per VU</span>}</th>
                <td>{t.pass}</td><td className={cx(t.fail > 0 && 'font-medium text-bad')}>{t.fail}</td><td>{fmtMs(t.min)}</td><td>{fmtMs(t.avg)}</td><td>{fmtMs(t.max)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : nothing)}
      {tab === 'all' && (calls.length ? (
        <div className="h-full overflow-auto scroll-thin">
          <table className="grid-table">
            <thead><tr>{many && <th className="l">Iteration</th>}<th className="l">Request</th><th className="l">Transaction</th><th>Time</th><th>Status</th></tr></thead>
            <tbody>{calls.map((c, i) => (
              <tr key={i} onClick={() => onSelect(i)} className={cx('cursor-pointer', i === at ? 'bg-accent-soft' : 'hover:bg-surface-2')}>
                {many && <td className="l text-muted">{c.iter}{c.init && ', once per VU'}</td>}
                <th scope="row"><button type="button" className="flex items-center gap-2 border-0 bg-transparent p-0 font-mono text-[13px] text-head"><span className={cx('w-[46px] text-left font-semibold', METHOD_COLOR[c.method])}>{c.method}</span><span className="truncate max-w-[46vw]" title={c.url}>{c.url.replace(/^https?:\/\/[^/]+/, '')}</span></button></th>
                <td className="l text-muted">{c.tx || '-'}</td><td>{fmtMs(c.duration)}</td>
                <td className={cx('font-medium', c.ok ? 'text-good' : 'text-bad')}>{c.bodyOk === false ? `${c.status}, unexpected content` : c.status || 'failed'}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : nothing)}
      {tab === 'problems' && (
        <ul className="m-0 p-0 list-none h-full overflow-auto scroll-thin">
          {problems.length === 0 && <li className="p-3.5 text-muted">No issues.</li>}
          {problems.map((p, i) => <li key={i} className="py-2 px-3.5 border-b border-border-soft font-mono text-[12.5px] text-head break-words">{p}</li>)}
        </ul>
      )}
      {tab === 'log' && <LogView log={log} placeholder={status === 'idle' ? 'No log yet.' : ''} className="h-full" />}
    </Dock>
  );
}
