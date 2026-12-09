import { ArrowUpRight, Layers3, UsersRound } from 'lucide-react';
import type { Team, TeamDetail, TeamOverview } from './api';
import { athleteNumber } from './Ui';

export type TeamSection = 'athletes' | 'routines';

const colors = ['#e9f78b', '#a9dff7', '#ffc1bc'];
const strips = Array.from({ length: 9 }, (_, index) => index);

function MatPreview({ preview }: { preview: TeamOverview['preview'] | undefined }) {
  return <div className="team-preview">
    <svg viewBox="0 0 270 210" aria-hidden="true">
      {strips.map(index => <rect key={index} x={index * 30} width="30" height="210"
        fill={index % 2 ? '#173ba83b' : '#ffffff09'} stroke="#d6e3ff42" />)}
      <path d="M 0 105 H 270" stroke="#d6e3ff75" strokeDasharray="3 4" />
      {preview?.positions.map((position, index) => {
        const x = 12 + position.x * 246;
        const y = 14 + position.y * 182;
        return <g key={position.number} transform={`translate(${x} ${y})`}>
          <circle r="6.9" fill={colors[Math.floor(index / 4) % colors.length]} />
          <text textAnchor="middle" y="2.2" fontSize="6.15" fontWeight="750" fill="#141e36">{athleteNumber(position.number)}</text>
        </g>;
      })}
    </svg>
    {!preview && <span className="team-preview-empty">Sin formación guardada</span>}
    <span className="team-preview-front" aria-hidden="true">↓ Frente</span>
  </div>;
}

export function TeamCards({ teams, overview, selected, onChoose }: {
  teams: Team[];
  overview: TeamOverview[];
  selected: TeamDetail | null;
  onChoose: (id: number, section: TeamSection) => void;
}) {
  const byTeam = new Map(overview.map(item => [item.id, item]));
  return <div className="team-cards" aria-label="Equipos del club">
    {teams.map(team => {
      const details = byTeam.get(team.id);
      const active = selected?.id === team.id;
      const athleteCount = active ? selected.athletes.length : details?.athlete_count;
      const routineCount = active ? selected.routines.length : details?.routine_count;
      return <article className="team-card" key={team.id} data-selected={active}>
        <header><h2>{team.name}</h2><span className="chip">{team.level}</span></header>
        <MatPreview preview={details?.preview} />
        <p className="team-preview-caption">{details?.preview
          ? `${details.preview.routine_name} · ${details.preview.octave_name}`
          : 'Vista previa de la pedana'}</p>
        <div className="team-card-actions">
          <button type="button" className="btn btn-quiet" onClick={() => onChoose(team.id, 'athletes')}
            aria-label={`Ver deportistas de ${team.name}`}><UsersRound size={15} /> Deportistas {athleteCount ?? ''}</button>
          <button type="button" className="btn btn-quiet" onClick={() => onChoose(team.id, 'routines')}
            aria-label={`Ver rutinas de ${team.name}`}><Layers3 size={15} /> Rutinas {routineCount ?? ''}<ArrowUpRight size={13} /></button>
        </div>
      </article>;
    })}
  </div>;
}
