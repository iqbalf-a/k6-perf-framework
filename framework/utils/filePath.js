// import.meta.resolve() encodes spaces and other characters (my%20file.csv), but open() of k6
// needs the name as it is on disk.
export function filePathOf(path) {
    if (!/^file:/.test(path)) return path;
    try { return decodeURIComponent(path); } catch { return path; }
}
