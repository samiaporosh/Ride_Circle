import { auth } from './firebase';

const API_URL = 'http://localhost:5000/api';

export async function apiFetch(path, options = {}, tokenOverride = null) {
  const token =
    tokenOverride || (auth.currentUser ? await auth.currentUser.getIdToken() : null);

  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(`${API_URL}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}