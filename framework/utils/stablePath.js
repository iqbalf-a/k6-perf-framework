// Path untuk tag & nama check: segmen berisi id diganti {id}, supaya
// /orders/100234 dan /orders/100235 tidak jadi dua baris (dan dua time series).
//   id = UUID, hex ≥ 16 karakter, atau minimal 5 digit yang mendominasi segmennya.
//   /pizza/1 dan /api/v2 tidak berubah.
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function isId(segment) {
    const digits = segment.replace(/\D/g, '').length;
    return (digits >= 5 && digits / segment.length >= 0.3) || /^[0-9a-f]{16,}$/i.test(segment) || UUID.test(segment);
}

export const stablePath = (path) => path.split('/').map(s => (isId(s) ? '{id}' : s)).join('/');
