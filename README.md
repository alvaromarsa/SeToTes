# SeToTes

Tienda online de tote bags, neceseres, fundas y telas. Aplicación completa con frontend en Angular, API REST en Node/Express y base de datos PostgreSQL: catálogo por categorías, carrito persistente, pedidos con control de stock y un panel de administración para gestionar productos y pedidos.

## Stack

| Capa | Tecnologías |
| --- | --- |
| Frontend | Angular 21 (componentes standalone, control flow `@if`/`@for`), RxJS, formularios reactivos, Tailwind CSS 4 |
| Backend | Node.js, Express 5 (CommonJS), `pg` con SQL escrito a mano, argon2, jsonwebtoken, cookie-parser, cors, dotenv |
| Base de datos | PostgreSQL 16 |

## Funcionalidades

**Clientes**
- Catálogo con una página por categoría (`/categoria/<slug>`; las URL antiguas `/bolsas`, `/neceseres`, `/fundas` y `/telas` redirigen) y subcategorías de un nivel, con página intermedia, «Ver todo» (`/categoria/<slug>/todo`) y miga de pan.
- Registro e inicio de sesión. Contraseñas con hash argon2.
- Perfil de usuario editable (nombre, teléfono, email, dirección, ciudad y código postal).
- Cambiar la contraseña desde el perfil: pide la actual y cierra la sesión en los demás dispositivos (la actual sigue abierta), con un aviso por email.
- Carrito guardado en la base de datos: añadir productos, cambiar cantidades y quitarlos, con comprobación de stock.
- Telas: en los productos que lo permiten, el cliente elige la tela (círculos con la foto); el mismo producto en dos telas son dos líneas del carrito y la tela queda guardada en el pedido.
- Checkout con datos de envío y gastos de envío fijos.
- Historial de pedidos y detalle de cada pedido.
- Portada con «Novedades»: los 4 productos más recientes de la tienda.

**Administración** (rol `admin`)
- Crear y editar productos (nombre, precio, stock, color, categoría o subcategoría y «Se puede elegir tela»).
- Telas (`/adminpanel/fabrics`): crear con foto, renombrar, cambiar la foto, activar o desactivar, reordenar y borrar (solo si no están en ningún carrito).
- Crear, renombrar y borrar categorías y subcategorías (`/adminpanel/categories`): los cambios aparecen al momento en la navbar, el catálogo y el formulario de productos. Al renombrar, la URL cambia y la antigua sigue llevando a la nueva; solo se borran categorías sin productos ni subcategorías. Crear la primera subcategoría de una categoría con productos los mueve a ella (con confirmación).
- Listado de todos los pedidos con filtro por estado, y detalle con datos del cliente y del envío.
- Cambio de estado de los pedidos según transiciones permitidas. Al cancelar un pedido se devuelve el stock.

## Puesta en marcha

Requisitos: Node.js, npm, Angular CLI y PostgreSQL.

### 1. Base de datos

```bash
createdb -U <usuario> totebag_db
psql -U <usuario> -d totebag_db -f backend/database/schema.sql
psql -v ON_ERROR_STOP=1 -U <usuario> -d totebag_db -f backend/database/seed.sql
```

`seed.sql` crea las 4 categorías iniciales y es **solo para una BD nueva** (nunca sobre una con datos reales). Más detalles sobre migraciones y cómo regenerar el esquema en [backend/database/README.md](backend/database/README.md).

### 2. Backend (http://localhost:3000)

```bash
cd backend
npm install
cp .env.example .env   # y rellena los valores reales
npm run dev            # node --watch: se reinicia al guardar cambios
```

Para arrancarlo sin recarga automática: `npm start`. Pruebas: `npm test` (ver «Pruebas del backend» más abajo).

El servidor no arranca si falta `JWT_SECRET` en `backend/.env`.

Variables de entorno (todas en [backend/.env.example](backend/.env.example)):

| Variable | Uso |
| --- | --- |
| `PORT` | Puerto del backend (por defecto `3000`). |
| `NODE_ENV` | `production` activa la cookie `secure` y hace obligatoria `CORS_ORIGIN`. |
| `CORS_ORIGIN` | Orígenes permitidos por CORS, separados por comas (`https://a.com,https://b.com`). En desarrollo, si no se define, se usa `http://localhost:4200`. En producción el servidor no arranca sin ella. No se admite `*` porque las peticiones llevan credenciales. |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | Conexión a PostgreSQL. |
| `JWT_SECRET` | Secreto para firmar los JWT. Obligatorio. |

### Pruebas del backend

```bash
cd backend
npm test        # node --test "test/**/*.test.js"
```

Las pruebas nunca cargan `backend/.env`: sustituyen `config/env`, `db` y el email por versiones de prueba. Unas no necesitan base de datos (`slugify`, `TRUST_PROXY`). Las de **cambiar la contraseña** (`test/change-password.test.js`) sí: van contra un PostgreSQL de verdad y **se saltan** si no existe la variable `TEST_DATABASE_URL` (en el resumen salen como `skipped`).

Para ejecutarlas, con Docker levantado, desde la raíz del proyecto:

