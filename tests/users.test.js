// Akun, sesi login, dan daftar orang yang online di dashboard.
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
const ADMIN = { username: 'Ian', name: 'Ian', password: 'rahasia-banget' };

test('users: admin pertama mengaktifkan login dan hanya bisa sekali', async () => {
    const { users, file } = fresh();
    assert.equal(users.enabled, false);
    const { token, user } = await users.setup(ADMIN);
    assert.equal(users.enabled, true);
    assert.deepEqual([user.username, user.role, user.mustChange], ['ian', 'admin', false]);
    assert.equal(users.whoIs(token).name, 'Ian');
    await assert.rejects(users.setup({ ...ADMIN, username: 'lain' }), { status: 409 });
    const saved = fs.readFileSync(file, 'utf8');
    assert.ok(!saved.includes(ADMIN.password) && !saved.includes(token), 'password & token tidak tersimpan apa adanya');
});

test('users: dua admin pertama yang dibuat bersamaan tidak lolos dua-duanya', async () => {
    const { users } = fresh();
    const done = await Promise.allSettled([users.setup(ADMIN), users.setup({ ...ADMIN, username: 'lain' })]);
    assert.equal(done.filter((d) => d.status === 'fulfilled').length, 1);
    assert.equal(users.list().length, 1);
});

test('users: login, batas percobaan, dan akun nonaktif', async () => {
    const { users, clock } = fresh();
    await users.setup(ADMIN);
    const budi = await users.create({ username: 'budi', name: 'Budi', role: 'penguji', password: 'sementara1' });
    const login = (password, username = 'budi', ip = '10.0.0.2') => users.login({ username, password }, ip);

    assert.equal((await login('sementara1', ' BUDI ')).user.mustChange, true);
    await assert.rejects(login('salah', 'tidakada'), { status: 401, message: 'Username atau password salah.' });
    for (let i = 0; i < 5; i++) await assert.rejects(login('salah'), { status: 401 });
    await assert.rejects(login('sementara1'), { status: 429 });
    assert.ok(await login('sementara1', 'budi', '10.0.0.3'), 'komputer lain tidak ikut terkunci');
    clock.t += 61_000;
    const { token } = await login('sementara1');

    users.update(budi.id, { active: false });
    assert.equal(users.whoIs(token), null);
    await assert.rejects(login('sementara1'), { status: 403 });
});

test('users: ganti & reset password menutup sesi lain', async () => {
    const { users, clock } = fresh();
    const a = await users.setup(ADMIN), b = await users.login(ADMIN, 'x');
    await assert.rejects(users.changePassword(a.user.id, { current: 'salah', password: 'password-baru' }, a.token), { status: 400 });
    await users.changePassword(a.user.id, { current: ADMIN.password, password: 'password-baru' }, a.token);
    assert.ok(users.whoIs(a.token));
    assert.equal(users.whoIs(b.token), null);
    await users.resetPassword(a.user.id, temporaryPassword());
    assert.equal(users.whoIs(a.token), null);

    const c = await fresh().users.setup(ADMIN);
    clock.t += 8 * 24 * 3600 * 1000;
    assert.equal(users.whoIs(c.token), null);
});

test('users: selalu tersisa satu admin aktif', async () => {
    const { users } = fresh();
    const { user } = await users.setup(ADMIN);
    for (const act of [() => users.update(user.id, { role: 'penguji' }), () => users.update(user.id, { active: false }), () => users.remove(user.id)]) {
        assert.throws(act, /minimal satu admin/);
    }
    assert.equal(users.list()[0].role, 'admin');
    await users.create({ username: 'dua', name: 'Dua', role: 'admin', password: 'sementara1' });
    users.remove(user.id);
    assert.deepEqual(users.list().map((u) => u.username), ['dua']);
});

test('users: isian yang salah ditolak', async () => {
    const { users } = fresh();
    await users.setup(ADMIN);
    const ok = { username: 'sari', name: 'Sari', role: 'pemantau', password: 'sementara1' };
    for (const bad of [{ username: 'a b' }, { username: 'ian' }, { name: ' ' }, { role: 'root' }, { password: 'pendek' }]) {
        await assert.rejects(users.create({ ...ok, ...bad }), (e) => [400, 409].includes(e.status));
    }
});

test('users: tetap ada setelah server dimulai ulang; file rusak tidak membuka dashboard', async () => {
    const { users, file } = fresh();
    const { token } = await users.setup(ADMIN);
    const again = createUsers(file, { now: () => 1_800_000_000_000 });
    assert.equal(again.whoIs(token).username, 'ian');
    // reset-password.js mengubah file dari proses lain
    await again.resetPassword(again.byUsername('ian').id, 'dari-terminal');
    fs.utimesSync(file, new Date(), new Date(Date.now() + 5000));
    assert.ok(await users.login({ username: 'ian', password: 'dari-terminal' }, 'x'));
    assert.equal(users.whoIs(token), null);
    fs.writeFileSync(file, '{ rusak');
    assert.throws(() => createUsers(file));
});

test('presence: per orang, bukan per tab, dan hilang bila tidak melapor', () => {
    let t = 0;
    const p = createPresence(() => t);
    const budi = { id: '1', name: 'Budi', role: 'penguji' };
    p.seen('a', budi, 'run/x'); p.seen('b', budi, 'script/y'); p.seen('c', { id: '2', name: 'Ani', role: 'admin' }, '');
    assert.deepEqual(p.list().map((u) => [u.name, u.at]), [['Ani', []], ['Budi', ['run/x', 'script/y']]]);
    t = 90_000; p.seen('a', budi, 'run/x');
    t = 120_000;
    assert.deepEqual(p.list().map((u) => [u.name, u.at]), [['Budi', ['run/x']]]);
    p.leave('1');
    assert.deepEqual(p.list(), []);
});
