// ─────────────────────────────────────────────────────────────────────────────
// Sign-in, permissions, and user management. Mounted before all other /api routes:
// after it, req.user is always set. Before any user exists, req.user = OPEN and the
// dashboard is open, as for a single user.
// ─────────────────────────────────────────────────────────────────────────────
import { Router } from 'express';
import { isLocalRequest } from '../lib/scriptFiles.js';
import { temporaryPassword } from '../lib/users.js';

const COOKIE = 'k6studio';
const OPEN = { id: null, name: null, role: 'admin', open: true };

// What a Viewer may open. Everything else is rejected, including new endpoints nobody registered here.
const VIEWER = [
  ['GET', /^\/api\/docs\//], ['GET', /^\/api\/results(\/trend|\/summary)?$/], ['GET', /^\/api\/scenarios(\/detail)?$/],
  ['GET', /^\/api\/run\/(status|live)$/], ['POST', /^\/api\/(upload|parse-path|analyze)$/],
];
const viewerMay = (method, path) => VIEWER.some(([m, re]) => m === (method === 'HEAD' ? 'GET' : method) && re.test(path));

const tokenOf = (req) => /(?:^|;\s*)k6studio=([\w-]+)/.exec(req.get('cookie') || '')?.[1];

/* onDenied(id): this person may no longer run tests. */
export function createUsersRouter({ users, presence, onDenied = () => {} }) {
  const router = Router();
  const streams = new Set();   // { res, id }: live streams to cut when access is revoked
  const revoke = (id) => { presence.leave(id); for (const s of streams) if (s.id === id) s.res.end(); };

  const setCookie = (req, res, token, maxAge) => res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: req.secure, path: '/', maxAge });
  const route = (fn) => async (req, res, next) => { try { res.json(await fn(req, res) ?? { ok: true }); } catch (err) { next(err); } };
  const enter = (req, res, { token, maxAge, user }) => { setCookie(req, res, token, maxAge); return { user, open: false }; };

  router.get('/api/me', (req, res) => {
    if (!users.enabled) return res.json({ user: OPEN, open: true, canSetup: isLocalRequest(req) });
    const user = users.whoIs(tokenOf(req));
    return res.json({ user, open: false });
  });
  router.post('/api/login', route(async (req, res) => {
    if (!users.enabled) throw Object.assign(new Error('Sign-in is not enabled.'), { status: 409 });
    return enter(req, res, await users.login(req.body || {}, req.ip));
  }));
  router.post('/api/setup', route(async (req, res) => {
    // Only from the dashboard computer: otherwise the first person on the network could take over.
    if (!isLocalRequest(req)) throw Object.assign(new Error('The first admin can only be created from the computer running the dashboard, at http://localhost.'), { status: 403 });
    const entered = await users.setup(req.body || {});
    revoke(null);   // people watching without sign-in have to sign in first
    return enter(req, res, entered);
  }));

  // ── From here on the user must be known ────────────────────────────────────
  router.use('/api', (req, res, next) => {
    if (!users.enabled) { req.user = OPEN; return next(); }
    const user = users.whoIs(tokenOf(req));
    if (!user) return res.status(401).json({ error: 'Please sign in first.' });
    req.user = user;
    const own = /^\/api\/(logout|password)$/.test(req.baseUrl + req.path);
    if (user.mustChange && !own) return res.status(403).json({ error: 'Change the temporary password first.' });
    if (user.role === 'viewer' && !own && !viewerMay(req.method, req.baseUrl + req.path)) {
      return res.status(403).json({ error: 'Your role is Viewer: you can only view tests and their results.' });
    }
    if (/^\/run\/live\/?$/i.test(req.path)) { const s = { res, id: user.id }; streams.add(s); res.on('close', () => streams.delete(s)); }
    return next();
  });

  router.post('/api/logout', route((req, res) => { users.logout(tokenOf(req)); if (req.user.id) presence.leave(req.user.id); res.clearCookie(COOKIE, { path: '/' }); }));
  router.post('/api/password', route(async (req) => ({ user: await users.changePassword(req.user.id, req.body || {}, tokenOf(req)) })));

  // ── User management (admin) ─────────────────────────────────────────────────
  router.use('/api/users', (req, res, next) => (req.user.role === 'admin' && !req.user.open ? next() : res.status(403).json({ error: 'Only admins can manage users.' })));
  router.get('/api/users', route(() => ({ users: users.list() })));
  router.post('/api/users', route(async (req) => {
    const password = temporaryPassword();
    const { username, name, role } = req.body || {};
    return { user: await users.create({ username, name, role, password }), password };
  }));
  router.post('/api/users/:id', route((req) => {
    const { name, role, active } = req.body || {};
    const user = users.update(req.params.id, { name, role, active });
    if (!user.active || user.role === 'viewer') { revoke(user.id); onDenied(user.id); }
    return { user };
  }));
  router.post('/api/users/:id/reset', route(async (req) => {
    if (req.params.id === req.user.id) throw Object.assign(new Error('For your own account, use Change password.'), { status: 400 });
    const password = temporaryPassword();
    await users.resetPassword(req.params.id, password);
    revoke(req.params.id);
    return { password };
  }));
  router.delete('/api/users/:id', route((req) => { users.remove(req.params.id); revoke(req.params.id); onDenied(req.params.id); }));
  return router;
}
