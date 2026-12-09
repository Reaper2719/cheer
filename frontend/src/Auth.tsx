import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { acceptInvitation, getInvitation, login, logout } from './api';
import type { Session } from './api';
import './auth.css';

type Invitation = Awaited<ReturnType<typeof getInvitation>>;

type AuthProps = {
  session: Session;
  onSession: (session: Session) => void;
  inviteToken: string | null;
  onLeaveInvite: () => void;
};

const points = [
  [21, 55], [33, 55], [21, 72], [33, 72],
  [46, 33], [57, 33], [46, 52], [57, 52],
  [70, 55], [82, 55], [70, 72], [82, 72],
];

function AuthIllustration() {
  return (
    <aside className="auth-hero" aria-label="Ejemplo de formación">
      <div className="auth-hero-heading">
        <p className="auth-hero-kicker"><i /> Cheerleading <span /> Planeación de rutinas</p>
        <h2>Rutina de<br />competencia</h2>
        <p className="auth-hero-team">Cali Sport <span>/</span> Halcones <span>/</span> Nivel 1</p>
      </div>
      <div className="auth-formation">
        <div className="auth-formation-head"><strong>Vista de formación</strong><span>12 deportistas</span></div>
        <div className="auth-formation-layout">
          <div className="auth-preview" aria-hidden="true">
            <div className="auth-preview-floor">
              <div className="auth-floor-label">Fondo</div>
              <div className="auth-floor-field">
                <div className="auth-floor-strips">{Array.from({ length: 9 }, (_, i) => <i key={i} />)}</div>
                {points.map(([left, top], i) => <span key={i}
                  className={'auth-floor-player player-color-' + Math.floor(i / 4)}
                  style={{ left: left + '%', top: top + '%' }}>
                  {String(i + 1).padStart(2, '0')}
                </span>)}
                <div className="auth-floor-label auth-floor-front">↓ Frente · Jueces</div>
              </div>
              <div className="auth-floor-numbers">{Array.from({ length: 9 }, (_, i) => <span key={i}>{i + 1}</span>)}</div>
            </div>
            <div className="auth-preview-timeline"><span>03&nbsp; Partner</span><span className="current">04&nbsp; Transición</span><span>05&nbsp; Baile</span></div>
          </div>
          <div className="auth-formation-copy">
            <p className="auth-formation-kicker">Halcones <span>/</span> Nivel 1</p>
            <h3>Transición<br />a baile</h3>
            <div className="auth-transition"><strong>Octavas 04 → 05</strong><p>Del partner al baile, con las posiciones numeradas de todo el equipo.</p></div>
          </div>
        </div>
      </div>
    </aside>
  );
}

function authError(failure: unknown) {
  return failure instanceof Error ? failure.message : 'No se pudo completar la solicitud.';
}

function Submit({ busy, label }: { busy: boolean; label: string }) {
  return <button type="submit" className="auth-submit" disabled={busy}>
    {busy ? 'Un momento…' : label} <ArrowRight size={16} aria-hidden="true" />
  </button>;
}

function AuthField({
  name, label, type = 'text', placeholder, autocomplete, defaultValue, minLength, maxLength,
}: {
  name: string;
  label: string;
  type?: string;
  placeholder?: string;
  autocomplete?: string;
  defaultValue?: string;
  minLength?: number;
  maxLength?: number;
}) {
  return (
    <label className="auth-field">{label}
      <input name={name} type={type} placeholder={placeholder} autoComplete={autocomplete}
        defaultValue={defaultValue} minLength={minLength} maxLength={maxLength} required />
    </label>
  );
}

