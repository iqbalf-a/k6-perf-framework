// Running state per VU: safe because k6 is single-threaded per VU.
//   name         : active transaction name (used by api()/batch() when `transaction` is not passed)
//   onFail       : called when an API fails → stops the transaction
export const trxState = { name: undefined, onFail: null };

// Per-VU state of one BP iteration, set by runScript().
//   baseUrl      : prefix for relative urls ('/api/login')
//   timeout      : timeout of each request, from parameter.TIMEOUT (undefined = k6 default)
//   visited      : URLs visited during init (to store cookies), or null
//   unauthorized : a 401 response was received → the init result is considered expired
export const runState = { baseUrl: '', timeout: undefined, visited: null, unauthorized: false };
