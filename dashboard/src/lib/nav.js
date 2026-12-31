/* Tiga halaman terpisah, masing-masing dengan alamat & menu sendiri. id = path URL. */
export const AREAS = [
  { id: 'run', label: 'Run', title: 'Eksekusi k6', items: [
    { id: 'run',         label: 'Run Test'      },
    { id: 'run/inspect', label: 'API Inspector' },
    { id: 'run/results', label: 'Results'       },
    { id: 'run/history', label: 'Run History'   },
    { id: 'run/compare', label: 'Bandingkan'    },
  ]},
  { id: 'tools', label: 'Tools', title: 'Tools', items: [
    { id: 'tools',          label: 'Script Generator'   },
    { id: 'tools/scenario', label: 'Scenario Generator' },
    { id: 'tools/scripts',  label: 'Scripts'            },
  ]},
  { id: 'docs', label: 'Guide', title: 'Dokumentasi' }, // menunya: DOCS_NAV
];

export const DOCS_NAV = [
  { title: 'Pengenalan', items: [
    { label: 'Getting Started', path: 'getting-started' },
    { label: 'Menjalankan Test', path: 'cara-run'       },
    { label: 'Struktur Folder', path: 'struktur-folder' },
  ]},
  { title: 'Framework Guide', items: [
    { label: 'Tambah BP',        path: 'framework/tambah-bp'        },
    { label: 'Tambah Project',   path: 'framework/tambah-project'   },
    { label: 'Script Generator', path: 'framework/script-generator' },
    { label: 'Import cURL & HAR', path: 'framework/import'          },
    { label: 'Referensi Scripting', path: 'framework/referensi'     },
    { label: 'Extract & Batch',  path: 'framework/extract-batch'    },
    { label: 'Variable Sources', path: 'framework/variable-sources' },
    { label: 'Auth',             path: 'framework/auth'             },
    { label: 'Menangani Transaksi Gagal', path: 'framework/transaction-fail' },
  ]},
  { title: 'Metrics & Tags', items: [
    { label: 'Custom Metrics', path: 'metrics' },
  ]},
  { title: 'Observability', items: [
    { label: 'k6 Dashboard', path: 'observability/k6-dashboard' },
    { label: 'Grafana Stack', path: 'observability/grafana'     },
  ]},
];

const ROUTES = AREAS.flatMap((a) => (a.items || []).map((it) => it.id));
export const areaOf = (route) => AREAS.find((a) => a.id === route.split('/')[0]);

// Alamat lama (#script, #docs/…) tetap berlaku untuk bookmark.
const OLD = { run: 'run', inspect: 'run/inspect', results: 'run/history', script: 'tools', scenario: 'tools/scenario', scripts: 'tools/scripts' };

export function getRoute() {
  const hash = window.location.hash.slice(1);
  const path = window.location.pathname.replace(/^\/+|\/+$/g, '');
  const route = path === '' && hash ? (hash.startsWith('docs') ? hash : OLD[hash]) : path;
  if (route === 'docs') return 'docs/getting-started';
  if (route?.startsWith('docs/')) return route;
  return ROUTES.includes(route) ? route : 'run';
}
