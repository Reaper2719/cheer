export type Role = 'admin' | 'coach' | 'viewer';

export interface Club {
  id: number;
  name: string;
  city: string;
}

export interface ClubTeam {
  id: number;
  name: string;
  level: string;
}

export interface Team {
  id: number;
  name: string;
  club: string;
  club_id: number;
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

export interface TeamOverview extends Team {
  athlete_count: number;
  routine_count: number;
  preview: {
    routine_name: string;
    octave_name: string;
    positions: { number: number; x: number; y: number }[];
  } | null;
}

export interface Session {
  user: { username: string; name: string; id?: number; email?: string } | null;
  teams: Team[];
  clubs: Club[];
}

export interface Coach {
  id: number;
  name: string;
  email: string;
  teams: ClubTeam[];
  is_club_admin?: boolean;
}

export interface Invitation {
  id: number;
  email: string;
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  teams: ClubTeam[];
}

export interface ClubDetail extends Club {
  teams: ClubTeam[];
  coaches: Coach[];
  invitations: Invitation[];
}

export interface InviteDetails {
  email: string;
  club: Club;
  teams: ClubTeam[];
  requires_account: boolean;
}

export interface InvitationCreated {
  invitation_url: string;
  delivery: 'link' | 'email';
  invitation: Invitation;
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
  if (response.status === 204) return undefined as T;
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
export const getClub = (club: number) => api<ClubDetail>(`/clubs/${club}/`);
export const addTeam = (club: number, name: string, level: string) =>
  api<ClubDetail>(`/clubs/${club}/teams/`, 'POST', { name, level });
export const inviteCoach = (club: number, email: string, team_ids: number[]) =>
  api<InvitationCreated>(`/clubs/${club}/invitations/`, 'POST', { email, team_ids });
export const getInvitation = (token: string) =>
  api<InviteDetails>(`/invitations/${encodeURIComponent(token)}/`);
export const acceptInvitation = (token: string, data: { name?: string; password?: string }) =>
  api<Session>(`/invitations/${encodeURIComponent(token)}/`, 'POST', data);
export const revokeInvitation = (club: number, invitation: number) =>
  api<ClubDetail>(`/clubs/${club}/invitations/${invitation}/`, 'DELETE');
export const updateCoach = (club: number, coach: number, team_ids: number[]) =>
  api<ClubDetail>(`/clubs/${club}/coaches/${coach}/`, 'PATCH', { team_ids });
export const getTeam = (team: number) => api<TeamDetail>(`/teams/${team}/`);
export const getTeamOverview = () => api<TeamOverview[]>('/teams/overview/');
export const addAthlete = (team: number, name: string, number: number) =>
  api<Athlete>(`/teams/${team}/athletes/`, 'POST', { name, number });
export const renameAthlete = (team: number, athlete: number, name: string) =>
  api<Athlete>(`/teams/${team}/athletes/${athlete}/`, 'PATCH', { name });
export const removeAthlete = (team: number, athlete: number) =>
  api<void>(`/teams/${team}/athletes/${athlete}/`, 'DELETE');
export const addRoutine = (team: number, name: string, athlete_ids: number[]) =>
  normalizeRoutine(api<Routine>(`/teams/${team}/routines/`, 'POST', { name, athlete_ids }));
export const getRoutine = (team: number, routine: number) => normalizeRoutine(api<Routine>(routinePath(team, routine)));
export const addOctave = (team: number, routine: number, name: string, source_id?: number) =>
  normalizeRoutine(api<Routine>(routinePath(team, routine) + 'octaves/', 'POST', { name, source_id }));
export const savePositions = (team: number, routine: number, octave: number, positions: Position[]) =>
  normalizeRoutine(api<Routine>(routinePath(team, routine) + `octaves/${octave}/positions/`, 'PUT', { positions }));