```bash
# 1. PostgreSQL DESECHABLE: solo schema.sql, sin datos, en memoria y en 127.0.0.1:55433
docker compose -p totebag-verify -f docker/test-db/compose.yml up -d --wait

# 2. Pruebas (bash / Git Bash)
cd backend
TEST_DATABASE_URL=postgres://totebag:solo-para-pruebas@127.0.0.1:55433/totebag_db npm test
cd ..

# 3. Borrarlo todo (contenedor y red; los datos estaban en memoria)
docker compose -p totebag-verify -f docker/test-db/compose.yml down -v
```

En PowerShell, el paso 2 es `$env:TEST_DATABASE_URL = 'postgres://totebag:solo-para-pruebas@127.0.0.1:55433/totebag_db'; npm test` (y después `Remove-Item Env:TEST_DATABASE_URL`).

- `TEST_DATABASE_URL` debe apuntar **siempre** a esa BD desechable, nunca a la de desarrollo ni a la de producción: las pruebas crean y borran usuarios (con emails `@cambio-contrasena.test`). Por eso no está en `.env.example`: no la lee la aplicación, solo las pruebas.
- Usa `127.0.0.1` y no `localhost` (en Windows, `localhost` puede ir a IPv6 y no llegar al contenedor).
- El proyecto `totebag-verify` es aparte del `docker-compose.yml` de desarrollo: no toca su base de datos ni sus volúmenes.

Pruebas del frontend: `ng test` (ver CLAUDE.md por el aviso de Windows con la unidad en minúscula).

### 3. Frontend (http://localhost:4200)

Desde la raíz del proyecto:

```bash
npm install
ng serve
```

La URL de la API está en un único sitio: la constante `API_BASE_URL` de `src/app/core/config/api.config.ts`, que sale de `src/environments/`. En desarrollo (`ng serve`) es `http://localhost:3000`; en el build de producción es relativa (`/api/...`), porque Express sirve el frontend y la API desde el mismo origen. Todos los servicios construyen sus URLs a partir de ella (`${API_BASE_URL}/api/...`) y los interceptores reconocen las peticiones a la API por el prefijo `/api/`. En desarrollo, el origen del frontend tiene que estar incluido en `CORS_ORIGIN` del backend.

### 4. Producción en un solo servicio

```bash
npm run start:prod
```

Compila el frontend (`ng build`, configuración de producción) y arranca el backend con `NODE_ENV=production`, que sirve el build de Angular y la API desde el mismo origen, con su propia CSP. La carpeta del build se puede cambiar con `FRONTEND_DIST_DIR`. En producción, `env.js` exige https, `JWT_SECRET` largo, SMTP y Stripe (ver `backend/.env.example`).

Para desplegar en un contenedor (Render), el `Dockerfile` de la raíz compila el frontend y empaqueta el backend con el build en una sola imagen:

```bash
docker build -t setotes .
```

Las variables de entorno se configuran en la plataforma, nunca en la imagen. En Render, la ruta de healthcheck es `/api/health`, y `PORT` la pone la propia plataforma.

### TRUST_PROXY

Los límites de intentos (login, registro, recuperación de contraseña) cuentan por IP (`request.ip`). En Render, el backend está detrás de uno o varios proxies: la conexión llega desde el proxy y la IP del visitante viene en la cabecera `X-Forwarded-For`, a la que cada proxy añade una IP por la derecha. `TRUST_PROXY` es el número de esos proxies en los que Express confía (`app.set('trust proxy', n)`):

- **0** (por defecto): ignora `X-Forwarded-For`. Detrás de un proxy, todos los visitantes tienen la IP del proxy y **comparten el mismo contador**: pocos intentos de unos bloquean a todos. Al arrancar en producción con 0, el servidor lo avisa en el log (`AVISO: TRUST_PROXY=0 en producción…`); arranca igual, porque en un servidor propio sin proxy delante 0 es lo correcto.
- **Mayor que los proxies reales**: Express se cree IPs escritas por el propio cliente, que puede falsear `X-Forwarded-For` y saltarse el límite.
- Nunca `true`.

**Medir el valor correcto en Render** (diagnóstico temporal):

1. En el panel de Render, añade `DEBUG_CLIENT_IP=1` (y deja `TRUST_PROXY` como esté). Render vuelve a desplegar.
2. Abre `https://<tu dominio>/api/health` desde tu navegador y anota tu IP pública (la que te da tu router o cualquier web de «cuál es mi IP»).
3. En los logs de Render busca `[debug-ip]`. Cada petición a `/api/health` escribe una línea, `[debug-ip] {"ip":"…","ips":[…],"xForwardedFor":"…"}` (solo eso: nada de cookies ni de otras cabeceras). Las comprobaciones de salud de la propia Render también escriben la suya; la tuya es la que lleva tu IP en `xForwardedFor`.
4. En `xForwardedFor`, cuenta las posiciones desde la DERECHA hasta tu IP, incluida: ese número es `TRUST_PROXY`. Con `"TU_IP"` es 1; con `"TU_IP, 10.0.0.5"`, 2.
5. Pon ese valor en `TRUST_PROXY` y repite el paso 2: ahora `ip` debe ser tu IP. Comprueba también que no se puede falsear: `curl -H "X-Forwarded-For: 1.2.3.4" https://<tu dominio>/api/health` debe seguir mostrando tu IP en `ip`, no `1.2.3.4` (si sale `1.2.3.4`, el valor es demasiado alto).
6. **Quita `DEBUG_CLIENT_IP`** del panel en cuanto hayas medido. La IP es un dato personal y no debe quedarse en los logs; además, las comprobaciones de salud de Render llenarían el log. Admite solo `1` o `0`: otro valor impide arrancar.

