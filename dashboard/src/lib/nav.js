export const NAV = [
  { title: 'Workspace', items: [
    { id: '',        label: 'Results Dashboard' },
    { id: 'run',     label: 'Run Test'          },
    { id: 'inspect', label: 'API Inspector'     },
    { id: 'scripts', label: 'Scripts'           },
    { id: 'results', label: 'Run History'       },
  ]},
  { title: 'Generators', items: [
    { id: 'script',   label: 'Script Generator'   },
    { id: 'scenario', label: 'Scenario Generator' },
  ]},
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

const ROUTES = NAV.flatMap((g) => g.items.map((it) => it.id));

// Satu route datar dari hash. '' = Results Dashboard.
export function getRoute() {
  const h = window.location.hash.slice(1);
  if (h === 'docs') return 'docs/getting-started';
  if (h.startsWith('docs/')) return h;
  return ROUTES.includes(h) ? h : '';
}
