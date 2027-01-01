// ─────────────────────────────────────────────────────────────────────────────
// Users & sign-in sessions, stored in one JSON file (.studio/users.json).
// No users yet = sign-in is off: the dashboard is open, as for a single user.
// Passwords are stored as scrypt + salt; only the hash of a session token is stored.
// ─────────────────────────────────────────────────────────────────────────────
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'crypto';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';

export const ROLES = ['admin', 'tester', 'viewer'];
const OLD_ROLES = { penguji: 'tester', pemantau: 'viewer' };   // names used by earlier versions
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_FAILS = 5, LOCK_MS = 60_000;

const derive = promisify(scrypt);
const fail = (status, message) => Object.assign(new Error(message), { status });
const hashToken = (token) => createHash('sha256').update(token).digest('hex');
async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return { salt, hash: (await derive(password.normalize('NFC'), salt, 64)).toString('hex') };
}
const NOBODY = { salt: 'x', hash: '00'.repeat(64) }; // a wrong username takes as long as a wrong password
const matches = async (password, { salt, hash }) => timingSafeEqual(await derive(password.normalize('NFC'), salt, 64), Buffer.from(hash, 'hex'));

// Without easily confused characters (l, 1, O, 0): temporary passwords are often read aloud.
export const temporaryPassword = () => Array.from(randomBytes(12), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('').replace(/(.{4})(?=.)/g, '$1-');

function checkPassword(value) {
  if (typeof value !== 'string' || value.length < 8) throw fail(400, 'The password must be at least 8 characters.');
  if (value.length > 200) throw fail(400, 'The password is too long.');
  return value;
}
const checkName = (value) => {
  const name = String(value ?? '').trim().replace(/\s+/g, ' ');
  if (!name || name.length > 60) throw fail(400, 'A name is required, up to 60 characters.');
  return name;
};
const checkRole = (value) => { if (!ROLES.includes(value)) throw fail(400, 'Unknown role.'); return value; };

export function createUsers(file, { now = Date.now } = {}) {
  let users = [], sessions = [], readAt = -1;
  const fails = new Map();   // "ip|username" → { count, until }

  const mtime = () => fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0;
  // A damaged file must not count as "no users yet": that would open the dashboard to everyone.
  function read() {
    readAt = mtime();
    if (!readAt) { users = []; sessions = []; return; }
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Array.isArray(data.users)) throw new Error(`${file} does not contain a user list.`);
    users = data.users.map((u) => ({ ...u, role: OLD_ROLES[u.role] ?? u.role })); sessions = data.sessions || [];
  }
  function write() {
    sessions = sessions.filter((s) => s.expires > now());
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = `${file}.tmp`;
    fs.writeFileSync(temp, JSON.stringify({ users, sessions }, null, 2), { mode: 0o600 });
    fs.renameSync(temp, file);
    readAt = mtime();
  }
  const refresh = () => { if (mtime() !== readAt) read(); };   // changed by reset-password.js from another process
  read();

  const byId = (id) => { const u = users.find((x) => x.id === id); if (!u) throw fail(404, 'User not found.'); return u; };
  const byUsername = (name) => users.find((u) => u.username === String(name ?? '').trim().toLowerCase());
  const publicOf = ({ id, username, name, role, active, mustChange, lastLogin }) => ({ id, username, name, role, active, mustChange, lastLogin: lastLogin ?? null });
  const dropSessions = (id, except) => { sessions = sessions.filter((s) => s.userId !== id || s.hash === except); };
  // Without an admin, nobody could manage users anymore.
  const keepAnAdmin = (id) => {
    if (!users.some((u) => u.id !== id && u.role === 'admin' && u.active)) throw fail(400, 'There must be at least one active admin.');
  };

  async function create({ username, name, role, password, mustChange = true }) {
    const login = String(username ?? '').trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9._-]{1,31}$/.test(login)) throw fail(400, 'Usernames must be 2 to 32 characters: letters, digits, periods, _ and -.');
    const user = { id: randomUUID(), username: login, name: checkName(name), role: checkRole(role), active: true, mustChange, ...await hashPassword(checkPassword(password)) };
    if (byUsername(login)) throw fail(409, `The username ${login} is already taken.`);
    users.push(user); write();
    return publicOf(user);
  }
  function openSession(user) {
    const token = randomBytes(32).toString('base64url');
    sessions.push({ hash: hashToken(token), userId: user.id, expires: now() + SESSION_MS });
    user.lastLogin = now();
    write();
    return { token, maxAge: SESSION_MS, user: publicOf(user) };
  }

  return {
    get enabled() { refresh(); return users.length > 0; },
    list: () => users.map(publicOf),

    /* The first admin: from now on everyone has to sign in. */
    async setup(input) {
      if (users.length) throw fail(409, 'Sign-in is already enabled.');
      const created = await create({ ...input, role: 'admin', mustChange: false });
      if (users.length > 1) { users = users.filter((u) => u.id !== created.id); write(); throw fail(409, 'Sign-in is already enabled.'); } // two simultaneous requests
      return openSession(byId(created.id));
    },
    async login({ username, password }, ip) {
      refresh();
      const key = `${ip}|${String(username ?? '').trim().toLowerCase().slice(0, 40)}`, f = fails.get(key);
      if (f?.until > now()) throw fail(429, `Too many attempts. Try again in ${Math.ceil((f.until - now()) / 1000)} seconds.`);
      // Counted before the password is checked, so simultaneous attempts count as well.
      const count = (f && !f.until ? f.count : 0) + 1;
      if (fails.size > 5000) fails.clear();
      fails.set(key, { count, until: count >= MAX_FAILS ? now() + LOCK_MS : 0 });
      const user = byUsername(username);
      const ok = await matches(String(password ?? '').slice(0, 200), user || NOBODY);
      if (!user || !ok) throw fail(401, 'Incorrect username or password.');
      fails.delete(key);
      if (!user.active) throw fail(403, 'This account is disabled. Contact your admin.');
      return openSession(user);
    },
    /* Cookie token → user, or null. */
    whoIs(token) {
      refresh();
      if (!token) return null;
      const hash = hashToken(token), s = sessions.find((x) => x.hash === hash && x.expires > now());
      const user = s && users.find((u) => u.id === s.userId && u.active);
      return user ? publicOf(user) : null;
    },
    logout(token) { const hash = hashToken(token || ''); sessions = sessions.filter((s) => s.hash !== hash); write(); },

    create,
    update(id, { name, role, active }) {
      const user = byId(id), next = { ...user };
      if (name !== undefined) next.name = checkName(name);
      if (role !== undefined) next.role = checkRole(role);
      if (active !== undefined) next.active = active === true;
      if (user.role === 'admin' && user.active && (next.role !== 'admin' || !next.active)) keepAnAdmin(id);
      Object.assign(user, next);
      if (!user.active) dropSessions(id);
      write();
      return publicOf(user);
    },
    remove(id) {
      const user = byId(id);
      if (user.role === 'admin' && user.active) keepAnAdmin(id);
      users = users.filter((u) => u !== user); dropSessions(id); write();
    },
    /* An admin issues a temporary password: all of that person's sessions are closed. */
    async resetPassword(id, password) {
      const hashed = await hashPassword(checkPassword(password));
      Object.assign(byId(id), hashed, { mustChange: true });
      dropSessions(id); write();
    },
    async changePassword(id, { current, password }, token) {
      const user = byId(id);
      if (!await matches(String(current ?? '').slice(0, 200), user)) throw fail(400, 'The current password is incorrect.');
      if (password === current) throw fail(400, 'The new password must be different from the current one.');
      Object.assign(user, await hashPassword(checkPassword(password)), { mustChange: false });
      dropSessions(id, hashToken(token)); write();   // sessions on other devices are closed
      return publicOf(user);
    },
    byUsername: (name) => { const u = byUsername(name); return u ? publicOf(u) : null; },
  };
}