`GET /health` (sin `/api`, el que usa cron-job.org para mantener despierto el servidor) no escribe nada: el diagnóstico está solo en `/api/health`.

## Desarrollo con Docker (opcional)

`docker-compose.yml` levanta PostgreSQL 16.15 y el backend en contenedores. **Solo para desarrollo local: no es una configuración de producción.** El frontend sigue con `ng serve` en la máquina.

```bash
cp .env.docker.example .env.docker      # una vez: rellenar con valores propios (no se versiona)
docker compose up -d --build            # construir y levantar (db + api)
docker compose ps                       # estado: ambos deben estar "healthy"
docker compose logs -f api              # logs del backend (aquí salen los emails en modo console)
docker compose restart api              # reiniciar solo el backend
docker compose down                     # parar; los datos y las imágenes se conservan
docker compose down -v                  # parar y BORRAR la base de datos y las imágenes subidas
```

Aplicar una migración nueva (initdb solo carga `schema.sql` con el volumen vacío):

```bash
docker compose exec -T db psql -1 -v ON_ERROR_STOP=1 -U totebag -d totebag_db < backend/database/migrations/NNN_descripcion.sql
```

Dar rol de administrador a un usuario registrado (la base de datos del compose empieza vacía):

```bash
docker compose exec db psql -U totebag -d totebag_db -c "UPDATE users SET role = 'admin' WHERE email = 'tu@email.com'"
```

- Antes de levantarlo, para el backend local (`npm run dev`): los dos usan el puerto 3000.
- PostgreSQL del compose: `127.0.0.1:5433` (no choca con un PostgreSQL local en el 5432).
- Stripe CLI funciona igual: `stripe listen --events checkout.session.completed,checkout.session.expired --forward-to localhost:3000/api/payments/webhook`.
- `schema.sql` y `seed.sql` solo se cargan la primera vez (volumen vacío). Para empezar de cero: `docker compose down -v`.

### Imágenes en MinIO (compatible con S3)

Por defecto las imágenes se guardan en disco (`STORAGE_DRIVER=local`). Para probar el almacenamiento S3 con MinIO:

```bash
# en .env.docker: STORAGE_DRIVER=s3 (y MINIO_ROOT_* y S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY con valores propios)
docker compose --profile s3 up -d --build
docker compose ps                         # minio-init "Exited (0)" es lo normal: solo se ejecuta una vez
```

- Consola de MinIO: http://127.0.0.1:9001 (usuario `MINIO_ROOT_USER`).
- Las imágenes se descargan desde `http://localhost:9000/totebag-images/products/...` sin credenciales; listar el bucket o escribir sin credenciales está prohibido.
- Pasar las imágenes que ya había en disco: `docker compose exec api node scripts/migrate-images-to-storage.js --dry-run` (simulación) y después sin `--dry-run`. No borra los archivos locales.
- Volver a disco: `STORAGE_DRIVER=local` en `.env.docker` y `docker compose up -d`.
- La imagen de MinIO está congelada (MinIO ya no publica imágenes): solo para desarrollo.

## Estructura

```
.
├── src/app/
│   ├── core/
│   │   ├── config/          # URL base de la API, categoryPath y categoryAllPath
│   │   ├── guards/          # authGuard, adminGuard
│   │   ├── interceptors/    # credenciales y sesión caducada (401)
│   │   ├── models/          # interfaces de datos
│   │   └── services/        # auth, productos, categorías, carrito, pedidos, pedidos (admin)
│   ├── features/            # pantallas, cargadas con lazy loading
│   │   ├── admin/           # rutas hijas: panel, productos, categorías, pedidos, usuarios, ajustes
│   │   ├── catalog/  checkout/  home/  login/  register/
│   │   ├── orders/  order-detail/  shopping-cart/  user-profile/
│   └── shared/
│       ├── components/          # navbar, breadcrumbs (miga de pan), image-lightbox, confirm-dialog…
│       └── utils/form-utils.ts
└── backend/
    ├── app.js               # construye la app Express y monta las rutas
    ├── server.js            # solo arranca el servidor
    ├── db.js                # pool de conexiones PostgreSQL
    ├── config/              # carga de .env y constantes (estados, envío)
    ├── middleware/auth.js   # requireAuth, requireAdmin
    ├── routes/              # auth, products, categories, cart, orders, admin-*
    ├── utils/
    └── database/            # schema.sql, seed.sql y migraciones
```

Los imports del frontend usan los alias `@core/*`, `@features/*` y `@shared/*`.

## Decisiones técnicas

