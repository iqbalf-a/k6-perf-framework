// Selisih dua keadaan session: { vars: yang baru/berubah, gone: yang hilang }. Fungsi murni.
// last (Map nama → JSON) diperbarui di tempat.
const MAX = 2000; // nilai panjang dipotong supaya baris log uji tetap wajar

export function trackChanges(last, session, skip = ['channel']) {
    const vars = {}, gone = [];
    for (const [name, value] of Object.entries(session)) {
        if (skip.includes(name) || value === undefined || typeof value === 'function') continue;
        const json = JSON.stringify(value);
        if (last.get(name) === json) continue;
        last.set(name, json);
        vars[name] = json.length > MAX ? `${(typeof value === 'string' ? value : json).slice(0, MAX)}…` : value;
    }
    for (const name of [...last.keys()]) {
        if (session[name] === undefined) { last.delete(name); gone.push(name); }
    }
    return { vars, gone };
}
