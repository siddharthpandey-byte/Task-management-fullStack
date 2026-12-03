# TaskFlow

A Jira-style task management app: projects with keys (`WEB-42`), boards with drag-and-drop, team management, reports and an AI task planner.

| Part | Stack |
|---|---|
| `backend/` | Node 22, Express 5, TypeScript, MongoDB (Mongoose), Zod, JWT in httpOnly cookies |
| `frontend/` | React 19, Vite, TypeScript, React Router, react-hook-form + Zod |

## Getting started

```bash
# backend (http://localhost:8000 by default; see PORT)
cd backend
cp .env.example .env      # fill in DATABASE_URL and JWT_ACCESS_SECRET at least
npm install
npm run seed:admin        # first admin, from ADMIN_* in .env
npm run dev

# frontend (http://localhost:5173, proxies /api to the backend)
cd frontend
cp .env.example .env
npm install
npm run dev
```

`npm run seed:demo` fills a database with demo projects and tasks (`seed:demo:reset` starts over).

## Checks

Run these before opening a pull request. CI (`.github/workflows/ci.yml`) runs the same on every PR.

| | backend | frontend |
|---|---|---|
| Typecheck | `npm run typecheck` | `npm run typecheck` |
| Lint | – | `npm run lint` |
| Tests | `npm test` | `npm test` |
| Build | `npm run build` | `npm run build` |

- **Backend tests** are API tests (Vitest + Supertest) against an in-memory MongoDB. The first run downloads a `mongod` binary. The test environment comes only from `vitest.config.ts`; your local `.env` is never read under test.
- **Frontend tests** are component tests (Vitest + Testing Library, jsdom). The API services are mocked per test.

Key suites:

- `backend/tests/permissions.test.ts`: the full permission matrix (every endpoint × every kind of user).
- `backend/tests/errors.test.ts`: the error contract (shape, status codes, nothing leaked).

## Permission model

Enforced on the server. The UI only hides what the server would refuse anyway.

| Global role | Can |
|---|---|
| **admin** | Everything, including user management (`/admin`) |
| **manager** | See every project; create projects; manage the projects they **lead** |
| **member** | See and work on projects they're a member of |

Within a project:

- Only **members** (plus admins) create, edit and move tasks.
- A task can be deleted by its **reporter**, the **project lead** or an **admin**.
- **Archived** projects are read-only for everyone (`409`) until restored.
- A project the caller can't see answers **404**, never 403, so project and task keys don't leak.
- A project lead must be an active admin or manager. Reassign the lead before demoting or deactivating that person.
- Deactivating a user signs them out everywhere and unassigns their open tasks.

## API conventions

- Every response has the shape `{ success, message, data }`. Errors have `{ success: false, message, errors: [{ field, message }] }`.
- Request bodies and query strings are validated with strict Zod schemas, so unknown fields are rejected.
- Auth uses a 15-minute access token plus a rotating refresh token, both in `SameSite=Strict` httpOnly cookies. Refresh-token reuse revokes the session chain.
- Rate limits cover all of `/api`, with stricter limits on login, signup, password reset, token refresh and AI generation. Set `TRUST_PROXY` to the number of proxies in front of the app (`0` if none), so the limits key on the real client IP.