### Transacciones con bloqueo de filas
Crear un pedido es una sola transacción (`BEGIN`/`COMMIT`/`ROLLBACK` sobre un cliente del pool, liberado en `finally`). Las líneas del carrito y sus productos se bloquean con `SELECT … FOR UPDATE OF ci, p`, en orden por id de producto, antes de comprobar el stock. El stock se comprueba y se descuenta agrupado por producto (un producto puede estar en varias líneas, una por tela). Así dos compras simultáneas del último artículo no pueden venderlo dos veces. Dentro de la misma transacción se crea el pedido, se copian las líneas, se descuenta el stock y se vacía el carrito. El cambio de estado de un pedido en administración también bloquea el pedido con `FOR UPDATE` y, si se cancela, devuelve el stock en la misma transacción.

### Precios calculados en el servidor
El cliente solo envía ids de producto, cantidades y datos de envío; nunca precios. Subtotal, gastos de envío y total se calculan en SQL a partir de la tabla `products`, con columnas `numeric`. Cada línea de pedido guarda el nombre y el precio unitario del momento de la compra, de modo que el pedido no cambia si después se edita el producto.

### Sesión en cookie httpOnly
Al iniciar sesión, el backend firma un JWT (HS256, 1 hora) y lo envía en la cookie `access_token` con `httpOnly`, `sameSite: 'lax'` y `secure` en producción. JavaScript no puede leer el token. El id de usuario se obtiene siempre del token, nunca del body, y las consultas de carrito y pedidos filtran por ese usuario. `requireAdmin` comprueba el rol en la base de datos en cada petición.

### Cambiar la contraseña
`PUT /api/auth/me/password` con `{ currentPassword, newPassword }`, solo con sesión iniciada (`requireAuth`; el usuario sale de la cookie). Desde la pantalla de perfil (`/user-profile`).

| Respuesta | Cuándo |
|---|---|
| `200` `{ message }` + cookie nueva | Contraseña cambiada. |
| `400` `{ code: 'WRONG_CURRENT_PASSWORD', message }` | La contraseña actual no es correcta. Es un 400 y no un 401: la sesión sí es válida, y un 401 haría que el frontend la cerrase. |
| `400` `{ message }` | Falta la actual, la nueva no tiene entre 8 y 128 caracteres o es igual a la actual (esto último solo se comprueba DESPUÉS de verificar la actual, para no delatar nada). |
| `401` | Sin sesión o sesión caducada. |
| `409` | La contraseña cambió desde otra sesión entre medias (el `UPDATE` exige el hash leído). |
| `429` | 10 intentos fallidos en 15 minutos de ESE usuario (cuenta por id de usuario, no por IP; los cambios correctos no cuentan). |

- **Sesiones:** el cambio actualiza `users.password_changed_at` y `requireAuth` rechaza cualquier token emitido antes. Así se cierran las sesiones del resto de dispositivos sin tabla de sesiones ni migración. La de este navegador sigue abierta porque la respuesta trae una cookie nueva, con un `iat` que nunca es anterior al cambio (aunque el reloj de PostgreSQL vaya por delante del de Node).
- En la misma transacción se gastan los enlaces de «olvidé mi contraseña» pendientes: uno pedido antes no puede deshacer el cambio.
- **Email:** aviso «Tu contraseña ha sido cambiada» en segundo plano, después de responder. Si el SMTP falla, la contraseña ya está cambiada y el fallo solo queda en el log (con el id de usuario, sin el email).

### Máquina de estados de pedidos
Los estados (`pending`, `paid`, `shipped`, `delivered`, `cancelled`) y sus transiciones válidas están definidos en `backend/config/constants.js`:

```
pending → paid | cancelled
paid    → shipped | cancelled
shipped → delivered
```

`delivered` y `cancelled` son finales. Una transición no permitida devuelve `409`. El detalle de pedido de administración devuelve `allowedStatuses`, y el frontend solo ofrece esas opciones. La base de datos también restringe los valores con un `CHECK`.

### Lazy loading
Todas las pantallas se cargan bajo demanda con `loadComponent`. La zona de administración es un grupo de rutas hijas (`loadChildren`) protegido con `canMatch: [adminGuard]`: el guard decide antes de descargar el código, así que un cliente o un visitante sin sesión nunca lo descarga.

### Categorías dinámicas
Las categorías están en la tabla `categories`, no en el código. `products.category` guarda el slug con una clave ajena a `categories.slug` (`ON UPDATE CASCADE ON DELETE RESTRICT`). Una BD nueva recibe las 4 categorías iniciales con `seed.sql`, que es solo para BD nuevas.

- **Migraciones:**
  - `007_categories.sql`: la tabla (`slug` único, `name`, `position`).
  - `008_category_name_key.sql`: `name_key`, el nombre normalizado y único.
  - `009_category_slug_history.sql`: el slug cambia al renombrar y las direcciones antiguas siguen funcionando.
    - Tabla `category_slugs` (`slug` clave primaria, `category_id` con `ON DELETE CASCADE`): todos los slugs de cada categoría, el actual y los antiguos.
    - Trigger `categories_register_slug` (`AFTER INSERT` en `categories`): toda categoría nueva registra su slug, la cree quien la cree (backend, `seed.sql` o un INSERT a mano).
    - Clave ajena `products_category_fkey` con `ON UPDATE CASCADE`: cambiar el slug arrastra a los productos. Ninguna otra tabla guarda la categoría (el carrito y los pedidos guardan el producto).
