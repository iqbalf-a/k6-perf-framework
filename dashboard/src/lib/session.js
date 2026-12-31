/* Siapa yang memakai dashboard ini. Tanpa pengguna terdaftar (open), semua orang berhak
   penuh seperti admin. Server yang menegakkan haknya; di sini hanya untuk tampilan. */
import { getJson, postJson } from './api.js';
import { createStore, useStore } from './store.js';

export const ROLES = [
  ['admin',    'Admin',    'Semua hak Penguji, mengatur pengguna, dan menghentikan test siapa pun.'],
  ['penguji',  'Penguji',  'Membuat script dan scenario, menjalankan test, dan menghentikan test miliknya.'],
  ['pemantau', 'Pemantau', 'Hanya melihat test yang berjalan dan hasilnya.'],
];
export const roleLabel = (role) => ROLES.find(([id]) => id === role)?.[1] || role;

export const session = createStore({ loaded: false, user: null, open: false, canSetup: false, error: '' });
export const useMe = () => useStore(session, (s) => s.user) || {};
export const isViewer = (user) => user.role === 'pemantau';

export const loadMe = () => getJson('/api/me')
  .then((me) => session.set({ canSetup: false, ...me, loaded: true, error: '' }))
  .catch((e) => session.set({ error: e.message }));
window.addEventListener('k6:login', loadMe); // sesi berakhir, atau login baru saja diaktifkan

/* Akun lain di tab yang sama: mulai dari halaman bersih, bukan melanjutkan isian orang sebelumnya. */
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

/* Perubahan peran atau nama oleh admin terbawa di jawaban /api/run/status. */
export function syncUser(user) {
  if (user && JSON.stringify(user) !== JSON.stringify(session.get().user)) session.set({ user });
}
