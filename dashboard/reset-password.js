// Password admin lupa? Jalankan di komputer dashboard: node dashboard/reset-password.js <username>
import path from 'path';
import { fileURLToPath } from 'url';
import { createUsers, temporaryPassword } from './lib/users.js';

const users = createUsers(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.studio', 'users.json'));
const user = users.byUsername(process.argv[2]);
if (!user) {
  console.error(process.argv[2] ? `Username "${process.argv[2]}" tidak ada.` : 'Cara pakai: node dashboard/reset-password.js <username>');
  if (users.enabled) console.error(`Yang ada: ${users.list().map((u) => u.username).join(', ')}`);
  process.exit(1);
}
const password = temporaryPassword();
await users.resetPassword(user.id, password);
users.update(user.id, { active: true });
console.log(`Password sementara ${user.username}: ${password}\nPassword baru diminta saat login.`);