- **Regla de los slugs:** un slug, actual o antiguo, no lo usa otra categoría mientras exista la suya (lo garantiza la clave primaria, también con dos peticiones a la vez). Al borrar una categoría, sus slugs se borran con ella y quedan libres: sus enlaces antiguos pasan a «Categoría no encontrada».
- **API** (las de administración, con sesión de admin: `requireAuth` + `requireAdmin`):

  | Endpoint | Qué hace | Respuestas |
  |---|---|---|
  | `GET /api/categories` | Lista pública y PLANA, en orden (`position, id`), cada una con `parentId` (`null` en las de primer nivel) y `previousSlugs` (sus direcciones antiguas, de la más reciente a la más antigua). `no-cache` + ETag: revalida en cada uso y responde `304` si no ha cambiado; crear, renombrar o borrar cambia la respuesta y el ETag. | `200`; `500` con `no-store` |
  | `GET /api/admin/categories` | La misma lista con `productCount` (cuenta también los productos ocultos, que también impiden borrar) y `subcategoryCount`. | `200` |
  | `POST /api/admin/categories` | Crea una con `{ name, parentId?, moveProducts? }` (cualquier otro campo se ignora). El servidor genera el slug (minúsculas, sin tildes, con guiones) y la posición (la última). Con `parentId` (número), una subcategoría de esa categoría de primer nivel. Si esa categoría tiene productos, hace falta `moveProducts: true` para moverlos a la nueva. | `201` con la categoría y `movedProductCount`; `400` nombre no válido o reservado (`login`, `checkout`…), padre inexistente o que es subcategoría, `parentId`/`moveProducts` mal formados; `409` si choca con el nombre, la dirección actual o una antigua de otra («Bolsas», «BOLSÁS» y «bolsas!» chocan), o `409` `{ code: 'PARENT_HAS_PRODUCTS', productCount }` sin `moveProducts` |
  | `PATCH /api/admin/categories/:id` | Renombra con `{ name }` (también subcategorías; `parentId` se ignora: no se mueven). El slug sale del nombre nuevo; si cambia, el anterior pasa a `previousSlugs` y los productos lo siguen. Si no cambia (solo mayúsculas o tildes), el historial no se toca. Guardar el mismo nombre sincroniza una categoría con nombre y dirección desfasados. | `200` con la categoría, `parentId` y `previousSlugs`; `400`; `404`; `409` con un mensaje que dice con qué choca |
  | `DELETE /api/admin/categories/:id` | Borra solo si no tiene productos (ni ocultos) ni subcategorías; lo garantizan las claves ajenas, sin carreras. Sus slugs se liberan. Los pedidos no se ven afectados. | `204`; `400`; `404`; `409` «tiene N productos» (+ `productCount`) o «tiene N subcategorías» (+ `subcategoryCount`) |
  | `GET /api/products?category=<slug>` | Productos visibles de la categoría; con una que tiene subcategorías, los de TODAS ellas («Ver todo»). Acepta también un slug antiguo y devuelve los de la categoría a la que pertenece ahora (resuelto con `category_slugs`, una sola búsqueda por clave primaria). | `200`; `[]` si el slug no existe; `400` si el formato no es válido |
  | `GET /api/products?sort=newest&limit=4` | Los productos visibles más recientes (`created_at DESC, id DESC`; migración 010). `sort` solo admite `newest`; `limit`, de 1 a 24; se combinan con `category`. Sin parámetros, todos los visibles por id, como siempre. Lo usa «Novedades» de la portada. | `200`; `400` si `sort` o `limit` no son válidos |

  Al crear o editar un producto (`POST /api/products`, `PUT /api/products/:id`) se comprueba que su categoría existe (por su slug actual; si no, `400`) y que no tiene subcategorías (`400` «Esa categoría tiene subcategorías: elige una de ellas»; si alguien crea una subcategoría justo a la vez, el trigger de la BD lo rechaza y la API responde `409`).
- **Orden de entrega de la 009:**
  1. Aplicar la 009 en la BD local.
  2. Regenerar `schema.sql` (con `category_slugs` y el trigger).
  3. Commit.
  4. Aplicar la 009 en Neon.
  5. Push (despliegue del backend).

  Con la migración aplicada y el backend anterior todo sigue funcionando (el trigger registra las categorías que se creen entre medias). Si el backend nuevo llegara ANTES que la migración, `GET /api/categories` daría `500` (la tabla `category_slugs` no existe): la tienda se quedaría sin categorías en la navbar y el catálogo, y crear o renombrar también fallaría. Por eso la migración va siempre primero. Más detalles en [backend/database/README.md](backend/database/README.md).
- **Frontend:**
  - `CategoryService` carga la lista una vez en una signal (con un reintento si falla) y la comparten la navbar, el catálogo, el detalle de producto, Novedades y la gestión de productos. Crear, renombrar y borrar desde `/adminpanel/categories` se ve en todas partes sin recargar.
  - Cada categoría vive en `/categoria/<slug>`. Una dirección antigua redirige a la actual sustituyendo la entrada del historial (`replaceUrl`: «atrás» no vuelve a ella), sin pedir productos y sin mostrar «no encontrada» mientras carga la lista. Las URL de antes (`/bolsas`…) redirigen igual, encadenadas.
  - Al renombrar, el formulario enseña la dirección que resultará («Nueva dirección: /categoria/tote-bags. Los enlaces antiguos seguirán funcionando.»).
