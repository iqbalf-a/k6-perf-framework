import React from 'react';
import { BTN_ICON } from '../lib/ui.js';
import { Icon } from './Icon.jsx';
import { Modal } from './common.jsx';

const GROUPS = [
  ['Di mana saja', [['Ctrl+K', 'Cari nama, isi script, hasil test, atau panduan'], ['Ctrl+S', 'Simpan file yang sedang dibuka'], ['?', 'Daftar ini'], ['Esc', 'Tutup dialog, atau batalkan isian yang sedang diubah']]],
  ['Script, tampilan Tree', [['↑ ↓ ← →', 'Pindah, buka, dan tutup cabang'], ['Alt+↑ / Alt+↓', 'Geser langkah'], ['Ctrl+/', 'Nonaktifkan atau aktifkan langkah'], ['Delete', 'Hapus langkah'], ['Enter', 'Tulis isian ke kode'], ['Ctrl+Enter', 'Sama, untuk isian beberapa baris']]],
  ['Script, tampilan Kode', [['Ctrl+Spasi', 'Tampilkan saran'], ['Enter / Tab', 'Pakai saran'], ['Ctrl+F / Ctrl+H', 'Cari / cari dan ganti'], ['F3 / Shift+F3', 'Hasil berikutnya / sebelumnya'], ['Ctrl+/', 'Jadikan komentar, atau kembalikan'], ['Shift+Alt+F', 'Rapikan indentasi'], ['Ctrl+Z', 'Urungkan']]],
  ['Panel', [['Tarik tepinya', 'Ubah lebar atau tinggi panel'], ['Klik dua kali tepinya', 'Kembali ke ukuran semula']]],
];

export const Shortcuts = ({ onClose }) => (
  <Modal label="Shortcut" onClose={onClose} className="w-[760px] max-w-[calc(100vw-32px)]">
    <div className="flex items-center justify-between pl-5 pr-3 h-[52px] border-b border-border"><h2 className="m-0 text-[16px] font-semibold text-head">Shortcut</h2><button type="button" className={BTN_ICON} aria-label="Tutup" onClick={onClose}><Icon name="x" /></button></div>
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
