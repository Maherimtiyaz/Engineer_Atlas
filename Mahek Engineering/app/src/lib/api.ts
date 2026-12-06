// Client for the Lab's server (M6). The server serves this app and its API from the same origin, under api/,
// so requests stay inside the page's CSP (connect-src 'self') and the session cookie is first-party.
// A static copy of the app (e.g. GitHub Pages) has no api/: every call then fails with code 'no_server'.

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export const apiUrl = (path: string) => new URL(`api/${path}`, document.baseURI).href;

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(apiUrl(path), {
      method: init.method ?? 'GET',
      credentials: 'same-origin',
      // A custom header the server requires on every change: a cross-site form cannot send it (CSRF defence).
      headers: { 'X-Lab-CSRF': '1', ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'offline', 'Could not reach the Lab server. Check your connection.');
  }
  const isJson = (res.headers.get('content-type') ?? '').includes('application/json');
  const data = isJson ? await res.json() : null;
  if (!isJson) throw new ApiError(res.status, 'no_server', 'This copy of the Lab runs without its server.');
  if (!res.ok) {
    const d = data?.detail;
    const message = typeof d?.message === 'string' ? d.message : typeof d === 'string' ? d : 'The request was not accepted.';
    throw new ApiError(res.status, typeof d?.code === 'string' ? d.code : 'error', message);
  }
  return data as T;
}

export interface SessionInfo { signed_in: boolean; login: string | null; github_signin: boolean; dev_login: boolean }

/** The sign-in state, or null when there is no server (static hosting) or it cannot be reached. */
export async function serverSession(): Promise<SessionInfo | null> {
  try {
    return await api<SessionInfo>('session');
  } catch {
    return null;
  }
}

export const githubLoginUrl = () => apiUrl('auth/github/login');

// ---- Tutor ----------------------------------------------------------------------------------------------

export interface Citation { n: number; id: string; kind: 'lesson' | 'resource' | 'problem' | 'path' | 'project'; title: string; href: string }
export interface TutorAnswer {
  answer: string; citations: Citation[]; mode: 'chat' | 'hint' | 'solution' | 'review'; hint_level: number | null; outcome: string;
  label: string; usage: { model_calls: number; cost_usd: number }; budget: { spent_usd: number; cap_usd: number };
}
export interface TutorStatus { available: boolean; model: string | null; budget: { month: string; spent_usd: number; cap_usd: number } }
export interface TutorQuestion {
  message: string; mode?: 'chat' | 'hint' | 'solution' | 'review'; lesson_id?: string; problem_id?: string; project_id?: string; code?: string;
  error?: string; test_results?: string; history?: Array<{ role: 'learner' | 'tutor'; text: string }>;
  confirm_solution?: boolean;
}

export const askTutor = (q: TutorQuestion) => api<TutorAnswer>('tutor/ask', { method: 'POST', body: q });
export const tutorStatus = () => api<TutorStatus>('tutor/status');