- **Borrar:** el botón «Borrar» de una categoría con productos no abre la confirmación: explica en la fila cuántos tiene. Sin productos, pide confirmación. Un enlace a una categoría borrada (también las URL antiguas) muestra «Categoría no encontrada» con un enlace a la portada, y la tienda funciona aunque no quede ninguna (Gestionar productos avisa de que hay que crear una antes).
- **Muchas categorías:** la fila de la navbar se desplaza en horizontal, con un degradado en el borde por el que queda más, y el tabulador lleva la vista hasta la categoría enfocada.
- **Pendiente:** reordenar y ocultar categorías; y, con más de 6 u 8, una página «Ver todas» o un menú desplegable.

### Subcategorías
Las categorías pueden tener subcategorías de **un solo nivel** (categoría → subcategoría; una subcategoría no puede tener subcategorías). La URL es plana, `/categoria/<slug>`, también para las subcategorías: el slug (y el nombre) siguen siendo únicos en toda la tienda, y el historial de slugs y sus redirecciones funcionan igual.

- **Regla de hoja:** un producto solo puede estar en una categoría sin subcategorías. Si una categoría tiene subcategorías, sus productos van en ellas; si no tiene, los tiene directamente.
- **Primera subcategoría de una categoría con productos:** el admin confirma que se moverán todos a la nueva subcategoría y se mueven en la misma transacción. Sin esa confirmación, el servidor responde `409`.
- **Borrar:** una categoría con subcategorías no se puede borrar (hay que borrar antes sus subcategorías), ni una subcategoría con productos. Al borrar la última subcategoría, la categoría vuelve a ser normal y admite productos.
- **No soportado (decidido):** mover una subcategoría a otra categoría, o convertir una categoría de primer nivel en subcategoría o al revés.
- **Base de datos (`011_subcategories.sql`), las reglas las garantiza la propia BD, también con peticiones simultáneas:**
  - **Un solo nivel, sin triggers:** `categories.parent_id` y dos columnas generadas, `depth` (0 sin padre, 1 con padre) y `parent_depth` (0 con padre, NULL sin él), con la clave ajena compuesta `(parent_id, parent_depth) → (id, depth)`: el padre tiene que ser de primer nivel, y una categoría con hijas no puede pasar a tener padre ni borrarse.
  - **Regla de hoja, con triggers y bloqueos:** un alta o cambio de categoría de un producto bloquea su categoría (`FOR SHARE`) y comprueba que no tiene hijas; un alta de subcategoría bloquea el padre (`FOR UPDATE`) y, al `COMMIT` (comprobación diferida, para poder mover los productos en la misma transacción), comprueba que el padre no tiene productos. Los dos bloqueos son incompatibles: una carrera entre crear un producto y crear una subcategoría en la misma categoría se resuelve en orden, sin interbloqueos.
- **Rutas de la tienda:**

  | Ruta | Qué muestra |
  |---|---|
  | `/categoria/<slug>` de una categoría con subcategorías | Página intermedia: una tarjeta por subcategoría (también las vacías) y «Ver todo». No pide productos. |
  | `/categoria/<slug>` de una subcategoría | Sus productos, con miga de pan Inicio › Categoría › Subcategoría. |
  | `/categoria/<slug>` de una categoría sin subcategorías | Sus productos, como siempre. |
  | `/categoria/<slug>/todo` | «Ver todo»: los productos de todas las subcategorías, con miga Inicio › Categoría › Todo. Sobre una categoría sin subcategorías, redirige a `/categoria/<slug>`. |

  El caso se decide con la lista de categorías ya cargada (mientras tanto, solo «Cargando…»). Los slugs antiguos redirigen a la dirección actual sustituyendo la entrada del historial, también con `/todo`. La navbar muestra solo las categorías de primer nivel; el detalle de producto lleva la miga Inicio › Categoría › Subcategoría › Producto, y una subcategoría usa el color del recuadro sin foto de su categoría.
- **Administración:** en `/adminpanel/categories`, «Dentro de (opcional)» al crear, lista agrupada (subcategorías sangradas bajo su categoría) y las mismas reglas de borrado. En Gestionar productos, el selector de categoría muestra un segundo selector obligatorio de subcategoría si la elegida tiene subcategorías; las pestañas son de primer nivel (la de una categoría suma las de sus subcategorías) y la tabla muestra «Categoría › Subcategoría».
- **Orden de entrega de la 011:**
  1. Aplicar la 011 en la BD local.
  2. Regenerar `schema.sql`.
  3. Commit.
  4. Aplicar la 011 en Neon (requiere PostgreSQL ≥ 12 por las columnas generadas).
  5. Push (despliegue).

  El backend anterior funciona con la 011 aplicada (todas sus categorías son de primer nivel y los triggers no rechazan nada). Si el backend nuevo llegara ANTES que la migración, `GET /api/categories` daría `500` (no existe `parent_id`): la tienda se quedaría sin categorías en la navbar y el catálogo. Por eso la migración va siempre primero.

