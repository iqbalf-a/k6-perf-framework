// Forgot the admin password? Run on the dashboard computer: node dashboard/reset-password.js <username>
import path from 'path';
import { fileURLToPath } from 'url';
import { createUsers, temporaryPassword } from './lib/users.js';

const users = createUsers(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.studio', 'users.json'));
const user = users.byUsername(process.argv[2]);
if (!user) {
  console.error(process.argv[2] ? `Username "${process.argv[2]}" does not exist.` : 'Usage: node dashboard/reset-password.js <username>');
  if (users.enabled) console.error(`Existing users: ${users.list().map((u) => u.username).join(', ')}`);
  process.exit(1);
}
const password = temporaryPassword();
await users.resetPassword(user.id, password);
users.update(user.id, { active: true });
console.log(`Temporary password for ${user.username}: ${password}\nA new password is requested at sign-in.`);
