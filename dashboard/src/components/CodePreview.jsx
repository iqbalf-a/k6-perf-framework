import React from 'react';
import { BTN_OUTLINE, CARD, CODE_BLOCK, PANEL_H2R, copyText, cx } from '../lib/ui.js';

/* Panel kode hasil generator dengan tombol salin. */
export function CodePreview({ code, path }) {
  const [state, setState] = React.useState('');
  React.useEffect(() => { setState(''); }, [code]);
  const copy = () => copyText(code).then(() => setState('Tersalin'), () => setState('Gagal menyalin'));
  return (
    <section className={cx(CARD, 'overflow-hidden self-start sticky top-6 max-[900px]:static')}>
      <div className="flex items-center gap-3 py-3 px-5 border-b border-border">
        <h2 className={PANEL_H2R}>Preview</h2>
        <span className="text-[11.5px] text-muted font-mono truncate mr-auto" title={path}>{path}</span>
        <button type="button" className={BTN_OUTLINE} onClick={copy}><span role="status">{state || 'Salin'}</span></button>
      </div>
      <pre tabIndex={0} aria-label="Kode hasil generator" className={cx(CODE_BLOCK, 'py-4 px-5 min-h-[320px] max-h-[calc(100vh-120px)]')}>{code}</pre>
    </section>
  );
}