### Novedades de la portada
«Novedades» muestra los 4 productos visibles más recientes de toda la tienda, sin agrupar por categoría (dos de la misma pueden salir juntos). Los elige el servidor: `GET /api/products?sort=newest&limit=4`, ordenado por fecha de creación y, a igual fecha, por id descendente, para que el orden sea estable. La portada no descarga el catálogo entero ni espera a la lista de categorías (solo la usa para el nombre de la etiqueta). Sin ningún producto visible, la sección no aparece.

- **Migración `010_product_created_at.sql`:** `products.created_at` (`timestamptz NOT NULL DEFAULT now()`) y el índice `(created_at DESC, id DESC)`, con el que la consulta lee solo las primeras filas. La fecha la pone siempre la base de datos: crear o editar un producto no la cambia y el cliente no puede enviarla. Los productos que ya existían quedan con la misma fecha; entre ellos manda el id.
- **Orden de entrega:**
  1. Aplicar la 010 en la BD local.
  2. Regenerar `schema.sql`.
  3. Commit.
  4. Aplicar la 010 en Neon.
  5. Push (despliegue).

  El backend anterior funciona con la columna añadida. El nuevo SIN ella sigue sirviendo el catálogo, pero `?sort=newest` da `500` y la portada se queda sin «Novedades»: por eso la migración va primero.

### Telas
Algunos productos se venden en la tela que elija el cliente. Las telas no son productos: viven en su propia tabla y se administran desde `/adminpanel/fabrics`.

- **Tela:** nombre (único: «Lino», «LINO» y «lino!» chocan), una foto (se muestra en un círculo), activa o no, y orden. La foto se guarda como una sola versión WebP cuadrada de 400 px en `products/fabrics/<uuid>-swatch.webp`, dentro del prefijo `products/` que ya es público.
- **Casilla «Se puede elegir tela»** en cada producto (desactivada por defecto). Si está marcada y hay al menos una tela activa, el cliente debe elegir una para añadirlo al carrito; si no hay ninguna activa, se compra sin tela. La tela no cambia el precio ni el stock: el stock es del producto, compartido entre telas.
- **Detalle de producto:** selector de telas como círculos con la foto (radios nativos: se navega con las flechas), con el nombre de la elegida en texto, error si se pulsa «Añadir» sin elegir y «Cargando telas…» o «Reintentar» mientras cargan o si fallan. La cantidad máxima descuenta lo que ya hay en el carrito en todas las telas.
- **Catálogo:** en un producto con telas, «Comprar» pasa a ser «Elegir tela» (lleva al detalle). Si ya se sabe que no hay ninguna tela activa, vuelve a «Comprar».
- **Carrito por líneas:** el mismo producto en dos telas son dos líneas, cada una con su `lineId`. Cada línea muestra «Tela: X» con su miniatura. Una línea cuya tela se desactivó, o cuyo producto dejó de ofrecer telas (o empezó a exigirlas), muestra el motivo y solo se puede bajar o quitar; el checkout no deja pagar hasta resolverlo.
- **Pedido:** cada línea guarda una copia del nombre de la tela, como hace con el nombre y el precio del producto. Se ve en Mis pedidos, el detalle del pedido, el admin de pedidos, la página de pago de Stripe («Tote roja — Tela: Lino») y el email de confirmación. Dos telas del mismo producto son dos líneas también en Stripe y en el email.
- **Stock:** al pedir, se comprueba y se descuenta AGRUPANDO por producto (la suma de todas sus telas); al cancelar (cliente, admin, sesión de Stripe caducada, conciliación o pedido abandonado) se devuelve igual, agrupado.
- **Borrar una tela:** solo si no está en ningún carrito (si no, hay que desactivarla). Los pedidos que la tienen conservan su nombre.

**API**

