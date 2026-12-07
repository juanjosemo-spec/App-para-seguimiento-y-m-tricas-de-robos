# Control Robos Minigranjas

Registro de robos en las minigranjas. Reemplaza la versión en Apps Script.
No gestiona seguros, denuncias ni estados de caso: solo qué se robó, dónde, cuándo y si había vigilancia.

- **Backend:** Django + Django REST Framework (`backend/`)
- **Frontend:** React + Vite (`frontend/`)
- **Minigranjas:** se sincronizan desde Solarverse (`project_management/v2`). El token vive solo en el servidor.

```
backend/
  config/            settings, urls
  robos/
    models.py        Granja, Evento, ElementoRobado, Bitacora
    solarverse.py    cliente de la API de Solarverse
    services.py      sincronización, dashboard, análisis de vigilancia
    views.py         API REST
    management/commands/
      cargar_granjas.py          carga las 69 granjas iniciales y el grupo Editores
      sincronizar_solarverse.py  trae los proyectos de Solarverse
frontend/
  src/pages/         Dashboard, Eventos (+ formulario), Granjas, Login
  src/components/    Modal, gráficas, badges
```

## Requisitos

- Python 3.12 o 3.13 (Django aún no certifica 3.15)
- Node.js 20 o superior

Este equipo tiene restringida la instalación de software. Para correrlo hace falta un equipo o servidor
con Python y Node, o pedir a TI que los instale.

## Puesta en marcha (desarrollo)

### 1. Backend

```powershell
cd backend
py -3.13 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
```

Edita `backend/.env`: pon una `DJANGO_SECRET_KEY` larga y el `SOLARVERSE_TOKEN`.

```powershell
python manage.py makemigrations robos
python manage.py migrate
python manage.py cargar_granjas
python manage.py createsuperuser
python manage.py runserver
```

### 2. Frontend (otra terminal)

```powershell
cd frontend
npm install
npm run dev
```

Abre http://localhost:5173 e ingresa con el usuario creado. Vite redirige `/api` a Django en el puerto 8000.

## Solarverse

Endpoint: `GET /solarverse/project_management/v2/` (paginado, `count/next/results`). Solo se toman los
proyectos con `is_minifarm = true`. De cada uno se guarda:

| Solarverse | Granja |
|---|---|
| `id` | `solarverse_id` |
| `name` ("Minigranja 0095 - La Jagua de Ibirico Norte") | `nombre_solarverse`. Las granjas nuevas usan el nombre sin prefijo; las de la lista local conservan su nombre ("Girón Sur 1") |
| `investors` (hoy llega solo como IDs: `[72, 73]`) | `inversores_ids`. El `inversor` local se conserva; las granjas nuevas usan el portafolio |
| `state_description`, `execution_phase_description` | `estado_proyecto` (Construcción, Operación y Mantenimiento…), `fase_ejecucion` |
| `city`, `department`, `address` | `municipio`, `departamento`, `direccion` |
| `plant_code`, `lat`, `lon` | `codigo_planta`, `latitud`, `longitud` |
| `portfolio.name`, `grid_operator.name` | `portafolio`, `operador_red` |
| todo el objeto | `datos_solarverse` (JSON) |

Pasos recomendados la primera vez:

```powershell
python manage.py sincronizar_solarverse --muestra
```

```powershell
python manage.py sincronizar_solarverse --simular
```

```powershell
python manage.py sincronizar_solarverse
```

`--muestra` imprime un proyecto crudo y cómo se interpretó. `--simular` lista, sin guardar nada, qué granja
local se enlazaría con cada proyecto, cuáles se crearían nuevas y cuáles quedarían sin enlazar.
También se puede sincronizar desde la app: Minigranjas, botón *Sincronizar con Solarverse* (solo administradores).

Cómo empareja:
1. Por `solarverse_id` si la granja ya está enlazada.
2. Si no, por parecido de nombre contra las granjas cargadas con `cargar_granjas`:
   - los números deben coincidir ("Girón Sur 1" nunca se enlaza con "Girón Sur 2"), y sin número equivale a 1
     (en Solarverse la primera unidad no lleva número: "Girón Sur");
   - si ambos tienen punto cardinal deben compartirlo; si solo uno lo tiene se acepta
     ("Tamalameque 2" con "Tamalameque Oriente 2");
   - ignora tildes, mayúsculas, paréntesis, orden de palabras, palabras pegadas ("Sabana Larga" con "Sabanalarga")
     y errores de digitación ("Curuamani" con "Curumaní"); los nombres con "/" se comparan por partes;
   - desempata por inversor o portafolio.
