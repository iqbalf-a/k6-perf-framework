/* Runs at a set time (lib/scheduledRuns.js on the server). Times are those of the dashboard
   computer, written as '2027-01-31T22:30'. */
export const DAYS = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [0, 'Sun']];
const pad = (n) => String(n).padStart(2, '0');
export const dateText = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/* Time difference between the dashboard computer and this browser, in quarter hours (as minutes). */
export const offsetOf = (clock) => (clock ? Math.round((new Date(clock).getTime() - Date.now()) / 900_000) * 15 || 0 : 0);

/* "Today 22:30" / "Tomorrow 02:00" / "Mon, 4 Jan 02:00". now = time at the dashboard computer */
export function whenText(at, now) {
  const d = new Date(at), day = (n) => dateText(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n)), date = at.slice(0, 10);
  const name = { [day(-1)]: 'Yesterday', [day(0)]: 'Today', [day(1)]: 'Tomorrow' }[date] || d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  return `${name} ${at.slice(11, 16)}`;
}
/* "Every day" / "Weekdays" / "Mon, Wed"; once = '' */
export function repeatText({ days }) {
  if (!days) return '';
  if (days.length === 7) return 'Every day';
  if (days.length === 5 && !days.includes(0) && !days.includes(6)) return 'Weekdays';
  return DAYS.filter(([d]) => days.includes(d)).map(([, name]) => name).join(', ');
}
