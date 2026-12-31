// Per-VU state transaksi yang sedang berjalan — safe karena k6 single-threaded per VU.
//   name   : nama transaksi aktif (dipakai api()/batch() bila `transaction` tidak di-pass)
//   onFail : dipanggil saat ada API gagal → menghentikan transaksi
export const trxState = { name: undefined, onFail: null };
