const API_BASE = import.meta.env.VITE_API_BASE || '/api';

let accessToken = null;
let refreshPromise = null;

export function setAccessToken(token) {
  accessToken = token;
}

export function getAccessToken() {
  return accessToken;
}

export async function singleFlightRefresh() {
  if (!refreshPromise) {
    refreshPromise = fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    })
      .then(async (res) => {
        if (!res.ok) {
          accessToken = null;
          return null;
        }
        const data = await res.json();
        accessToken = data.access_token;
        return accessToken;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

export class ApiError extends Error {
  constructor(status, message, code = 'api_error') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/**
 * Centralized fetch wrapper with Bearer injection, single-flight refresh retry, and Zod validation.
 */
export async function apiFetch(path, { method = 'GET', body, schema, headers = {}, retry = true } = {}) {
  const reqHeaders = { ...headers };
  if (body !== undefined) {
    reqHeaders['Content-Type'] = 'application/json';
  }
  if (accessToken) {
    reqHeaders.Authorization = `Bearer ${accessToken}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: reqHeaders,
    credentials: 'include',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.status === 401 && retry && !path.startsWith('/auth/')) {
    const newToken = await singleFlightRefresh();
    if (newToken) {
      return apiFetch(path, { method, body, schema, headers, retry: false });
    }
  }

  if (res.status === 204) {
    return null;
  }

  let data = null;
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { message: text };
    }
  }

  if (!res.ok) {
    const detail = data?.detail;
    const msg =
      (typeof detail === 'object' ? detail?.message : detail) ||
      data?.message ||
      `Request failed (${res.status})`;
    const code = typeof detail === 'object' ? detail?.code : 'api_error';
    throw new ApiError(res.status, msg, code);
  }

  if (schema) {
    return schema.parse(data);
  }
  return data;
}
