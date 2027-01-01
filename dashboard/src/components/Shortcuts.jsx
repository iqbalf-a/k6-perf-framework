import React from 'react';
import { BTN_ICON } from '../lib/ui.js';
import { Icon } from './Icon.jsx';
import { Modal } from './common.jsx';

const GROUPS = [
  ['Anywhere', [['Ctrl+K', 'Search names, script content, test results, or the guide'], ['Ctrl+S', 'Save the open file'], ['?', 'This list'], ['Esc', 'Close the dialog, or discard the field being edited']]],
  ['Script, Tree view', [['↑ ↓ ← →', 'Move, expand, and collapse branches'], ['Alt+↑ / Alt+↓', 'Move step'], ['Ctrl+/', 'Disable or enable step'], ['Delete', 'Delete step'], ['Enter', 'Write the field to the code'], ['Ctrl+Enter', 'Same, for multi-line fields']]],
  ['Script, Code view', [['Ctrl+Space', 'Show suggestions'], ['Enter / Tab', 'Accept suggestion'], ['Ctrl+F / Ctrl+H', 'Find / find and replace'], ['F3 / Shift+F3', 'Next / previous result'], ['Ctrl+/', 'Comment or uncomment'], ['Shift+Alt+F', 'Format indentation'], ['Ctrl+Z', 'Undo']]],
  ['Panels', [['Drag the edge', 'Resize the panel'], ['Double-click the edge', 'Restore the original size'], ['Arrow at the right end', 'Hide or show the bottom panel']]],
];

export const Shortcuts = ({ onClose }) => (
  <Modal label="Shortcuts" onClose={onClose} className="w-[760px] max-w-[calc(100vw-32px)]">
    <div className="flex items-center justify-between pl-5 pr-3 h-[52px] border-b border-border"><h2 className="m-0 text-[16px] font-semibold text-head">Shortcuts</h2><button type="button" className={BTN_ICON} aria-label="Close" onClick={onClose}><Icon name="x" /></button></div>
    <div className="columns-2 gap-9 p-5">
      {GROUPS.map(([title, rows]) => (
        <section key={title} className="break-inside-avoid mb-5">
          <h3 className="m-0 mb-1.5 text-[14px] font-semibold text-head">{title}</h3>
          <dl className="m-0">{rows.map(([key, text]) => <div key={key} className="grid grid-cols-[124px_minmax(0,1fr)] gap-2 py-1 border-b border-border-soft"><dt className="font-medium text-head">{key}</dt><dd className="m-0">{text}</dd></div>)}</dl>
        </section>
      ))}
    </div>
  </Modal>
);