3. Si no encuentra ninguna, crea la granja, salvo que el proyecto esté en un estado de
   `SOLARVERSE_ESTADOS_EXCLUIDOS` (por defecto 5, Debida diligencia).

Con los datos reales (noviembre de 2026): 118 proyectos, 65 de las 69 granjas locales se enlazan solas,
40 se crearían nuevas y 13 en Debida diligencia no se crean. Quedan sin enlazar SIA / Galapa 1, Skandia / Coddazi,
COX / Chinú Sur 1 y Bancolombia Renting / San Luis del Sincé 3, porque Solarverse no tiene un proyecto equivalente
visible para el token. Se enlazan a mano si aparece: ficha de la granja, *Editar*, campo *ID Solarverse*.

Solarverse manda en ubicación, código, portafolio y etapa. Nombre e inversor de las granjas de la lista local se
conservan. La sincronización nunca modifica los datos de vigilancia (vigilante, costo, fecha de retiro).

Para limitar qué proyectos se traen: `SOLARVERSE_PORTFOLIO_ID`, `SOLARVERSE_INVESTOR_ID` o
`SOLARVERSE_FILTERS` (formato `key__lookup:valor;key2__lookup:valor2`) en el `.env`.

El token debe pertenecer a un usuario de Solarverse con las minigranjas asignadas; si no, la API responde
"Sin proyectos asociados al usuario en sesión" y la sincronización se detiene con ese mensaje.

Para sincronizar cada noche en Windows, crea una tarea en el Programador de tareas que ejecute:

```
C:\ruta\backend\.venv\Scripts\python.exe C:\ruta\backend\manage.py sincronizar_solarverse
```

## Usuarios y permisos

| Rol | Cómo se asigna | Puede |
|---|---|---|
| Lector | Usuario activo sin grupo | Ver todo |
| Editor | Grupo `Editores` | Registrar y editar robos |
| Administrador | `is_staff` (Staff status) | Todo lo anterior, administrar granjas, eliminar robos, sincronizar, ver la bitácora |

Los usuarios se crean en http://localhost:8000/admin/.

Cada creación, edición y eliminación queda en la **Bitácora** con usuario, fecha y los campos que cambiaron.
Las fotos y documentos no se suben: cada robo guarda un enlace a su carpeta de Drive.

## Análisis de vigilancia

En Minigranjas, para cada granja a la que se le retiró la vigilancia, registra la **fecha de retiro** y deja el
**costo mensual** que tenía. El Dashboard compara:

- robos en el periodo posterior al retiro frente a un periodo de igual duración anterior,
- valor robado desde el retiro frente al ahorro acumulado en vigilancia,
- balance (ahorro menos pérdidas). Un balance negativo indica que los robos ya costaron más de lo que se ahorró.

## Producción

```powershell
cd frontend
npm run build                 # genera frontend/dist con base /static/
cd ..\backend
python manage.py collectstatic --noinput
```

Con `DJANGO_DEBUG=False`, Django sirve la app React desde `/` y los archivos estáticos con WhiteNoise.
En Windows puede correr con `waitress` (`pip install waitress`, luego
`waitress-serve --port=8000 config.wsgi:application`); en Linux, con `gunicorn`.
Para varios usuarios simultáneos se recomienda PostgreSQL (`DB_ENGINE=postgres` en `.env`).

## API

Todas las rutas exigen `Authorization: Token <token>` salvo el login.

| Método | Ruta | Descripción |
|---|---|---|
| POST | `/api/auth/login/` | `{usuario, clave}` devuelve token y permisos |
| POST | `/api/auth/logout/` | Invalida el token |
| GET | `/api/auth/yo/` | Usuario actual |
| GET | `/api/opciones/` | Catálogos (tipos, estados, inversores) |
| GET | `/api/analisis/?desde=&hasta=&agrupacion=dia\|semana\|mes\|trimestre&comparar=anterior\|anio_anterior\|ninguno` | Análisis por período con comparación. Filtros: `inversor, portafolio, granja, tipo, vigilante` |
| GET/POST | `/api/eventos/` | Filtros: `q, granja, inversor, desde, hasta, tipo, vigilante` |
| GET/PUT/PATCH/DELETE | `/api/eventos/{id}/` | |
| GET/POST | `/api/granjas/` | Filtros: `q, inversor, vigilante, activa` |
| GET/PATCH/DELETE | `/api/granjas/{id}/` | |
| GET | `/api/granjas/{id}/eventos/` | Historial de robos de la granja |
| POST | `/api/granjas/sincronizar/` | Sincroniza con Solarverse |
| GET | `/api/bitacora/?entidad=&entidad_id=` | Últimos 500 cambios |
| GET | `/api/solarverse/proyectos/?q=&page=` | Consulta directa a Solarverse (diagnóstico) |
