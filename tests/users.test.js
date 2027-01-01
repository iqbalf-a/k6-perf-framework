// Accounts, sign-in sessions, and the list of people online in the dashboard.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createPresence } from '../dashboard/lib/presence.js';
import { createUsers, temporaryPassword } from '../dashboard/lib/users.js';

function fresh() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'k6users_'));
    const clock = { t: 1_800_000_000_000 };
    const file = path.join(dir, '.studio', 'users.json');
    return { file, clock, users: createUsers(file, { now: () => clock.t }) };
}
const ADMIN = { username: 'Ian', name: 'Ian', password: 'very-secret' };

test('users: the first admin turns on sign-in and can only be created once', async () => {
    const { users, file } = fresh();
    assert.equal(users.enabled, false);
    const { token, user } = await users.setup(ADMIN);
    assert.equal(users.enabled, true);
    assert.deepEqual([user.username, user.role, user.mustChange], ['ian', 'admin', false]);
    assert.equal(users.whoIs(token).name, 'Ian');
    await assert.rejects(users.setup({ ...ADMIN, username: 'other' }), { status: 409 });
    const saved = fs.readFileSync(file, 'utf8');
    assert.ok(!saved.includes(ADMIN.password) && !saved.includes(token), 'passwords & tokens are never stored as is');
});

test('users: two first admins created at the same time do not both succeed', async () => {
    const { users } = fresh();
    const done = await Promise.allSettled([users.setup(ADMIN), users.setup({ ...ADMIN, username: 'other' })]);
    assert.equal(done.filter((d) => d.status === 'fulfilled').length, 1);
    assert.equal(users.list().length, 1);
});

test('users: sign-in, attempt limit, and inactive accounts', async () => {
    const { users, clock } = fresh();
    await users.setup(ADMIN);
    const budi = await users.create({ username: 'budi', name: 'Budi', role: 'tester', password: 'temporary1' });
    const login = (password, username = 'budi', ip = '10.0.0.2') => users.login({ username, password }, ip);

    assert.equal((await login('temporary1', ' BUDI ')).user.mustChange, true);
    await assert.rejects(login('wrong', 'nobody'), { status: 401, message: 'Incorrect username or password.' });
    for (let i = 0; i < 5; i++) await assert.rejects(login('wrong'), { status: 401 });
    await assert.rejects(login('temporary1'), { status: 429 });
    assert.ok(await login('temporary1', 'budi', '10.0.0.3'), 'other computers are not locked out');
    clock.t += 61_000;
    const { token } = await login('temporary1');

    users.update(budi.id, { active: false });
    assert.equal(users.whoIs(token), null);
    await assert.rejects(login('temporary1'), { status: 403 });
});

test('users: changing & resetting a password closes other sessions', async () => {
    const { users, clock } = fresh();
    const a = await users.setup(ADMIN), b = await users.login(ADMIN, 'x');
    await assert.rejects(users.changePassword(a.user.id, { current: 'wrong', password: 'new-password' }, a.token), { status: 400 });
    await users.changePassword(a.user.id, { current: ADMIN.password, password: 'new-password' }, a.token);
    assert.ok(users.whoIs(a.token));
    assert.equal(users.whoIs(b.token), null);
    await users.resetPassword(a.user.id, temporaryPassword());
    assert.equal(users.whoIs(a.token), null);

    const c = await fresh().users.setup(ADMIN);
    clock.t += 8 * 24 * 3600 * 1000;
    assert.equal(users.whoIs(c.token), null);
});

test('users: one active admin always remains', async () => {
    const { users } = fresh();
    const { user } = await users.setup(ADMIN);
    for (const act of [() => users.update(user.id, { role: 'tester' }), () => users.update(user.id, { active: false }), () => users.remove(user.id)]) {
        assert.throws(act, /at least one active admin/);
    }
    assert.equal(users.list()[0].role, 'admin');
    await users.create({ username: 'two', name: 'Two', role: 'admin', password: 'temporary1' });
    users.remove(user.id);
    assert.deepEqual(users.list().map((u) => u.username), ['two']);
});

test('users: invalid fields are rejected', async () => {
    const { users } = fresh();
    await users.setup(ADMIN);
    const ok = { username: 'sari', name: 'Sari', role: 'viewer', password: 'temporary1' };
    for (const bad of [{ username: 'a b' }, { username: 'ian' }, { name: ' ' }, { role: 'root' }, { password: 'short' }]) {
        await assert.rejects(users.create({ ...ok, ...bad }), (e) => [400, 409].includes(e.status));
    }
});

test('users: role names from earlier versions are still understood', async () => {
    const { users, file } = fresh();
    await users.setup(ADMIN);
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const role of ['penguji', 'pemantau']) data.users.push({ ...data.users[0], id: role, username: role, role });
    fs.writeFileSync(file, JSON.stringify(data));
    assert.deepEqual(createUsers(file).list().map((u) => u.role).sort(), ['admin', 'tester', 'viewer']);
});

test('users: kept after the server restarts; a damaged file does not open the dashboard', async () => {
    const { users, file } = fresh();
    const { token } = await users.setup(ADMIN);
    const again = createUsers(file, { now: () => 1_800_000_000_000 });
    assert.equal(again.whoIs(token).username, 'ian');
    // reset-password.js changes the file from another process
    await again.resetPassword(again.byUsername('ian').id, 'from-terminal');
    fs.utimesSync(file, new Date(), new Date(Date.now() + 5000));
    assert.ok(await users.login({ username: 'ian', password: 'from-terminal' }, 'x'));
    assert.equal(users.whoIs(token), null);
    fs.writeFileSync(file, '{ broken');
    assert.throws(() => createUsers(file));
});

test('presence: per person, not per tab, and gone when it stops reporting', () => {
    let t = 0;
    const p = createPresence(() => t);
    const budi = { id: '1', name: 'Budi', role: 'tester' };
    p.seen('a', budi, 'run/x'); p.seen('b', budi, 'script/y'); p.seen('c', { id: '2', name: 'Ani', role: 'admin' }, '');
    assert.deepEqual(p.list().map((u) => [u.name, u.at]), [['Ani', []], ['Budi', ['run/x', 'script/y']]]);
    t = 90_000; p.seen('a', budi, 'run/x');
    t = 120_000;
    assert.deepEqual(p.list().map((u) => [u.name, u.at]), [['Budi', ['run/x']]]);
    p.leave('1');
    assert.deepEqual(p.list(), []);
});
