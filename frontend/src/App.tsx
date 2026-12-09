import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import {
  ArrowDown, ArrowRight, ArrowUpRight, ChevronDown, Grid2X2, Layers3, LogOut,
  Plus, UsersRound, X,
} from 'lucide-react';
import {
  addAthlete, addOctave, addRoutine, getRoutine, getSession, getTeam, login, logout, savePositions,
} from './api';
import type { Position, Role, Routine, Session, TeamDetail } from './api';
import { Editor } from './Editor';

const athleteNumber = (n: number) => String(n).padStart(2, '0');
const tokenThemes = ['lime', 'sky', 'lilac'];
const roleNames: Record<Role, string> = { admin: 'Administrador', coach: 'Entrenador', viewer: 'Solo lectura' };
const message = (error: unknown) => error instanceof Error ? error.message : 'No se pudo completar la solicitud.';

function selectionFromUrl() {
  const params = new URLSearchParams(location.search);
  return { team: Number(params.get('team')), routine: Number(params.get('routine')) };
}

function storeSelection(team: number | null, routine?: number) {
  const url = new URL(location.href);
  if (team) url.searchParams.set('team', String(team));
  else url.searchParams.delete('team');
  if (routine) url.searchParams.set('routine', String(routine));
  else url.searchParams.delete('routine');
  history.replaceState(null, '', url);
}

function Brand() {
  return <span className="brand"><span className="brand-mark" aria-hidden="true"><Grid2X2 size={21} strokeWidth={2.4} /></span>Pedana</span>;
}

const loginFormation = [
  [23, 43], [33, 43], [23, 61], [33, 61],
  [45, 28], [55, 28], [45, 46], [55, 46],
  [67, 43], [77, 43], [67, 61], [77, 61],
];

function LoginMat() {
  return (
    <div className="login-visual" aria-hidden="true">
      <div className="login-board">
        <div className="board-labels"><span><i /> Formación</span><span>03 · Partner</span></div>
        <div className="board-grid">
          <div className="board-cross" />
          <div className="board-center" />
          <div className="board-fondo">FONDO</div>
          {loginFormation.map(([left, top], i) => <span key={i}
            className={`board-token ${tokenThemes[Math.floor(i / 4)]}${i === 6 ? ' board-token-selected' : ''}`}
            style={{ left: left + '%', top: top + '%' }}>{athleteNumber(i + 1)}</span>)}
          <div className="board-front"><ArrowDown size={14} /> FRENTE · JUECES</div>
        </div>
      </div>
      <div className="board-timeline">
        {['Entrada', 'Entrada', 'Partner', 'Partner', 'Baile'].map((name, i) => (
          <span key={i} className={i === 2 ? 'board-octave active' : 'board-octave'}><small>{athleteNumber(i + 1)}</small>{name}</span>
        ))}
      </div>
    </div>
  );
}

