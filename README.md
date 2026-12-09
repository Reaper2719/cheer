# Pedana

Editor de formaciones de cheerleading. Los directores de escuela gestionan sus equipos e invitan a entrenadores por nivel. Cada entrenador trabaja con los deportistas y rutinas de sus equipos. Las formaciones se guardan por octava y el editor reproduce los desplazamientos entre posiciones consecutivas.

## Arquitectura

- `backend/` contiene Django y Django REST Framework. Las membresías otorgan acceso por equipo. PostgreSQL guarda participantes, octavas y coordenadas normalizadas.
- `frontend/` contiene React, TypeScript y Tailwind. La pedana usa SVG. La animación se calcula en el navegador y Vite reenvía `/api` a Django bajo el mismo origen.
- `compose.yaml` inicia PostgreSQL para desarrollo.

## Entorno local

Requiere Python 3.12, Node 22 o posterior y Docker Compose.

1. Copia `.env.example` a `.env` y define valores propios para `PEDANA_DB_PASSWORD`, `PEDANA_SECRET_KEY` y, para cargar el ejemplo, `PEDANA_DEMO_PASSWORD`.
2. Inicia la base con `docker compose up -d --wait db`.
3. Desde la raíz, ejecuta lo siguiente en una terminal.

   ```sh
   set -a
   . ./.env
   set +a
   python -m venv .venv
   . .venv/bin/activate
   pip install -r backend/requirements.txt
   python backend/manage.py migrate
   python backend/manage.py seed_demo
   python backend/manage.py runserver 127.0.0.1:8010
   ```

4. En otra terminal ejecuta `cd frontend && npm ci && npm run dev` y abre la dirección que muestra Vite. El usuario de ejemplo es `diego` y la contraseña es la que configuraste en `PEDANA_DEMO_PASSWORD`. La segunda cuenta, `valeria`, permite revisar el aislamiento entre equipos.

## Clubes, invitaciones y edición de deportistas

1. Desde **Django Admin**, crea la cuenta del director en **Usuarios**. Luego crea o abre el club y añade esa cuenta en **Directores de escuela**. Una vez asignada, esa persona inicia sesión en Pedana.
2. Desde **Equipos**, el director crea un equipo e indica su nivel. En **Entrenadores → Invitar entrenador**, selecciona sus equipos y genera la invitación. En local, copia el enlace para probarlo en otro perfil o ventana privada del mismo navegador.
3. Abre **Deportistas** en la tarjeta del equipo para buscar, editar nombres o retirar integrantes. Los retirados se conservan en las rutinas existentes y se excluyen de las nuevas. Desde Django Admin se pueden volver a activar cuando su número esté libre. Abre **Rutinas** en la misma tarjeta para acceder a las formaciones.

Las invitaciones duran siete días y se pueden usar una vez. Para compartirlas con entrenadores en otros dispositivos, configura `PEDANA_PUBLIC_ORIGIN` con la URL de una instalación a la que todos puedan entrar. Activa el envío por correo con `PEDANA_SEND_INVITATION_EMAIL=1` y configura `PEDANA_EMAIL_HOST`, `PEDANA_EMAIL_PORT`, `PEDANA_EMAIL_HOST_USER`, `PEDANA_EMAIL_HOST_PASSWORD` y `PEDANA_FROM_EMAIL`. Por defecto el correo usa TLS. Para SMTP con SSL, usa `PEDANA_EMAIL_USE_TLS=0` y `PEDANA_EMAIL_USE_SSL=1`.

## Administración de Django

Con las variables de la base cargadas en la terminal, crea tu cuenta de plataforma con `python backend/manage.py createsuperuser`. Abre [http://127.0.0.1:8010/admin/](http://127.0.0.1:8010/admin/) mientras Django está corriendo. Para cargar el tema y los recursos del admin en desarrollo, inicia Django con `PEDANA_DEBUG=1`. El panel global está reservado a superusuarios de Django. Desde ahí puedes administrar usuarios, permisos, clubes, equipos, membresías, deportistas y datos de rutinas. El registro de cambios del panel corresponde a las operaciones hechas en Django Admin.

Si vienes de la versión anterior, conserva tu `.env` y tu volumen de PostgreSQL. Luego de actualizar el código, ejecuta `python backend/manage.py migrate`. Si usas la demo, ejecuta también `python backend/manage.py seed_demo` para habilitar a Diego como administrador de Cali Sport.

## Verificación

Con PostgreSQL disponible y las variables de `.env` exportadas, ejecuta `python backend/manage.py test teams accounts routines`. Para comprobar la compilación del frontend, ejecuta `npm run build` dentro de `frontend/`.
