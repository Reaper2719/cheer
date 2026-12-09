import { ArrowRight, ArrowUpRight, Copy, Plus, Search, UserPlus } from 'lucide-react';
import { useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { addAthlete, addRoutine, addTeam, inviteCoach, removeAthlete, renameAthlete, revokeInvitation, updateCoach } from './api';
import type { Athlete, Club, ClubDetail, ClubTeam, Coach, Invitation, InvitationCreated, Routine, Team, TeamDetail, TeamOverview } from './api';
import { athleteNumber, Dialog, errorMessage, initials } from './Ui';
import { TeamCards } from './TeamCards';
import type { TeamSection } from './TeamCards';

export type Page = 'teams' | 'coaches' | 'athletes' | 'routines';

type Overlay =
  | { type: 'team' | 'athlete' | 'routine' | 'invite' }
  | { type: 'rename' | 'remove'; athlete: Athlete }
  | { type: 'coach'; coach: Coach }
  | { type: 'revoke'; invitation: Invitation };

interface Props {
  page: Page;
  club: Club;
  clubDetail: ClubDetail | null;
  isAdmin: boolean;
  teams: Team[];
  overview: TeamOverview[];
  team: TeamDetail | null;
  selectedTeamId: number | null;
  teamPending: boolean;
  pendingRoutine: number | null;
  onChooseTeam: (id: number, section: TeamSection) => void;
  onTeamSection: (section: TeamSection) => void;
  onUpdateTeam: (team: TeamDetail) => void;
  onUpdateClub: (club: ClubDetail) => void;
  onNewTeam: (club: ClubDetail) => Promise<void>;
  onOpenRoutine: (id: number) => void;
  onNewRoutine: (routine: Routine) => void;
}

const statusNames: Record<Invitation['status'], string> = {
  pending: 'Pendiente', accepted: 'Aceptada', revoked: 'Revocada', expired: 'Vencida',
};

function SectionTitle({ club, title, description, action }: {
  club: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return <header className="section-title">
    <div>
      <p className="eyebrow">{club}</p>
      <h1>{title}</h1>
      {description && <p className="section-description">{description}</p>}
    </div>
    {action}
  </header>;
}

function Person({ name, email }: { name: string; email?: string }) {
  return <span className="person">
    <span className="avatar" aria-hidden="true">{initials(name)}</span>
    <span><strong>{name}</strong>{email && <small>{email}</small>}</span>
  </span>;
}

function TeamChoices({ options, selected, setSelected }: {
  options: ClubTeam[];
  selected: number[];
  setSelected: (ids: number[]) => void;
}) {
  return <fieldset className="team-choices">
    <legend>Equipos y niveles</legend>
    <p>Selecciona los equipos a los que podrá acceder.</p>
    {options.map(team => <label className="team-choice" key={team.id}>
      <input name="team" type="checkbox" checked={selected.includes(team.id)}
        onChange={event => setSelected(event.target.checked ? [...selected, team.id] : selected.filter(id => id !== team.id))} />
      <span><strong>{team.name}</strong><span>{team.level}</span></span>
    </label>)}
  </fieldset>;
}

export function ClubPanels({
  page, club, clubDetail, isAdmin, teams, overview, team, selectedTeamId, teamPending, pendingRoutine,
  onChooseTeam, onTeamSection, onUpdateTeam, onUpdateClub, onNewTeam, onOpenRoutine, onNewRoutine,
}: Props) {
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [selectedTeams, setSelectedTeams] = useState<number[]>([]);
  const [invited, setInvited] = useState<InvitationCreated | null>(null);
  const [copied, setCopied] = useState('');
  const [search, setSearch] = useState('');
  const [rosterStatus, setRosterStatus] = useState('');
  const linkField = useRef<HTMLInputElement>(null);
  const athletes = [...(team?.athletes ?? [])].sort((a, b) => a.number - b.number);
  const searchTerm = search.trim().toLocaleLowerCase('es');
  const shownAthletes = athletes.filter(athlete =>
    athlete.name.toLocaleLowerCase('es').includes(searchTerm) || athleteNumber(athlete.number).includes(searchTerm));
  const allTeams = clubDetail?.teams ?? teams;
  const canEdit = Boolean(team && team.role !== 'viewer');
  const selectedTeam = teams.find(item => item.id === selectedTeamId);
  const teamLabel = selectedTeam && `${selectedTeam.name} · ${selectedTeam.level}`;
  const section = page === 'routines' ? 'routines' : 'athletes';
  const numbers = new Set(athletes.map(athlete => athlete.number));
  let nextNumber = 1;
  while (numbers.has(nextNumber)) nextNumber++;

  function show(next: Overlay) {
    setError('');
    setInvited(null);
    setCopied('');
    setSelectedTeams(next.type === 'coach' ? next.coach.teams.map(team => team.id) : []);
    setOverlay(next);
  }

  function close() {
    if (!busy) setOverlay(null);
  }

  async function copyLink() {
    if (!invited) return;
    try {
      await navigator.clipboard.writeText(invited.invitation_url);
      setCopied('Enlace copiado.');
    } catch {
      linkField.current?.select();
      setCopied('Selecciona y copia el enlace.');
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!overlay || busy) return;
    const data = new FormData(event.currentTarget);
    const value = (key: string) => String(data.get(key) ?? '').trim();
    if (overlay.type === 'invite' && selectedTeams.length === 0) {
      setError('Selecciona al menos un equipo.');
      return;
    }
    if (overlay.type === 'routine') {
      const count = data.getAll('athlete').length;
      if (count < 1 || count > 100) {
        setError('Selecciona entre 1 y 100 deportistas.');
        return;
      }
    }
    setBusy(true);
    setError('');
    try {
      if (overlay.type === 'team') {
        await onNewTeam(await addTeam(club.id, value('name'), value('level')));
      } else if (overlay.type === 'invite') {
        const result = await inviteCoach(club.id, value('email'), selectedTeams);
        if (clubDetail) {
          const previous = clubDetail.invitations.map(invitation =>
            invitation.status === 'pending' && invitation.email === result.invitation.email
              ? { ...invitation, status: 'revoked' as const }
              : invitation);
          onUpdateClub({ ...clubDetail, invitations: [result.invitation, ...previous] });
        }
        setInvited(result);
        return;
      } else if (overlay.type === 'coach') {
        onUpdateClub(await updateCoach(club.id, overlay.coach.id, selectedTeams));
      } else if (overlay.type === 'revoke') {
        onUpdateClub(await revokeInvitation(club.id, overlay.invitation.id));
      } else if (overlay.type === 'athlete' && team) {
        const added = await addAthlete(team.id, value('name'), Number(data.get('number')));
        onUpdateTeam({ ...team, athletes: [...team.athletes, added] });
      } else if (overlay.type === 'rename' && team) {
        const renamed = await renameAthlete(team.id, overlay.athlete.id, value('name'));
        onUpdateTeam({ ...team, athletes: team.athletes.map(athlete => athlete.id === renamed.id ? renamed : athlete) });
        setRosterStatus('Nombre actualizado.');
      } else if (overlay.type === 'remove' && team) {
        await removeAthlete(team.id, overlay.athlete.id);
        onUpdateTeam({ ...team, athletes: team.athletes.filter(athlete => athlete.id !== overlay.athlete.id) });
        setRosterStatus(`${overlay.athlete.name} salió de la lista del equipo.`);
      } else if (overlay.type === 'routine' && team) {
        const routine = await addRoutine(team.id, value('name'), data.getAll('athlete').map(Number));
        onUpdateTeam({ ...team, routines: [...team.routines, { id: routine.id, name: routine.name }] });
        onNewRoutine(routine);
      }
      setOverlay(null);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  const footer = (label: string, destructive = false) => <footer className="modal-footer">
    <button className="btn btn-quiet" type="button" disabled={busy} onClick={close}>Cancelar</button>
    <button className={destructive ? 'btn btn-danger' : 'btn btn-main'} type="submit" disabled={busy}>{busy ? 'Guardando…' : label}{label === 'Enviar invitación' && <ArrowRight size={15} />}</button>
  </footer>;
  const problem = error && <p className="error-text" role="alert">{error}</p>;

  const noTeam = <p className="empty">{teamPending ? 'Cargando equipo…' : 'Selecciona un equipo para ver sus datos.'}</p>;

  return <>
    {page !== 'coaches' && <>
      <SectionTitle club={club.name} title="Equipos" description={club.city || undefined}
        action={isAdmin && <button className="btn btn-main" onClick={() => show({ type: 'team' })}><Plus size={18} /> Nuevo equipo</button>} />
      <div className="teams-board">
      {teams.length === 0 ? <div className="table-panel"><p className="empty">Todavía no hay equipos en este club.</p></div> :
        <TeamCards teams={teams} overview={overview} selected={team} onChoose={onChooseTeam} />}
      {selectedTeam && <section id="team-workspace" className="team-workspace" aria-label={teamLabel}>
        <header className="team-workspace-title">
          <h2>{selectedTeam.name}</h2><span className="chip">{selectedTeam.level}</span>
        </header>
        <div className="team-section-switch" role="group" aria-label="Contenido del equipo">
          <button type="button" aria-pressed={section === 'athletes'} onClick={() => onTeamSection('athletes')}>Deportistas</button>
          <button type="button" aria-pressed={section === 'routines'} onClick={() => onTeamSection('routines')}>Rutinas</button>
        </div>
        {section === 'athletes' ? <>
          <div className="team-workspace-tools">
            <label className="roster-search"><Search size={16} aria-hidden="true" /><span className="sr-only">Buscar deportista</span>
              <input type="search" placeholder="Buscar por nombre o número" value={search} onChange={event => setSearch(event.target.value)} />
            </label>
            {canEdit && <button className="btn btn-main" onClick={() => show({ type: 'athlete' })}><Plus size={17} /> Añadir deportista</button>}
          </div>
          {rosterStatus && <p className="roster-status" role="status">{rosterStatus}</p>}
          <div className="table-panel" aria-label="Deportistas del equipo">
            {!team ? noTeam : !athletes.length ? <p className="empty">Este equipo todavía no tiene deportistas.</p> :
              !shownAthletes.length ? <p className="empty">No encontramos deportistas con esa búsqueda.</p> :
                <table className="club-table">
                  <thead><tr><th className="number-col" scope="col">N.º</th><th scope="col">Deportista</th><th scope="col"><span className="sr-only">Acciones</span></th></tr></thead>
                  <tbody>{shownAthletes.map(athlete => <tr key={athlete.id}>
                    <td className="athlete-number">{athleteNumber(athlete.number)}</td><td><Person name={athlete.name} /></td>
                    <td className="row-action">{canEdit && <div className="athlete-actions">
                      <button className="btn btn-quiet" onClick={() => show({ type: 'rename', athlete })}>Editar<span className="sr-only"> {athlete.name}</span></button>
                      <button className="btn btn-remove" onClick={() => show({ type: 'remove', athlete })}>Retirar<span className="sr-only"> a {athlete.name}</span></button>
                    </div>}</td>
                  </tr>)}</tbody>
                </table>}
          </div>
        </> : <>
          {canEdit && <div className="team-workspace-tools tools-end"><button className="btn btn-main" onClick={() => show({ type: 'routine' })} disabled={!athletes.length}><Plus size={17} /> Nueva rutina</button></div>}
          <div className="table-panel" aria-label="Rutinas del equipo">
            {!team ? noTeam : !team.routines.length ? <p className="empty">{athletes.length ? 'Este equipo todavía no tiene rutinas.' : 'Añade deportistas para crear una rutina.'}</p> :
              <table className="club-table"><thead><tr><th scope="col">Rutina</th><th scope="col"><span className="sr-only">Acciones</span></th></tr></thead>
                <tbody>{team.routines.map(routine => <tr key={routine.id}>
                  <td><strong>{routine.name}</strong></td>
                  <td className="row-action"><button className="btn btn-quiet" onClick={() => onOpenRoutine(routine.id)} disabled={pendingRoutine !== null}>
                    {pendingRoutine === routine.id ? 'Abriendo…' : 'Abrir rutina'}<span className="sr-only"> {routine.name}</span><ArrowUpRight size={14} />
                  </button></td>
                </tr>)}</tbody>
              </table>}
          </div>
        </>}
      </section>}
      </div>
    </>}

    {page === 'coaches' && <>
      <SectionTitle club={club.name} title="Entrenadores" description={`Asigna entrenadores a los equipos de ${club.name}.`}
        action={isAdmin && <button className="btn btn-main" onClick={() => show({ type: 'invite' })} disabled={!clubDetail?.teams.length}>
          <UserPlus size={17} /> Invitar entrenador
        </button>} />
      <section className="table-panel" aria-label="Entrenadores">
        {!clubDetail ? <p className="empty">Cargando entrenadores…</p> :
          !clubDetail.coaches.length ? <p className="empty">{allTeams.length ? 'Todavía no hay entrenadores asignados.' : 'Crea un equipo para invitar a tu primer entrenador.'}</p> :
          <table className="club-table">
            <thead><tr><th scope="col">Entrenador</th><th scope="col">Equipos y niveles</th><th scope="col">Estado</th><th scope="col"><span className="sr-only">Acciones</span></th></tr></thead>
            <tbody>{clubDetail.coaches.map(coach => <tr key={coach.id}>
              <td><Person name={coach.name} email={coach.email} /></td>
              <td>{coach.teams.map(item => <span className="coach-team" key={item.id}>{item.name} · {item.level}</span>)}</td>
              <td><span className={coach.teams.length || coach.is_club_admin ? 'chip good' : 'chip'}>
                {coach.is_club_admin ? 'Dirección' : coach.teams.length ? 'Activo' : 'Sin acceso'}
              </span></td>
              <td className="row-action">{isAdmin && !coach.is_club_admin &&
                <button className="btn btn-quiet" onClick={() => show({ type: 'coach', coach })}>Editar acceso</button>}</td>
            </tr>)}</tbody>
          </table>}
      </section>
      {Boolean(clubDetail?.invitations.length) && <section className="invitation-list" aria-labelledby="invitation-heading">
        <h2 id="invitation-heading">Invitaciones</h2>
        <div className="table-panel"><table className="club-table">
          <thead><tr><th scope="col">Correo electrónico</th><th scope="col">Equipos y niveles</th><th scope="col">Estado</th><th scope="col"><span className="sr-only">Acciones</span></th></tr></thead>
          <tbody>{clubDetail?.invitations.map(invitation => <tr key={invitation.id}>
            <td>{invitation.email}</td>
            <td>{invitation.teams.map(item => <span className="coach-team" key={item.id}>{item.name} · {item.level}</span>)}</td>
            <td><span className={`chip ${invitation.status === 'pending' ? 'pending' : invitation.status === 'accepted' ? 'good' : ''}`}>{statusNames[invitation.status]}</span></td>
            <td className="row-action">{isAdmin && invitation.status === 'pending' &&
              <button className="btn btn-quiet" onClick={() => show({ type: 'revoke', invitation })}>Revocar</button>}</td>
          </tr>)}</tbody>
        </table></div>
      </section>}
    </>}

    {overlay?.type === 'team' && <Dialog title="Nuevo equipo" eyebrow={club.name} onClose={close}>
      <form className="form-stack" onSubmit={submit}>
        <label className="field">Nombre del equipo<input name="name" required maxLength={100} placeholder="Halcones" autoFocus /></label>
        <label className="field">Nivel<input name="level" required maxLength={50} placeholder="Nivel 1" /></label>
        {problem}{footer('Crear equipo')}
      </form>
    </Dialog>}

    {(overlay?.type === 'athlete' || overlay?.type === 'rename') &&
      <Dialog title={overlay.type === 'rename' ? 'Editar deportista' : 'Añadir deportista'} eyebrow={teamLabel || undefined} onClose={close}
        subtitle={overlay.type === 'rename' ? 'Actualiza el nombre que aparece en la lista y en el editor.' : undefined}>
        <form className="form-stack" onSubmit={submit}>
          <label className="field">Nombre del deportista
            <input name="name" required maxLength={100} defaultValue={overlay.type === 'rename' ? overlay.athlete.name : undefined} autoFocus />
          </label>
          <label className="field">Número en el equipo
            {overlay.type === 'rename' ?
              <input name="number" value={athleteNumber(overlay.athlete.number)} readOnly /> :
              <input name="number" type="number" min={1} max={32767} defaultValue={nextNumber} required />}
          </label>
          {overlay.type === 'rename' && <p className="notice">El nuevo nombre aparecerá en las rutinas del deportista. Conserva su número y sus posiciones guardadas.</p>}
          {problem}{footer(overlay.type === 'rename' ? 'Guardar cambios' : 'Añadir deportista')}
        </form>
      </Dialog>}

    {overlay?.type === 'remove' && <Dialog title="Retirar deportista" eyebrow={teamLabel}
      subtitle={`${overlay.athlete.name} saldrá de la lista del equipo y no aparecerá al crear una rutina.`} onClose={close}>
      <form className="form-stack" onSubmit={submit}>
        <p className="notice">Sus posiciones y participación en las rutinas existentes se conservarán.</p>
        {problem}{footer('Retirar deportista', true)}
      </form>
    </Dialog>}

    {overlay?.type === 'routine' && <Dialog title="Nueva rutina" eyebrow={teamLabel || undefined} onClose={close}>
      <form className="form-stack" onSubmit={submit}>
        <label className="field">Nombre de la rutina<input name="name" required maxLength={100} autoFocus /></label>
        <fieldset className="participant-fieldset">
          <legend>Participantes</legend>
          <div className="participant-list">{athletes.map(athlete => <label key={athlete.id}>
            <input name="athlete" type="checkbox" value={athlete.id} defaultChecked />
            <span>{athleteNumber(athlete.number)} · {athlete.name}</span>
          </label>)}</div>
        </fieldset>
        {problem}{footer('Crear rutina')}
      </form>
    </Dialog>}

    {overlay?.type === 'invite' && <Dialog title={invited ? 'Invitación creada' : 'Invitar entrenador'} eyebrow={club.name} onClose={close} drawer
      subtitle={invited ? undefined : 'Invita a un entrenador a los equipos que gestiona.'}>
      {invited ? <div className="form-stack">
        <p className="notice">{invited.delivery === 'email' ? `Enviamos la invitación a ${invited.invitation.email}.` : `Comparte este enlace con ${invited.invitation.email}.`}</p>
        <label className="field">Enlace de invitación<input ref={linkField} value={invited.invitation_url} readOnly /></label>
        <button className="btn btn-main" type="button" onClick={copyLink}><Copy size={16} /> Copiar enlace</button>
        {copied && <p role="status">{copied}</p>}
        <footer className="modal-footer"><button className="btn btn-quiet" onClick={close}>Cerrar</button></footer>
      </div> : <form className="form-stack" onSubmit={submit}>
        <label className="field">Correo electrónico<input name="email" type="email" required maxLength={254} autoFocus /></label>
        <TeamChoices options={allTeams} selected={selectedTeams} setSelected={setSelectedTeams} />
        <p className="notice">El entrenador solo tendrá acceso a los equipos seleccionados.</p>
        {problem}{footer('Enviar invitación')}
      </form>}
    </Dialog>}

    {overlay?.type === 'coach' && <Dialog title="Editar acceso" eyebrow={club.name} subtitle={overlay.coach.email || overlay.coach.name} onClose={close} drawer>
      <form className="form-stack" onSubmit={submit}>
        <TeamChoices options={allTeams} selected={selectedTeams} setSelected={setSelectedTeams} />
        {!selectedTeams.length && <p className="notice">Al guardar, el entrenador perderá el acceso a los equipos de este club.</p>}
        {problem}{footer('Guardar acceso')}
      </form>
    </Dialog>}

    {overlay?.type === 'revoke' && <Dialog title="Revocar invitación" eyebrow={club.name}
      subtitle={`El enlace de ${overlay.invitation.email} dejará de funcionar.`} onClose={close}>
      <form className="form-stack" onSubmit={submit}>{problem}{footer('Revocar invitación')}</form>
    </Dialog>}
  </>;
}