function Login({ onLogin }: { onLogin: (session: Session) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError('');
    setBusy(true);
    try {
      onLogin(await login(String(form.get('username')).trim(), String(form.get('password'))));
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-shell">
      <section className="login-main">
        <Brand />
        <div className="login-content">
          <h1>Inicia sesión</h1>
          <p>Encuentra a tu equipo y monta tu rutina octava por octava.</p>
          <form className="form-stack" onSubmit={handleLogin}>
            <label className="field">Usuario
              <input name="username" autoComplete="username" placeholder="Tu usuario" required autoFocus />
            </label>
            <label className="field">Contraseña
              <input name="password" type="password" autoComplete="current-password" placeholder="Tu contraseña" required />
            </label>
            {error && <p className="error-text" role="alert">{error}</p>}
            <button type="submit" className="btn btn-main w-full justify-between" disabled={busy}>
              {busy ? 'Ingresando…' : 'Entrar a Pedana'} <ArrowRight size={18} />
            </button>
          </form>
        </div>
      </section>
      <LoginMat />
    </main>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog ref={dialog} className="modal" aria-labelledby="form-title"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <header className="modal-head">
        <h2 id="form-title">{title}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar"><X size={19} /></button>
      </header>
      {children}
    </dialog>
  );
}

function TeamHome({
  team, onOpen, onCreated, refresh, pendingRoutine,
}: {
  team: TeamDetail;
  onOpen: (id: number) => void;
  onCreated: (routine: Routine) => void;
  refresh: (team: TeamDetail) => void;
  pendingRoutine: number | null;
}) {
  const [modal, setModal] = useState<'athlete' | 'routine' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const canEdit = team.role !== 'viewer';
  const numbers = new Set(team.athletes.map(athlete => athlete.number));
  let nextNumber = 1;
  while (numbers.has(nextNumber)) nextNumber++;
  const athletes = [...team.athletes].sort((a, b) => a.number - b.number);

  function openModal(type: 'athlete' | 'routine') {
    setError('');
    setModal(type);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name')).trim();
    const participants = form.getAll('athlete').map(Number);
    if (!name) {
      setError('Escribe un nombre.');
      return;
    }
    if (modal === 'routine' && participants.length === 0) {
      setError('Selecciona al menos un deportista.');
      return;
    }
    if (modal === 'routine' && participants.length > 100) {
      setError('Selecciona hasta 100 deportistas para la rutina.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (modal === 'athlete') {
        const athlete = await addAthlete(team.id, name, Number(form.get('number')));
        refresh({ ...team, athletes: [...team.athletes, athlete] });
      } else {
        const routine = await addRoutine(team.id, name, participants);
        refresh({ ...team, routines: [...team.routines, { id: routine.id, name: routine.name }] });
        onCreated(routine);
      }
      setModal(null);
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="app-container dashboard">
      <header className="team-hero">
        <div>
          <p>{team.club}</p>
          <h1>{team.name}</h1>
          <div className="hero-meta"><strong>{team.level}</strong><span>{roleNames[team.role]}</span></div>
        </div>
        <div className="hero-pattern" aria-hidden="true"><i /><i /><i /><i /><i /></div>
      </header>
      <div className="dashboard-grid">
        <section className="panel" aria-labelledby="routine-list-heading">
          <div className="panel-head">
            <div><Layers3 size={19} /><h2 id="routine-list-heading">Rutinas</h2></div>
            {canEdit && <button className="btn btn-main" onClick={() => openModal('routine')} disabled={!athletes.length}>
              <Plus size={16} /> Nueva rutina
            </button>}
          </div>
          {!team.routines.length ? <p className="empty">{athletes.length ? 'Este equipo todavía no tiene rutinas.' : 'Añade un deportista para crear la primera rutina.'}</p> :
            <ul className="routine-list">
              {team.routines.map(routine =>
                <li key={routine.id}><button type="button" className="routine-item" onClick={() => onOpen(routine.id)} disabled={pendingRoutine !== null}>
                  <span className="routine-icon"><Layers3 size={20} /></span>
                  <strong>{routine.name}</strong>
                  {pendingRoutine === routine.id ? <span className="muted">Abriendo…</span> : <ArrowUpRight size={20} />}
                </button></li>)}
            </ul>}
        </section>
        <section className="panel" aria-labelledby="athlete-list-heading">
          <div className="panel-head">
            <div><UsersRound size={20} /><h2 id="athlete-list-heading">Deportistas</h2><span className="text-count">{athletes.length}</span></div>
            {canEdit && <button className="btn btn-quiet" onClick={() => openModal('athlete')}><Plus size={16} /> Añadir</button>}
          </div>
          {!athletes.length ? <p className="empty">Este equipo todavía no tiene deportistas.</p> :
            <ul className="athlete-list">
              {athletes.map((athlete, i) => <li key={athlete.id}><span className={`list-token ${tokenThemes[Math.floor(i / 4) % 3]}`}>{athleteNumber(athlete.number)}</span>{athlete.name}</li>)}
            </ul>}
        </section>
      </div>
      {modal && (
        <Modal title={modal === 'athlete' ? 'Añadir deportista' : 'Nueva rutina'} onClose={() => { if (!busy) setModal(null); }}>
          <form className="form-stack" onSubmit={submit}>
            <label className="field">{modal === 'athlete' ? 'Nombre del deportista' : 'Nombre de la rutina'}
              <input name="name" required maxLength={100} autoFocus />
            </label>
            {modal === 'athlete' ? <label className="field">Número
              <input name="number" type="number" min={1} max={32767} defaultValue={nextNumber} required />
            </label> :
              <fieldset className="participant-fieldset">
                <legend>Participantes</legend>
                <div className="participant-list">
                  {athletes.map(athlete => <label key={athlete.id}>
                    <input name="athlete" type="checkbox" value={athlete.id} defaultChecked />
                    <span>{athleteNumber(athlete.number)} · {athlete.name}</span>
                  </label>)}
                </div>
              </fieldset>}
            {error && <p className="error-text" role="alert">{error}</p>}
            <button type="submit" className="btn btn-main" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
          </form>
        </Modal>
      )}
    </main>
  );
}

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [teamId, setTeamId] = useState<number | null>(null);
  const [team, setTeam] = useState<TeamDetail | null>(null);
  const [routine, setRoutine] = useState<Routine | null>(null);
  const [pendingRoutine, setPendingRoutine] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  const activeTeam = useRef<number | null>(null);

  function acceptSession(next: Session) {
    const preferred = selectionFromUrl();
    const id = next.teams.find(item => item.id === preferred.team)?.id ?? next.teams[0]?.id ?? null;
    storeSelection(id, id === preferred.team ? preferred.routine : undefined);
    activeTeam.current = id;
    setSession(next);
    setTeamId(id);
    setTeam(null);
    setRoutine(null);
    setError('');
  }

  useEffect(() => {
    let cancelled = false;
    getSession().then(next => { if (!cancelled) acceptSession(next); })
      .catch(failure => { if (!cancelled) setError(message(failure)); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (teamId === null) return;
    const id = teamId;
    let cancelled = false;
    async function loadTeam() {
      try {
        const next = await getTeam(id);
        if (cancelled) return;
        setTeam(next);
        const { routine: preferred } = selectionFromUrl();
        if (!next.routines.some(item => item.id === preferred)) {
          storeSelection(next.id);
          return;
        }
        setPendingRoutine(preferred);
        const saved = await getRoutine(next.id, preferred);
        if (!cancelled) setRoutine(saved);
      } catch (failure) {
        if (!cancelled) setError(message(failure));
      } finally {
        if (!cancelled) setPendingRoutine(null);
      }
    }
    void loadTeam();
    return () => { cancelled = true; };
  }, [teamId]);

  function chooseTeam(id: number) {
    activeTeam.current = id;
    storeSelection(id);
    setTeamId(id);
    setTeam(null);
    setRoutine(null);
    setPendingRoutine(null);
    setError('');
  }

  function updateTeam(next: TeamDetail) {
    if (activeTeam.current === next.id) setTeam(next);
  }

  async function openRoutine(team: number, id: number) {
    setError('');
    setPendingRoutine(id);
    try {
      const next = await getRoutine(team, id);
      if (activeTeam.current === team) {
        storeSelection(team, id);
        setRoutine(next);
      }
    } catch (failure) {
      if (activeTeam.current === team) setError(message(failure));
    } finally {
      if (activeTeam.current === team) setPendingRoutine(null);
    }
  }

  async function leave() {
    setLoggingOut(true);
    setError('');
    try {
      acceptSession(await logout());
    } catch (failure) {
      setError(message(failure));
    } finally {
      setLoggingOut(false);
    }
  }

  if (!session) return <main className="status-page"><Brand />
    {error ? <p className="error-text" role="alert">{error}</p> : <p className="muted" role="status">Cargando Pedana…</p>}
  </main>;
  if (!session.user) return <Login onLogin={acceptSession} />;

  function guardRoutineUpdate(team: number, saved: Routine) {
    if (activeTeam.current === team) {
      setRoutine(previous => previous?.id === saved.id ? saved : previous);
    }
    return saved;
  }

  return (
    <>
      <header className="app-header">
        <div className="app-container header-inner">
          <Brand />
          <div className="header-actions">
            {session.teams.length > 1 ? (
              <label className="team-switch"><span className="sr-only">Equipo</span>
                <select value={teamId ?? ''} onChange={event => chooseTeam(Number(event.target.value))}>
                  {session.teams.map(item => <option key={item.id} value={item.id}>{item.club} · {item.level} · {item.name}</option>)}
                </select><ChevronDown size={15} aria-hidden="true" />
              </label>
            ) : team && <span className="header-team">{team.club} · {team.level}</span>}
            <span className="header-user">{session.user.name || session.user.username}</span>
            <button type="button" className="btn btn-quiet" onClick={leave} disabled={loggingOut}>
              <LogOut size={16} /> Salir
            </button>
          </div>
        </div>
      </header>
      {error && <div className="app-container app-error"><p className="error-text" role="alert">{error}</p></div>}
      {!session.teams.length ? <main className="app-container empty">Tu cuenta todavía no tiene un equipo asignado.</main> :
        !team ? !error && <main className="app-container empty" role="status">Cargando equipo…</main> :
        routine ? (
          <Editor
            key={team.id + ':' + routine.id}
            routine={routine}
            readOnly={team.role === 'viewer'}
            onBack={() => { storeSelection(team.id); setRoutine(null); }}
            onSave={async (octave: number, positions: Position[]) =>
              guardRoutineUpdate(team.id, await savePositions(team.id, routine.id, octave, positions))}
            onAdd={async (name: string, source?: number) =>
              guardRoutineUpdate(team.id, await addOctave(team.id, routine.id, name, source))}
          />
        ) : <TeamHome key={team.id} team={team} onOpen={id => { void openRoutine(team.id, id); }}
          onCreated={created => {
            if (activeTeam.current !== team.id) return;
            storeSelection(team.id, created.id);
            setRoutine(created);
          }}
          refresh={updateTeam} pendingRoutine={pendingRoutine} />}
    </>
  );
}