| Endpoint | Qué hace | Respuestas |
|---|---|---|
| `GET /api/fabrics` | Telas ACTIVAS, en orden: `{ id, name, imageUrl }`. `no-cache` + ETag, como las categorías. | `200`; `500` con `no-store` |
| `GET /api/admin/fabrics` | Todas, también las desactivadas, con `isActive`, `position` y `cartCount` (en cuántos carritos está). | `200` |
| `POST /api/admin/fabrics` | Crear: multipart con `name` y la foto en `photo` (JPEG, PNG o WebP, 5 MB como máximo). Nace activa y al final. | `201`; `400` nombre o foto no válidos; `409` nombre repetido; `413` foto demasiado grande; `502` almacenamiento caído |
| `PATCH /api/admin/fabrics/:id` | `{ name?, isActive? }`: renombrar y/o activar o desactivar. | `200`; `400`; `404`; `409` nombre repetido |
| `PUT /api/admin/fabrics/:id/photo` | Cambiar la foto (multipart, `photo`). La anterior se borra. | `200`; `400`; `404`; `502` |
| `PUT /api/admin/fabrics/order` | `{ ids }` con TODAS las telas en el orden nuevo. | `200` con la lista; `400`; `409` si la lista ha cambiado |
| `DELETE /api/admin/fabrics/:id` | Borrar (y su foto). | `204`; `400`; `404`; `409` «está en N carritos. Desactívala…» (+ `cartCount`) |
| `GET /api/cart` | Líneas con `lineId`, `fabric` (`{ id, name, imageUrl, isActive }` o `null`), `productQuantity` (unidades del producto en todo el carrito) y `fabricIssue` + `fabricIssueMessage` si la línea no se puede pedir. | `200` |
| `POST /api/cart/items` | `{ productId, quantity, fabricId? }`. La misma línea (producto + tela) suma. El stock se comprueba sumando todas las líneas del producto, con el producto bloqueado (`FOR UPDATE`). | `201`; `400` falta la tela («Elige una tela»), sobra («Este producto no se vende con tela») o no existe; `404`; `409` tela desactivada o sin stock |
| `PATCH /api/cart/lines/:lineId` | `{ quantity }`. Bajar siempre se permite; subir exige que la línea se pueda pedir y stock para el total del producto. | `200`; `400`; `404`; `409` |
| `DELETE /api/cart/lines/:lineId` | Quitar la línea. | `204`; `400`; `404` |
| `PATCH`/`DELETE /api/cart/items/:productId` | Compatibilidad con la versión anterior de la web: actúan sobre la línea SIN tela del producto. | Como las de arriba |
| `POST /api/orders` | Además de lo de siempre, revalida la tela de cada línea (obligatoria, activa y coherente con el producto) y copia `fabric_id` y `fabric_name`. | `409` con un mensaje claro si alguna línea no vale |
| `GET /api/orders/:id`, `GET /api/admin/orders/:id` | Cada línea con `fabricName` (`null` si no tenía tela). | `200` |
| `GET /api/products…` y admin | Cada producto con `allowsFabric`; el POST/PUT de productos lo admite (booleano; si el PUT lo omite, se conserva). | `400` si no es booleano |

**Base de datos (dos migraciones, porque cambia la clave del carrito).** Requiere **PostgreSQL ≥ 15** (índice único `NULLS NOT DISTINCT`; Neon está en 18.7, local y Docker en 16.15).

- `012_fabrics.sql` (solo AÑADE): tabla `fabrics`, `products.allows_fabric`, `cart_items.id` (identidad), `cart_items.fabric_id` (`ON DELETE RESTRICT`), el índice único `(user_id, product_id, fabric_id) NULLS NOT DISTINCT` («sin tela» cuenta como un valor: una sola línea sin tela por producto) y `order_items.fabric_id` (`ON DELETE SET NULL`) + `fabric_name`. La clave primaria vieja del carrito, `(user_id, product_id)`, SE QUEDA: el backend anterior hace `ON CONFLICT (user_id, product_id)` y sigue funcionando.
- `013_cart_items_line_key.sql` (limpieza): quita esa clave vieja y pone `PRIMARY KEY (id)`. Hasta aplicarla, un mismo producto no puede estar en dos telas (la API responde 409 «Por ahora no se puede añadir este producto en otra tela»).

**Orden de entrega EXACTO** (con carritos reales en producción):

1. Aplicar la 012 en la BD local, regenerar `schema.sql` y commit.
2. Aplicar la 012 en Neon.
3. Push (despliegue del backend y el frontend nuevos en Render).
4. Esperar a que Render termine el despliegue y la instancia anterior se apague.
5. Aplicar la 013 en Neon.
6. Aplicar la 013 en local, regenerar `schema.sql` (ya con la 013) y commit.
7. Solo entonces, crear telas y marcar productos con «Se puede elegir tela».

Qué pasa en cada hueco:

- **Entre 2 y 3** (012 aplicada, backend anterior): todo sigue igual. Lo nuevo tiene valores por defecto o NULL, ningún producto ofrece telas y el `ON CONFLICT` del backend anterior encuentra su clave.
- **Si el backend nuevo llegara ANTES que la 012:** el catálogo, el carrito y las telas darían `500` (las columnas y la tabla no existen). Por eso la 012 va siempre primero.
- **Entre 3 y 5** (backend nuevo con la clave vieja): todo funciona salvo un mismo producto en dos telas, que no puede ocurrir mientras ningún producto ofrezca telas (paso 7).
- **Si la 013 se aplicara con el backend anterior aún vivo:** su «Añadir al carrito» fallaría («there is no unique or exclusion constraint matching the ON CONFLICT specification»). Por eso se espera al paso 4.
- **Una pestaña abierta con la versión anterior de la web** sigue funcionando: usa `/api/cart/items/:productId`, que se mantiene para la línea sin tela.

**Decisiones abiertas:** cambiar de tela dentro del carrito (hoy se quita la línea y se vuelve a añadir), restringir qué telas se ofrecen en cada producto (hoy todas las activas) y precio distinto por tela (hoy la tela no cambia el precio).

### Interceptor de sesión
Hay dos interceptores funcionales. `credentialsInterceptor` añade `withCredentials` solo a las peticiones dirigidas a la API, para que viaje la cookie. `authErrorInterceptor` detecta un `401` cuando el usuario tenía sesión (sesión caducada), limpia el estado del usuario y redirige a `/login`. Excluye el propio login, para que unas credenciales incorrectas no se traten como sesión caducada.
