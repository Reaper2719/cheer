# Pedana

Editor de formaciones de cheerleading. Cada entrenador entra con su cuenta y trabaja con los deportistas y rutinas de sus equipos. Las formaciones se guardan por octava y el editor reproduce los desplazamientos entre posiciones consecutivas.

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

## Asociar un entrenador a su equipo

En desarrollo, crea un superusuario con `python backend/manage.py createsuperuser` e inicia Django con `PEDANA_DEBUG=1` para usar `http://127.0.0.1:8010/admin/`. Allí puedes crear usuarios, clubes y equipos, y asignar sus membresías. Los roles de entrenador y administrador permiten editar los datos del equipo desde Pedana. El rol de consulta permite verlos y reproducir las formaciones.

## Verificación

Con PostgreSQL disponible y las variables de `.env` exportadas, ejecuta `python backend/manage.py test`. Para comprobar la compilación del frontend, ejecuta `npm run build` dentro de `frontend/`.
