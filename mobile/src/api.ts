const API_BASE = import.meta.env.VITE_API_URL || 'https://backend-nine-kappa-20.vercel.app/api';

export function getToken(): string | null {
  return localStorage.getItem('mh_player_token');
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem('mh_player_token', token);
  else localStorage.removeItem('mh_player_token');
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined)
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data as T;
}

export async function uploadAvatar(file: File): Promise<{ profile_image_url: string }> {
  const token = getToken();
  const form = new FormData();
  form.append('avatar', file);
  const res = await fetch(`${API_BASE}/auth/avatar`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Upload failed');
  return data;
}
