// HTTP client for the Shift & Thrive API (admin-portal, /api/v1).
// - Base URL: EXPO_PUBLIC_API_URL (e.g. http://192.168.1.20:3000 when testing on a phone: use the
//   computer's LAN IP, not localhost). Defaults to http://localhost:3000 for the web build.
// - Tokens live in SecureStore on phones and localStorage on web. An expired access token is
//   refreshed once, transparently; if that fails the user is signed out.
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000').replace(/\/$/, '');
const KEY = 'st.session'; // { accessToken, refreshToken, expiresAt }

export class ApiError extends Error {
  constructor(status, message, fields = {}) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

// ── Token storage ──
const store = {
  async get() {
    try {
      const raw = Platform.OS === 'web' ? globalThis.localStorage?.getItem(KEY) : await SecureStore.getItemAsync(KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },
  async set(value) {
    const raw = JSON.stringify(value);
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(KEY, raw);
    else await SecureStore.setItemAsync(KEY, raw);
  },
  async clear() {
    if (Platform.OS === 'web') globalThis.localStorage?.removeItem(KEY);
    else await SecureStore.deleteItemAsync(KEY);
  },
};

let tokens = null; // in-memory copy
let loaded = false;
let onSignedOut = () => {};
let refreshing = null;

export async function loadTokens() {
  if (!loaded) {
    tokens = await store.get();
    loaded = true;
  }
  return tokens;
}

export async function saveTokens(t) {
  tokens = t ? { accessToken: t.accessToken, refreshToken: t.refreshToken, expiresAt: t.expiresAt } : null;
  loaded = true;
  if (tokens) await store.set(tokens);
  else await store.clear();
}

// Called when the session can't be renewed (expired, signed out elsewhere, suspended).
export const setSignedOutHandler = (fn) => { onSignedOut = fn; };

async function refresh() {
  // One refresh at a time: concurrent 401s wait for the same attempt.
  refreshing ??= (async () => {
    try {
      const res = await fetch(`${API_URL}/api/v1/auth/refresh`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken: tokens?.refreshToken }),
      });
      if (!res.ok) return false;
      await saveTokens(await res.json());
      return true;
    } catch {
      return false;
    } finally {
      setTimeout(() => { refreshing = null; }, 0);
    }
  })();
  return refreshing;
}

// api('GET', '/me') · api('POST', '/appointments', { proId, … })
// `raw` sends the body as-is (a file upload) with the given fetch implementation and content type.
export async function api(method, path, body, { auth = true, retry = true, raw } = {}) {
  await loadTokens();
  const headers = {};
  if (raw) headers['content-type'] = raw.contentType;
  else if (body !== undefined) headers['content-type'] = 'application/json';
  if (auth && tokens?.accessToken) headers.authorization = `Bearer ${tokens.accessToken}`;
  let res;
  try {
    const send = raw?.fetch ?? fetch;
    res = await send(`${API_URL}/api/v1${path}`, { method, headers, body: raw ? body : body === undefined ? undefined : JSON.stringify(body) });
  } catch (e) {
    if (__DEV__) console.warn('[api]', method, path, e?.message);
    throw new ApiError(0, 'Can’t reach Shift & Thrive. Check your connection and try again.');
  }
  if (res.status === 401 && auth && retry && tokens?.refreshToken) {
    if (await refresh()) return api(method, path, body, { auth, retry: false, raw });
    await saveTokens(null);
    onSignedOut();
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error ?? 'Something went wrong. Please try again.', data?.fields ?? {});
  return data;
}

export const get = (path) => api('GET', path);
