// State per-VU yang sedang berjalan — safe karena k6 single-threaded per VU.
//   name         : nama transaksi aktif (dipakai api()/batch() bila `transaction` tidak di-pass)
//   onFail       : dipanggil saat ada API gagal → menghentikan transaksi
export const trxState = { name: undefined, onFail: null };

// State per-VU satu iterasi BP, diisi runScript().
//   baseUrl      : awalan untuk url relatif ('/api/login')
//   timeout      : batas tunggu tiap request, dari parameter.TIMEOUT (undefined = bawaan k6)
//   visited      : URL yang diakses selama init (untuk menyimpan cookie), atau null
//   unauthorized : ada response 401 → hasil init dianggap kedaluwarsa
export const runState = { baseUrl: '', timeout: undefined, visited: null, unauthorized: false };
