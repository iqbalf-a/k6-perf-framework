/* Four work modules + the guide. Address = /<module>/<open file>:
       /users                        user management (admin)
       /script/<channel>             channel parameters
       /script/<channel>/<bp>        BP script       /script/<channel>/<bp>/<file>.csv   its data
       /scenario/<name>   /run/<name>   /analysis/<result name>   /docs/<page>          */
export const MODULES = [
  { id: 'script',   label: 'Scripts',   icon: 'code'  },
  { id: 'scenario', label: 'Scenarios', icon: 'load'  },
  { id: 'run',      label: 'Run',       icon: 'play'  },
  { id: 'analysis', label: 'Analysis',  icon: 'chart' },
];

/* Viewers do not change anything, so they only see the last two modules. */
export const modulesFor = (role) => (role === 'viewer' ? MODULES.slice(2) : MODULES);

export const DOCS_NAV = [
  { title: 'Introduction', items: [
    { label: 'Getting started',            path: 'getting-started' },
    { label: 'Running tests', path: 'running-tests'        },
    { label: 'Users and roles', path: 'users'      },
    { label: 'Folder structure',  path: 'folder-structure' },
  ]},
  { title: 'Creating tests', items: [
    { label: 'Scripts module',        path: 'framework/script-generator' },
    { label: 'Import cURL and HAR',   path: 'framework/import'           },
    { label: 'Add a BP',           path: 'framework/add-bp'        },
    { label: 'Add a channel',      path: 'framework/add-channel'   },
  ]},
  { title: 'Scripting', items: [
    { label: 'Reference',        path: 'framework/reference'        },
    { label: 'Extract and batch',  path: 'framework/extract-batch'    },
    { label: 'Variable sources', path: 'framework/variable-sources' },
    { label: 'Auth',             path: 'framework/auth'             },
    { label: 'Handling failed transactions', path: 'framework/transaction-fail' },
  ]},
  { title: 'Monitoring', items: [
    { label: 'Custom metrics', path: 'metrics'                     },
    { label: 'k6 dashboard',   path: 'observability/k6-dashboard'  },
    { label: 'Grafana stack',  path: 'observability/grafana'       },
  ]},
];

// Old addresses (from before the modules, earlier #hashes, and Indonesian names) still work for bookmarks.
const OLD = {
  pengguna: 'users', 'docs/cara-run': 'docs/running-tests', 'docs/pengguna': 'docs/users', 'docs/struktur-folder': 'docs/folder-structure',
  'docs/framework/tambah-bp': 'docs/framework/add-bp', 'docs/framework/tambah-project': 'docs/framework/add-channel', 'docs/framework/referensi': 'docs/framework/reference',
  'run/inspect': 'script', 'run/results': 'analysis', 'run/history': 'analysis', 'run/compare': 'analysis',
  tools: 'script', 'tools/scenario': 'scenario', 'tools/scripts': 'script',
};
const OLD_HASH = { run: 'run', inspect: 'script', results: 'analysis', script: 'script', scenario: 'scenario', scripts: 'script' };

export function getRoute(role) {
  const hash = window.location.hash.slice(1);
  let path;
  try { path = decodeURIComponent(window.location.pathname); } catch { path = ''; }
  path = path.replace(/^\/+|\/+$/g, '');
  const route = path === '' && hash ? (hash.startsWith('docs') ? hash : OLD_HASH[hash]) : OLD[path] ?? path.replace(/^analisa(?=\/|$)/, 'analysis');
  if (route === 'docs') return 'docs/getting-started';
  return [...modulesFor(role).map((m) => m.id), 'docs', 'users'].includes(route?.split('/')[0]) ? route : 'run';
}
export const urlOf = (route) => `/${route.split('/').map(encodeURIComponent).join('/')}`;
