import { ChevronDown, LayoutGrid, LogOut, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  addOctave, getClub, getRoutine, getSession, getTeam, getTeamOverview, logout, savePositions,
} from './api';
import type { Club, ClubDetail, Position, Routine, Session, TeamDetail, TeamOverview } from './api';
import { Auth } from './Auth';
import { ClubPanels } from './ClubPanels';
import type { Page } from './ClubPanels';
import type { TeamSection } from './TeamCards';
import { Editor } from './Editor';
import { Brand, errorMessage, initials } from './Ui';

const pages = [
  { id: 'teams', label: 'Equipos', icon: LayoutGrid },
  { id: 'coaches', label: 'Entrenadores', icon: ShieldCheck },
] as const;

function clubOptions(session: Session): Club[] {
  const options = new Map((session.clubs ?? []).map(club => [club.id, club]));
  for (const team of session.teams) {
    if (!options.has(team.club_id)) options.set(team.club_id, { id: team.club_id, name: team.club, city: '' });
  }
  return [...options.values()];
}

function selectionFromUrl() {
  const params = new URLSearchParams(location.search);
  const view = params.get('view');
  const page: Page | undefined =
    view === 'teams' || view === 'coaches' || view === 'athletes' || view === 'routines' ? view : undefined;
  return {
    club: Number(params.get('club')),
    team: Number(params.get('team')),
    routine: Number(params.get('routine')),
    page,
  };
}

function storeSelection(club: number | null, team: number | null, view: Page, routine?: number) {
  const url = new URL(location.href);
  for (const [key, value] of Object.entries({club, team, view: club ? view : null, routine})) {
    if (value) url.searchParams.set(key, String(value));
    else url.searchParams.delete(key);
  }
  history.replaceState(null, '', url);
}

