# 🗳️ Sistema de Votación Electrónica Segura

> Arquitectura de Microservicios (Monolito Modular) · Node.js · PostgreSQL · RSA + JWT

## Tabla de Contenidos
- [Estructura del Proyecto](#estructura)
- [Configuración Inicial](#configuracion)
- [División del Equipo](#equipo)
- [Flujo de Trabajo Git](#git-workflow)
- [API Reference](#api)
- [SLI / SLO / SLA](#sli-slo-sla)

---

## Estructura del Proyecto <a name="estructura"></a>

```
voting-system/
├── src/
│   ├── app.js                          # Entry point principal
│   ├── config/
│   │   ├── database.js                 # Pool PostgreSQL + helpers
│   │   └── migrate.js                  # Script de migraciones
│   ├── middleware/
│   │   ├── authenticate.js             # JWT + control de roles
│   │   ├── errorHandler.js             # Manejo global de errores
│   │   ├── rateLimiter.js              # Rate limiting
│   │   └── requestLogger.js            # Logger + recolección SLI
│   ├── services/
│   │   ├── auth/                       # 👤 Integrante A
│   │   ├── voting/                     # 🗳️  Integrante B
│   │   ├── crypto/                     # 🔐 Integrante C
│   │   ├── audit/                      # 📋 Integrante D
│   │   ├── counting/                   # 🔢 Integrante E
│   │   └── metrics/                    # 📊 Transversal
│   └── utils/
│       └── logger.js
├── tests/
│   ├── unit/                           # Pruebas unitarias por servicio
│   └── integration/                    # Pruebas de integración (flujo completo)
├── keys/                               # Claves RSA (generadas automáticamente, NO subir al repo)
├── .env.example
├── .gitignore
└── package.json
```

---

## Configuración Inicial <a name="configuracion"></a>

### Prerequisitos
- Node.js >= 18
- PostgreSQL >= 14
- Git

### Pasos

```bash
# 1. Clonar el repo
git clone https://github.com/tu-org/voting-system.git
cd voting-system

# 2. Instalar dependencias
npm install

# 3. Configurar entorno
cp .env.example .env
# Editar .env con tus credenciales de PostgreSQL y JWT_SECRET

# 4. Crear la base de datos
createdb voting_system

# 5. Ejecutar migraciones (crea todas las tablas)
npm run db:migrate

# 6. Iniciar en modo desarrollo
npm run dev

# El servidor corre en http://localhost:3000
# Las claves RSA se generan automáticamente en ./keys/
```

### Variables críticas del .env
| Variable | Descripción | Ejemplo |
|----------|-------------|---------|
| `JWT_SECRET` | Clave para firmar tokens | Mínimo 32 caracteres aleatorios |
| `DB_PASSWORD` | Contraseña PostgreSQL | Tu contraseña local |
| `NODE_ENV` | Entorno | `development` |

---

## División del Equipo (5 integrantes) <a name="equipo"></a>

Cada integrante es dueño de **un microservicio** y sus tests. El resto del código base **ya está listo** — solo expanden lo suyo.

| Integrante | Rama Git | Servicio | Archivos Principales | Tarea Principal |
|------------|----------|----------|---------------------|-----------------|
| **A** | `feature/auth-service` | Autenticación | `src/services/auth/` | Agregar: recuperación de contraseña, refresh token, 2FA opcional |
| **B** | `feature/voting-service` | Votación | `src/services/voting/` | Agregar: múltiples elecciones activas, validación de período, endpoint de estado de voto |
| **C** | `feature/crypto-service` | Cifrado | `src/services/crypto/` | Agregar: rotación de claves, endpoint de verificación de voto por hash |
| **D** | `feature/audit-service` | Auditoría | `src/services/audit/` | Agregar: filtros avanzados, exportación a CSV, verificación de firma de eventos |
| **E** | `feature/counting-service` | Conteo | `src/services/counting/` | Agregar: conteo en tiempo real (parcial), exportación de resultados, cierre automático de elección |

### Responsabilidades transversales
- **Todos**: escriben tests para su servicio en `tests/unit/<servicio>.test.js`
- **Integrante A**: también maneja revisión de PRs (más experiencia en auth)
- **Integrante E**: también maneja la sección de métricas SLI

---

## Flujo de Trabajo Git <a name="git-workflow"></a>

```
main (protegida)
 └── develop (integración)
       ├── feature/auth-service      ← Integrante A
       ├── feature/voting-service    ← Integrante B
       ├── feature/crypto-service    ← Integrante C
       ├── feature/audit-service     ← Integrante D
       └── feature/counting-service  ← Integrante E
```

### Reglas
1. **Nunca hacer push directo a `main` ni a `develop`**
2. Cada feature branch se fusiona a `develop` mediante **Pull Request**
3. El PR necesita al menos **1 aprobación** de otro integrante
4. Los tests deben pasar antes del merge (`npm test`)
5. Al tener `develop` estable → PR de `develop` → `main`

### Comandos diarios

```bash
# Antes de empezar a trabajar: sincronizar con develop
git checkout develop
git pull origin develop
git checkout feature/tu-servicio
git rebase develop   # o merge, según el equipo

# Hacer tu trabajo...
git add .
git commit -m "feat(auth): agregar refresh token endpoint"

# Subir tu rama
git push origin feature/tu-servicio

# Crear Pull Request en GitHub hacia develop
```

### Convención de commits
```
feat(servicio):   nueva funcionalidad
fix(servicio):    corrección de bug
test(servicio):   agregar/actualizar tests
docs(servicio):   documentación
refactor(servicio): refactoring sin cambio funcional
```

---

## API Reference <a name="api"></a>

### Autenticación
| Método | Endpoint | Auth | Descripción |
|--------|----------|------|-------------|
| POST | `/api/v1/auth/register` | ❌ | Registrar nuevo votante |
| POST | `/api/v1/auth/login` | ❌ | Login, obtener JWT |
| GET  | `/api/v1/auth/me` | ✅ | Perfil del usuario autenticado |

### Votación
| Método | Endpoint | Auth | Descripción |
|--------|----------|------|-------------|
| GET  | `/api/v1/voting/elections` | ✅ | Listar elecciones activas |
| POST | `/api/v1/voting/cast` | ✅ voter | Emitir voto |

### Conteo (Admin)
| Método | Endpoint | Auth | Descripción |
|--------|----------|------|-------------|
| POST | `/api/v1/counting/:electionId` | ✅ admin | Ejecutar conteo |
| GET  | `/api/v1/counting/:electionId/results` | ✅ | Ver resultados |

### Auditoría
| Método | Endpoint | Auth | Descripción |
|--------|----------|------|-------------|
| GET | `/api/v1/audit/logs` | ✅ admin/auditor | Log de eventos |

### Métricas SLI
| Método | Endpoint | Auth | Descripción |
|--------|----------|------|-------------|
| GET | `/api/v1/metrics/sli` | ✅ admin | Dashboard SLI/SLO |

---

## SLI / SLO / SLA <a name="sli-slo-sla"></a>

Ver la sección 9 del documento técnico para la definición completa.

**Endpoints de monitoreo:**
- `GET /health` — Health check básico (sin auth)
- `GET /api/v1/metrics/sli` — Dashboard SLI con evaluación automática de SLOs

---

## Tests

```bash
npm test                  # Todos los tests
npm run test:unit         # Solo unitarios
npm run test:integration  # Solo integración
npm run test:coverage     # Con reporte de cobertura
```

---

## .gitignore recomendado

```
node_modules/
.env
keys/          # ⚠️ NUNCA subir claves privadas RSA
logs/
coverage/
*.pem
```