export function Auth({ session, onSession, inviteToken, onLeaveInvite }: AuthProps) {
  const [lookup, setLookup] = useState<{ token: string; invitation: Invitation | null; error: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!inviteToken) return;
    let cancelled = false;
    getInvitation(inviteToken).then(invitation => {
      if (!cancelled) setLookup({ token: inviteToken, invitation, error: '' });
    }).catch(failure => {
      if (!cancelled) setLookup({ token: inviteToken, invitation: null, error: authError(failure) });
    });
    return () => { cancelled = true; };
  }, [inviteToken]);

  const resolved = lookup?.token === inviteToken ? lookup : null;

  function leaveInvite() {
    setError('');
    onLeaveInvite();
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (failure) {
      setError(authError(failure));
    } finally {
      setBusy(false);
    }
  }

  function submitLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(async () => {
      onSession(await login(String(form.get('username')).trim(), String(form.get('password'))));
    });
  }

  function submitInvite(event: FormEvent<HTMLFormElement>, token: string) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const details = session.user ? {} : {
      name: String(form.get('name')).trim(),
      password: String(form.get('password')),
    };
    void run(async () => {
      const joined = await acceptInvitation(token, details);
      onSession(joined);
      leaveInvite();
    });
  }

  const alert = error && <p className="auth-error" role="alert">{error}</p>;
  let content: ReactNode;

  if (inviteToken) {
    const invitation = resolved?.invitation;
    const details = invitation && (
      <ul className="auth-memberships" aria-label="Equipos asignados">
        {invitation.teams.map(team => <li key={team.id}><strong>{team.name}</strong><span>{team.level}</span></li>)}
      </ul>
    );
    content = (
      <>
        <p className="auth-eyebrow">Invitación a un club</p>
        <h1>{invitation ? `Únete a ${invitation.club.name}` : 'Invitación a Pedana'}</h1>
        {!resolved ? <p role="status">Consultando invitación…</p> : !invitation ?
          <p className="auth-error" role="alert">{resolved.error}</p> :
          <>
            <p>Invitación para <strong>{invitation.email}</strong>.</p>
            {details}
            {session.user && session.user.email?.toLowerCase() !== invitation.email.toLowerCase() ? (
              <div className="auth-form">
                <p>Sesión iniciada como <strong>{session.user.name || session.user.username}</strong>. Usa la cuenta asociada al correo de la invitación.</p>
                {alert}
                <button type="button" className="auth-link" disabled={busy} onClick={() => {
                  void run(async () => onSession(await logout()));
                }}>Cerrar sesión y usar otra cuenta</button>
              </div>
            ) : !invitation.requires_account && !session.user ? (
              <form className="auth-form" onSubmit={submitLogin}>
                <AuthField name="username" label="Usuario o correo" autocomplete="username" defaultValue={invitation.email} />
                <AuthField name="password" label="Contraseña" type="password" autocomplete="current-password" />
                {alert}
                <Submit busy={busy} label="Iniciar sesión para aceptar" />
              </form>
            ) : (
              <form className="auth-form" onSubmit={event => submitInvite(event, inviteToken)}>
                {session.user ? <p>Sesión iniciada como <strong>{session.user.name || session.user.username}</strong>.</p> :
                  <>
                    <AuthField name="name" label="Nombre" autocomplete="name" maxLength={150} />
                    <AuthField name="password" label="Contraseña" type="password" autocomplete="new-password" minLength={8} maxLength={128} />
                  </>}
                {alert}
                <Submit busy={busy} label="Aceptar invitación" />
                {session.user && <button type="button" className="auth-link" disabled={busy} onClick={() => {
                  void run(async () => onSession(await logout()));
                }}>Cerrar sesión y usar otra cuenta</button>}
              </form>
            )}
          </>}
        <button type="button" className="auth-link auth-back" disabled={busy} onClick={leaveInvite}>Volver a Pedana</button>
      </>
    );
  } else {
    content = (
      <>
        <p className="auth-eyebrow">Espacio del club</p>
        <h1>Inicia sesión</h1>
        <p>Acceso para directores de escuela y entrenadores invitados.</p>
        <form key="login" className="auth-form" onSubmit={submitLogin}>
          <AuthField name="username" label="Usuario o correo" placeholder="Tu usuario o correo" autocomplete="username" />
          <AuthField name="password" label="Contraseña" type="password" placeholder="Tu contraseña" autocomplete="current-password" />
          {alert}
          <Submit busy={busy} label="Entrar a Pedana" />
        </form>
        <p className="auth-alternate">Si eres entrenador, solicita acceso al director de tu club.</p>
      </>
    );
  }

  return (
    <main className="auth-shell">
      <section className="auth-main">
        <div className="auth-logo"><span aria-hidden="true"><i /><i /><i /></span>Pedana</div>
        <div className="auth-content">{content}</div>
      </section>
      <AuthIllustration />
    </main>
  );
}
