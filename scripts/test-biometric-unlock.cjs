const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load(file, imports = {}, context = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText,
    { exports, require: name => imports[name], process: { env: {} }, Error, setTimeout, clearTimeout, ...context });
  return exports;
}
class ApiError extends Error { constructor(message, status) { super(message); this.status = status; } }
(async () => {
  const deadline = load('src/auth/auth-deadline.ts', { '../api/client': { ApiError } });
  let invalidated = 0;
  await assert.rejects(deadline.withAuthDeadline(() => new Promise(() => {}), () => invalidated++, 5), e => e.status === 408);
  assert.equal(invalidated, 1);
  assert.equal(await deadline.withAuthDeadline(async () => true, () => invalidated++, 50), true);
  assert.equal(deadline.isAuthRejection(new ApiError('network', 408)), false);
  assert.equal(deadline.isAuthRejection(new ApiError('invalid', 401)), true);
  let status = 408, clearCalls = 0, refreshHandler, provider, delayedResolve;
  const states = [], effects = [];
  const authClient = { ApiError,
    apiFetch: async () => { if (status === 0) return new Promise(resolve => { delayedResolve = resolve; }); throw new ApiError('Transient access error', status); },
    setRefreshHandler: callback => { refreshHandler = callback; }, setUnauthorizedHandler() {},
  };
  const auth = load('src/auth/auth-context.tsx', {
    react: { createContext: () => ({ Provider: 'provider' }), useContext() {}, useMemo: fn => fn(), useRef: value => ({ current: value }),
      useState: value => { const index = states.length; states.push(value); return [value, next => { states[index] = next; }]; }, useEffect: fn => effects.push(fn) },
    'react/jsx-runtime': { jsx: (_, props) => { provider = props.value; return null; } },
    '../api/client': authClient, './auth-deadline': { ...deadline, withAuthDeadline: (op, expire) => deadline.withAuthDeadline(op, expire, 10) },
    './biometrics': { isBiometricAvailable: async () => true, authenticateBiometric: async () => true },
    './token-store': { getToken: async () => 'access', getRefreshToken: async () => 'refresh', getBiometricEnabled: async () => true,
      clearToken: async () => { clearCalls++; }, saveAccessToken: async () => {}, saveRefreshToken: async () => {} },
  });
  auth.AuthProvider({ children: null }); effects[0](); effects[1]();
  await new Promise(resolve => setImmediate(resolve)); assert.equal(states[0], 'locked');
  await assert.rejects(refreshHandler(), e => e.status === 408);
  assert.equal(clearCalls, 0); assert.equal(states[0], 'locked');
  await assert.rejects(provider.unlock(), e => e.status === 408);
  assert.equal(clearCalls, 0); assert.equal(states[0], 'locked');
  status = 0;
  await assert.rejects(provider.unlock(), e => e.status === 408);
  delayedResolve({ id: '1', username: 'test', role: 'Admin' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(states[0], 'locked'); assert.equal(clearCalls, 0);
  status = 401; assert.equal(await refreshHandler(), null);
  assert.equal(clearCalls, 1); assert.equal(states[0], 'unauthenticated');
  const client = load('src/api/client.ts', {}, { AbortController, Response,
    fetch: async () => new Response('{"message":"expired"}', { status: 401, headers: { 'Content-Type': 'application/json' } }),
    setTimeout: (fn, ms) => setTimeout(fn, Math.min(ms, 5)) });
  client.setRefreshHandler(() => new Promise(() => {}));
  await assert.rejects(client.apiFetch('/test', { token: 'expired' }), e => e.status === 408);
  const lockStates = [], lockEffects = [];
  const lock = load('src/screens/LockScreen.tsx', {
    react: { useRef: value => ({ current: value }), useEffect: fn => lockEffects.push(fn),
      useState: value => { const index = lockStates.length; lockStates.push(value); return [value, next => { lockStates[index] = next; }]; } },
    'react/jsx-runtime': { jsx: () => null, jsxs: () => null }, 'react-native': {}, '../components/Icon': {}, '../theme/theme': { T: {} },
    '../auth/auth-context': { useAuth: () => ({ unlock: async () => { throw new Error('Connection unavailable'); }, signOut() {} }) },
  });
  lock.LockScreen(); lockEffects[0](); lockEffects[1]();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(lockStates[0], false); assert.equal(lockStates[1], 'Connection unavailable');
  console.log('OK: bounded unlock/refresh, valid session preserved on network error, invalid auth cleared, and lock screen exits busy with a visible error.');
})().catch(error => { console.error(error); process.exitCode = 1; });
