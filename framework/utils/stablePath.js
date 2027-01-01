// Path for tags & check names: segments holding an id become {id}, so /orders/100234
// and /orders/100235 do not become two rows (and two time series).
//   id = UUID, hex ≥ 16 characters, or at least 5 digits that dominate the segment.
//   /pizza/1 and /api/v2 do not change.
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function isId(segment) {
    const digits = segment.replace(/\D/g, '').length;
    return (digits >= 5 && digits / segment.length >= 0.3) || /^[0-9a-f]{16,}$/i.test(segment) || UUID.test(segment);
}

export const stablePath = (path) => path.split('/').map(s => (isId(s) ? '{id}' : s)).join('/');
