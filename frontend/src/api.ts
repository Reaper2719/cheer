export type Role = 'admin' | 'coach' | 'viewer';

export interface Team {
  id: number;
  name: string;
  club: string;
  level: string;
  role: Role;
}

export interface Athlete {
  id: number;
  name: string;
  number: number;
}

export interface TeamDetail extends Team {
  athletes: Athlete[];
  routines: Pick<Routine, 'id' | 'name'>[];
}

export interface Session {
  user: { username: string; name: string } | null;
  teams: Team[];
}

export interface Position {
  participant_id: number;
  x: number;
  y: number;
}

export interface Routine {
  id: number;
  name: string;
  participants: Athlete[];
  octaves: { id: number; name: string; positions: Position[] }[];
}

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function csrfToken() {
  const cookie = document.cookie.split('; ').find((entry) => entry.startsWith('csrftoken='));
  return cookie ? decodeURIComponent(cookie.slice('csrftoken='.length)) : '';
}

function errorMessage(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') {
    const fields = Object.values(value);
    return fields.map(errorMessage).filter(Boolean).join(' ') || undefined;
  }
}

async function api<T>(path: string, method = 'GET', data?: unknown): Promise<T> {
  const headers = new Headers({ Accept: 'application/json' });
  if (method !== 'GET') {
    headers.set('Content-Type', 'application/json');
    headers.set('X-CSRFToken', csrfToken());
  }
  const response = await fetch('/api' + path, {
    method,
    headers,
    credentials: 'same-origin',
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null);
    throw new ApiError(response.status, errorMessage(payload) || 'No se pudo completar la solicitud.');
  }
  return await response.json() as T;
}

function routinePath(team: number, routine: number) {
  return `/teams/${team}/routines/${routine}/`;
}

async function normalizeRoutine(request: Promise<Routine>) {
  const routine = await request;
  return {
    ...routine,
    octaves: routine.octaves.map(octave => ({
      ...octave,
      positions: octave.positions.map(position => ({
        ...position,
        x: Number(position.x),
        y: Number(position.y),
      })),
    })),
  };
}

export const getSession = () => api<Session>('/session/');
export const login = (username: string, password: string) => api<Session>('/login/', 'POST', { username, password });
export const logout = () => api<Session>('/logout/', 'POST');
export const getTeam = (team: number) => api<TeamDetail>(`/teams/${team}/`);
export const addAthlete = (team: number, name: string, number: number) =>
  api<Athlete>(`/teams/${team}/athletes/`, 'POST', { name, number });
export const addRoutine = (team: number, name: string, athlete_ids: number[]) =>
  normalizeRoutine(api<Routine>(`/teams/${team}/routines/`, 'POST', { name, athlete_ids }));
export const getRoutine = (team: number, routine: number) => normalizeRoutine(api<Routine>(routinePath(team, routine)));
export const addOctave = (team: number, routine: number, name: string, source_id?: number) =>
  normalizeRoutine(api<Routine>(routinePath(team, routine) + 'octaves/', 'POST', { name, source_id }));
export const savePositions = (team: number, routine: number, octave: number, positions: Position[]) =>
  normalizeRoutine(api<Routine>(routinePath(team, routine) + `octaves/${octave}/positions/`, 'PUT', { positions }));
