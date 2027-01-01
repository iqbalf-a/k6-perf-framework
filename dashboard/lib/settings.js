// Settings made in the dashboard, stored in .studio/settings.json: { results, notifications }.
// The file is not committed: a webhook address lets anyone who has it post messages.
import fs from 'fs';
import path from 'path';

export function createSettings(file) {
  let data = {};
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* none yet */ }
  return {
    get: (key) => data[key] || {},
    set(key, value) {
      const next = { ...data, [key]: value }, temp = `${file}.tmp`;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(temp, JSON.stringify(next, null, 2));
      fs.renameSync(temp, file);
      data = next;
    },
  };
}
