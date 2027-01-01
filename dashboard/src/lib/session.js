/* Who is using this dashboard. Without registered users (open), everyone has full access like an
   admin. The server enforces permissions; this is only for the UI. */
import { getJson, postJson } from './api.js';
import { createStore, useStore } from './store.js';

export const ROLES = [
  ['admin',    'Admin',    'Everything a Tester can do, plus managing users and stopping anyone\'s test.'],
  ['tester',  'Tester',  'Creates scripts and scenarios, runs tests, and stops their own tests.'],
  ['viewer', 'Viewer', 'Can only view running tests and their results.'],
];
export const roleLabel = (role) => ROLES.find(([id]) => id === role)?.[1] || role;

export const session = createStore({ loaded: false, user: null, open: false, canSetup: false, error: '' });
export const useMe = () => useStore(session, (s) => s.user) || {};
export const isViewer = (user) => user.role === 'viewer';

export const loadMe = () => getJson('/api/me')
  .then((me) => session.set({ canSetup: false, ...me, loaded: true, error: '' }))
  .catch((e) => session.set({ error: e.message }));
window.addEventListener('k6:login', loadMe); // session expired, or sign-in was just enabled

/* Another account in the same tab: start from a clean page instead of the previous person's work. */
let lastId;
session.subscribe(() => {
  const { user, open } = session.get();
  if (!user || open) return;
  if (lastId && lastId !== user.id) window.location.reload();
  lastId = user.id;
});

const enter = (url) => async (body) => { const me = await postJson(url, body); session.set({ canSetup: false, ...me }); };
export const login = enter('/api/login');
export const setup = enter('/api/setup');
export const changePassword = async (body) => { const { user } = await postJson('/api/password', body); session.set({ user }); };
export async function logout() {
  await postJson('/api/logout');
  session.set({ user: null });
  window.location.assign('/');
}

/* Role or name changes made by an admin arrive with /api/run/status. */
export function syncUser(user) {
  if (user && JSON.stringify(user) !== JSON.stringify(session.get().user)) session.set({ user });
}
