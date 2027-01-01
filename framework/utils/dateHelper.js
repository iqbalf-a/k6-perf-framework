// ─────────────────────────────────────────────────────────────────────────────
// Free-form date & time format: tokens are replaced by their values, other text is written as is.
//   YYYY YY      year             HH      hour (00-23)
//   MMMM MMM MM  month            mm      minute
//   DD           day              ss SSS  second, millisecond
// Upper/lower case may be mixed up: MM after an hour or before seconds is read as minutes,
// so uniqHHMMSS → uniq070957. Text that happens to contain a token is written inside
// [ ], e.g. [ADD]-YYYY → ADD-2026.
// ─────────────────────────────────────────────────────────────────────────────
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
// A new regex on every use: in k6, matchAll on the same /g regex starts at its last position.
const token  = () => /\[([^\]]*)\]|YYYY|yyyy|YY|yy|MMMM|MMM|MM|DD|dd|HH|hh|mm|(?:SS|ss)SSS|SSS|SS|ss/g;
const pad    = (n, size = 2) => String(n).padStart(size, '0');

const day = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const NAMED = {
    START_OF_DAY    : (d) => `${day(d)}T00:00:00`,
    END_OF_DAY      : (d) => `${day(d)}T23:59:59`,
    START_OF_DAY_TZ : (d) => `${day(d)}T00:00:00+07:00`,
    END_OF_DAY_TZ   : (d) => `${day(d)}T23:59:59+07:00`,
    EPOCH           : (d) => String(Math.floor(d.getTime() / 1000)),   // seconds since 1970
    EPOCH_MS        : (d) => String(d.getTime()),
};

// Does this format contain a date/time part?
export const isDateFormat = (format) => Boolean(NAMED[format]) || [...String(format).matchAll(token())].some((m) => m[1] === undefined);

export function formatDate(date, format) {
    const d = new Date(date);
    if (!isDateFormat(format)) {
        console.warn(`[dateHelper] Format "${format}" contains no date or time. Using YYYY/MM/DD.`);
        return formatDate(d, 'YYYY/MM/DD');
    }
    if (NAMED[format]) return NAMED[format](d);

    const tokens = [...format.matchAll(token())].filter((m) => m[1] === undefined).map((m) => ({ at: m.index, text: m[0] }));
    return format.replace(token(), (part, literal, at) => {
        if (literal !== undefined) return literal;
        const i = tokens.findIndex((t) => t.at === at);
        switch (part) {
            case 'YYYY': case 'yyyy': return d.getFullYear();
            case 'YY':   case 'yy':   return String(d.getFullYear()).slice(-2);
            case 'MMMM': return MONTHS[d.getMonth()];
            case 'MMM':  return MONTHS[d.getMonth()].slice(0, 3);
            case 'MM':   return /^h/i.test(tokens[i - 1]?.text) || /^s/i.test(tokens[i + 1]?.text) ? pad(d.getMinutes()) : pad(d.getMonth() + 1);
            case 'mm':   return pad(d.getMinutes());
            case 'DD':   case 'dd':   return pad(d.getDate());
            case 'HH':   case 'hh':   return pad(d.getHours());
            case 'SSS':  return pad(d.getMilliseconds(), 3);
            default:     return pad(d.getSeconds()) + (part.length > 2 ? pad(d.getMilliseconds(), 3) : '');
        }
    });
}

// Shift a date. Months & years do not overflow: 31 Jan + 1 month = 28/29 Feb.
const MS = { second: 1000, minute: 60000, hour: 3600000 };
export const DATE_UNITS = ['second', 'minute', 'hour', 'day', 'month', 'year'];
export function moveDate(date, amount, unit) {
    const d = new Date(date);
    if (MS[unit]) return new Date(d.getTime() + amount * MS[unit]);
    if (unit === 'day') { d.setDate(d.getDate() + amount); return d; }
    const keep = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + amount * (unit === 'year' ? 12 : 1));
    d.setDate(Math.min(keep, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    return d;
}

function shiftDate(offsetDays = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    return d;
}

export const today        = (fmt = 'YYYY/MM/DD') => formatDate(new Date(), fmt);
export const todaySTR     = (fmt = 'DD MMM YYYY') => formatDate(new Date(), fmt);
export const yesterday    = (fmt = 'YYYY/MM/DD') => formatDate(shiftDate(-1), fmt);
export const yesterdaySTR = (fmt = 'DD MMM YYYY') => formatDate(shiftDate(-1), fmt);
export const monthBefore  = (fmt = 'YYYY/MM/DD') => formatDate(shiftDate(-30), fmt);
export const yearBefore   = (fmt = 'YYYY/MM/DD') => formatDate(shiftDate(-365), fmt);
export const month        = (fmt = 'MM')          => formatDate(new Date(), fmt);
export const year         = (fmt = 'YYYY')        => formatDate(new Date(), fmt);
export const daysAgo      = (n, fmt = 'YYYY/MM/DD') => formatDate(shiftDate(-n), fmt);
export const daysAhead    = (n, fmt = 'YYYY/MM/DD') => formatDate(shiftDate(n), fmt);
export const customDate   = (date, fmt = 'YYYY/MM/DD') => formatDate(date, fmt);

export function startOfYear(fmt = 'YYYY/MM/DD')  { const d = new Date(); d.setMonth(0);  d.setDate(1);  return formatDate(d, fmt); }
export function endOfYear(fmt = 'YYYY/MM/DD')    { const d = new Date(); d.setMonth(11); d.setDate(31); return formatDate(d, fmt); }
export function startOfMonth(fmt = 'YYYY/MM/DD') { const d = new Date(); d.setDate(1);                  return formatDate(d, fmt); }
export function endOfMonth(fmt = 'YYYY/MM/DD')   { const n = new Date(); return formatDate(new Date(n.getFullYear(), n.getMonth() + 1, 0), fmt); } // day 0 of the next month