function inviteFromUrl() {
  return new URLSearchParams(location.search).get('invite') ?? /^\/invitaciones\/([^/]+)\/?$/.exec(location.pathname)?.[1] ?? null;
}

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [clubId, setClubId] = useState<number | null>(null);
  const [teamId, setTeamId] = useState<number | null>(null);
  const [team, setTeam] = useState<TeamDetail | null>(null);
  const [overview, setOverview] = useState<TeamOverview[]>([]);
  const [club, setClub] = useState<ClubDetail | null>(null);
  const [routine, setRoutine] = useState<Routine | null>(null);
  const [page, setPage] = useState<Page>('teams');
  const [pendingRoutine, setPendingRoutine] = useState<number | null>(null);
  const [inviteToken, setInviteToken] = useState(inviteFromUrl);
  const [error, setError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  const activeTeam = useRef<number | null>(null);
  const activeClub = useRef<number | null>(null);
  const clubIsAdmin = Boolean(session?.clubs?.some(item => item.id === clubId));
  const editorOpen = Boolean(routine);

  function acceptSession(next: Session) {
    const preferred = selectionFromUrl();
    const clubs = clubOptions(next);
    const nextClub = clubs.find(item => item.id === preferred.club)?.id ??
      next.teams.find(item => item.id === preferred.team)?.club_id ?? clubs[0]?.id ?? null;
    const nextTeam = next.teams.find(item => item.id === preferred.team && item.club_id === nextClub)?.id ??
      next.teams.find(item => item.club_id === nextClub)?.id ?? null;
    const admin = next.clubs?.some(item => item.id === nextClub);
    const landingPage = !admin && nextTeam ? 'athletes' : 'teams';
    const nextPage = preferred.page && (preferred.page !== 'coaches' || admin) ? preferred.page : landingPage;
    storeSelection(nextClub, nextTeam, nextPage, nextTeam === preferred.team ? preferred.routine : undefined);
    if (activeTeam.current !== nextTeam || !next.user) {
      setTeam(null);
      setRoutine(null);
      setPendingRoutine(null);
    }
    if (activeClub.current !== nextClub || !next.user) setClub(null);
    if (!next.user) setOverview([]);
    activeTeam.current = nextTeam;
    activeClub.current = nextClub;
    setSession(next);
    setClubId(nextClub);
    setTeamId(nextTeam);
    setPage(nextPage);
    setError('');
  }

  function leaveInvite() {
    const url = new URL(location.href);
    url.searchParams.delete('invite');
    if (url.pathname.startsWith('/invitaciones/')) url.pathname = '/';
    history.replaceState(null, '', url);
    setInviteToken(null);
  }

  useEffect(() => {
    if (!session?.user || editorOpen) return;
    let cancelled = false;
    getTeamOverview().then(items => { if (!cancelled) setOverview(items); })
      .catch(failure => { if (!cancelled) setError(errorMessage(failure)); });
    return () => { cancelled = true; };
  }, [session, editorOpen]);

  useEffect(() => {
    let cancelled = false;
    getSession().then(next => { if (!cancelled) acceptSession(next); })
      .catch(failure => { if (!cancelled) setError(errorMessage(failure)); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (clubId === null || !clubIsAdmin) return;
    const id = clubId;
    let cancelled = false;
    getClub(id).then(next => { if (!cancelled) setClub(next); })
      .catch(failure => { if (!cancelled) setError(errorMessage(failure)); });
    return () => { cancelled = true; };
  }, [clubId, clubIsAdmin]);

  useEffect(() => {
    if (teamId === null) return;
    const id = teamId;
    let cancelled = false;
    async function loadTeam() {
      try {
        const detail = await getTeam(id);
        if (cancelled) return;
        setTeam(detail);
        const preferred = selectionFromUrl();
        if (!detail.routines.some(item => item.id === preferred.routine)) {
          if (preferred.routine) storeSelection(detail.club_id, id, preferred.page ?? 'teams');
          return;
        }
        setPendingRoutine(preferred.routine);
        const saved = await getRoutine(id, preferred.routine);
        if (!cancelled) setRoutine(saved);
      } catch (failure) {
        if (!cancelled) setError(errorMessage(failure));
      } finally {
        if (!cancelled) setPendingRoutine(null);
      }
    }
    void loadTeam();
    return () => { cancelled = true; };
  }, [teamId]);

  function openPage(view: Page) {
    storeSelection(clubId, teamId, view);
    setPage(view);
    setRoutine(null);
    setError('');
  }

  function chooseTeam(id: number, view = page) {
    storeSelection(clubId, id, view);
    if (activeTeam.current !== id) {
      activeTeam.current = id;
      setTeam(null);
      setTeamId(id);
    }
    setRoutine(null);
    setPendingRoutine(null);
    setPage(view);
    setError('');
  }

  function chooseTeamSection(id: number, section: TeamSection) {
    chooseTeam(id, section);
    requestAnimationFrame(() => {
      document.getElementById('team-workspace')?.scrollIntoView({
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
        block: 'start',
      });
    });
  }

  function chooseClub(id: number) {
    if (!session || id === clubId) return;
    const first = session.teams.find(item => item.club_id === id)?.id ?? null;
    activeClub.current = id;
    setClubId(id);
    setClub(null);
    if (first) chooseTeam(first, 'teams');
    else {
      activeTeam.current = null;
      setTeamId(null);
      setTeam(null);
      openPage('teams');
    }
    storeSelection(id, first, 'teams');
  }

  function updateTeam(next: TeamDetail) {
    if (activeTeam.current === next.id) setTeam(next);
  }

  function updateClub(next: ClubDetail) {
    if (activeClub.current === next.id) setClub(next);
  }

  async function onNewTeam(next: ClubDetail) {
    updateClub(next);
    const updated = await getSession();
    if (activeClub.current === next.id) acceptSession(updated);
  }

  function routineCreated(next: Routine) {
    if (activeTeam.current !== teamId) return;
    storeSelection(clubId, teamId, 'routines', next.id);
    setPage('routines');
    setRoutine(next);
  }

  async function openRoutine(before: TeamDetail, id: number) {
    setError('');
    setPendingRoutine(id);
    try {
      const next = await getRoutine(before.id, id);
      if (activeTeam.current === before.id) {
        storeSelection(before.club_id, before.id, 'routines', id);
        setPage('routines');
        setRoutine(next);
      }
    } catch (failure) {
      if (activeTeam.current === before.id) setError(errorMessage(failure));
    } finally {
      if (activeTeam.current === before.id) setPendingRoutine(null);
    }
  }

  async function leave() {
    setLoggingOut(true);
    setError('');
    try {
      acceptSession(await logout());
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setLoggingOut(false);
    }
  }

  if (!session) return <main className="status-page"><Brand />
    {error ? <p className="error-text" role="alert">{error}</p> : <p className="muted" role="status">Cargando Pedana…</p>}
  </main>;
  if (!session.user || inviteToken) return <Auth session={session} onSession={acceptSession} inviteToken={inviteToken} onLeaveInvite={leaveInvite} />;

  function guardRoutineUpdate(team: number, saved: Routine) {
    if (activeTeam.current === team) setRoutine(previous => previous?.id === saved.id ? saved : previous);
    return saved;
  }

  const clubs = clubOptions(session);
  const selectedClub = clubs.find(item => item.id === clubId);
  const teams = session.teams.filter(item => item.club_id === clubId);
  const activeNav = page === 'coaches' ? 'coaches' : 'teams';
  const label = activeNav === 'coaches' ? 'Entrenadores' : 'Equipos';
  const user = session.user;
  const userControls = <div className="header-user">
    <span>{user.name}</span><span className="avatar" aria-hidden="true">{initials(user.name)}</span>
    <button type="button" className="btn btn-quiet" onClick={leave} disabled={loggingOut}><LogOut size={15} /> Salir</button>
  </div>;

  if (team && routine) return <>
    <header className="editor-bar">
      <div className="editor-bar-main">
        <button type="button" className="brand-link" onClick={() => openPage('routines')} aria-label="Ir a rutinas"><Brand /></button>
        <span className="editor-crumb">{team.club} / {team.name} / {team.level}</span>
      </div>
      {userControls}
    </header>
    {error && <div className="app-container app-error"><p className="error-text" role="alert">{error}</p></div>}
    <Editor key={team.id + ':' + routine.id} routine={routine} readOnly={team.role === 'viewer'}
      onBack={() => openPage('routines')}
      onSave={async (octave: number, positions: Position[]) =>
        guardRoutineUpdate(team.id, await savePositions(team.id, routine.id, octave, positions))}
      onAdd={async (name: string, source?: number) =>
        guardRoutineUpdate(team.id, await addOctave(team.id, routine.id, name, source))} />
  </>;

  return (
    <div className="club-shell">
      <aside className="club-side">
        <button type="button" className="brand-link" onClick={() => openPage('teams')} aria-label="Ir a equipos"><Brand /></button>
        {selectedClub && (clubs.length > 1 ?
          <label className="club-identity">
            <span className="avatar" aria-hidden="true">{initials(selectedClub.name)}</span>
            <select aria-label="Club" value={clubId ?? ''} onChange={event => chooseClub(Number(event.target.value))}>
              {clubs.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select><ChevronDown size={15} aria-hidden="true" />
          </label> :
          <div className="club-identity">
            <span className="avatar" aria-hidden="true">{initials(selectedClub.name)}</span>
            <div><strong>{selectedClub.name}</strong><small>{selectedClub.city || 'Club de cheerleading'}</small></div>
          </div>)}
        <nav className="club-nav" aria-label="Gestión del club">
          {pages.filter(item => item.id !== 'coaches' || clubIsAdmin).map(item =>
            <button key={item.id} type="button" onClick={() => { openPage(item.id); window.scrollTo(0, 0); }} aria-current={item.id === activeNav ? 'page' : undefined}>
              <item.icon size={18} aria-hidden="true" /><span>{item.label}</span>
            </button>
          )}
        </nav>
      </aside>
      <main className="club-main">
        <header className="club-top">
          <div className="club-crumb">
            <span>Club / {label}</span>
          </div>
          {userControls}
        </header>
        <div className="club-content">
          {error && <p className="error-text" role="alert">{error}</p>}
          {!selectedClub ? <p className="empty">Tu cuenta todavía no tiene un equipo asignado.</p> :
            <ClubPanels key={String(clubId) + ':' + String(teamId) + ':' + page}
              page={page} club={selectedClub} clubDetail={club} isAdmin={clubIsAdmin}
              teams={teams} overview={overview} team={team} selectedTeamId={teamId} teamPending={teamId !== null && !team && !error}
              pendingRoutine={pendingRoutine}
              onChooseTeam={chooseTeamSection}
              onTeamSection={section => openPage(section)}
              onUpdateTeam={updateTeam} onUpdateClub={updateClub} onNewTeam={onNewTeam}
              onOpenRoutine={id => { if (team) void openRoutine(team, id); }} onNewRoutine={routineCreated} />}
        </div>
      </main>
    </div>
  );
}
