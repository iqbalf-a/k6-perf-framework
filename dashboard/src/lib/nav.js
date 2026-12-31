/* Empat modul kerja + panduan. Alamat = /<modul>/<file yang dibuka>:
     /pengguna                     pengaturan pengguna (admin)
     /script/<channel>             parameter channel
     /script/<channel>/<bp>        script BP       /script/<channel>/<bp>/<file>.csv   datanya
     /scenario/<nama>   /run/<nama>   /analisa/<nama hasil>   /docs/<halaman>          */
export const MODULES = [
  { id: 'script',   label: 'Script',   icon: 'code'  },
  { id: 'scenario', label: 'Scenario', icon: 'load'  },
  { id: 'run',      label: 'Run',      icon: 'play'  },
  { id: 'analisa',  label: 'Analisa',  icon: 'chart' },
];

/* Pemantau tidak mengubah apa pun, jadi hanya melihat dua modul terakhir. */
export const modulesFor = (role) => (role === 'pemantau' ? MODULES.slice(2) : MODULES);

export const DOCS_NAV = [
  { title: 'Pengenalan', items: [
    { label: 'Mulai',            path: 'getting-started' },
    { label: 'Menjalankan Test', path: 'cara-run'        },
    { label: 'Pengguna dan Peran', path: 'pengguna'      },
    { label: 'Struktur Folder',  path: 'struktur-folder' },
  ]},
  { title: 'Membuat Test', items: [
    { label: 'Modul Script',        path: 'framework/script-generator' },
    { label: 'Import cURL & HAR',   path: 'framework/import'           },
    { label: 'Tambah BP',           path: 'framework/tambah-bp'        },
    { label: 'Tambah Channel',      path: 'framework/tambah-project'   },
  ]},
  { title: 'Scripting', items: [
    { label: 'Referensi',        path: 'framework/referensi'        },
    { label: 'Extract & Batch',  path: 'framework/extract-batch'    },
    { label: 'Variable Sources', path: 'framework/variable-sources' },
    { label: 'Auth',             path: 'framework/auth'             },
    { label: 'Menangani Transaksi Gagal', path: 'framework/transaction-fail' },
  ]},
  { title: 'Pemantauan', items: [
    { label: 'Custom Metrics', path: 'metrics'                     },
    { label: 'k6 Dashboard',   path: 'observability/k6-dashboard'  },
    { label: 'Grafana Stack',  path: 'observability/grafana'       },
  ]},
];

// Alamat lama (menu sebelum ada modul, dan #hash sebelumnya) tetap berlaku untuk bookmark.
const OLD = {
  'run/inspect': 'script', 'run/results': 'analisa', 'run/history': 'analisa', 'run/compare': 'analisa',
  tools: 'script', 'tools/scenario': 'scenario', 'tools/scripts': 'script',
};
const OLD_HASH = { run: 'run', inspect: 'script', results: 'analisa', script: 'script', scenario: 'scenario', scripts: 'script' };

export function getRoute(role) {
  const hash = window.location.hash.slice(1);
  let path;
  try { path = decodeURIComponent(window.location.pathname); } catch { path = ''; }
  path = path.replace(/^\/+|\/+$/g, '');
  const route = path === '' && hash ? (hash.startsWith('docs') ? hash : OLD_HASH[hash]) : OLD[path] ?? path;
  if (route === 'docs') return 'docs/getting-started';
  return [...modulesFor(role).map((m) => m.id), 'docs', 'pengguna'].includes(route?.split('/')[0]) ? route : 'run';
}
export const urlOf = (route) => `/${route.split('/').map(encodeURIComponent).join('/')}`;
