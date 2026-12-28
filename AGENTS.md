<!-- Verified 2026-12-23 against 7099e21b001ade49cc98920bb8b883f622d76d5b. -->

# Relansly (repo: LeadTracker)

Multi-tenant lead management app: .NET 10 API in `api/` and Next.js 15.5 App Router UI with React 19 in `web/` (pnpm). The product name is Relansly; the repository, folders, .NET projects and namespaces, and Docker images still use LeadTracker identifiers. Live code wins over docs when they disagree. Architecture decisions live in `docs/adr/`; product and ops prose live in `docs/DOCUMENTATION_TECHNIQUE.md` and `docs/MANUEL_UTILISATEUR.md`.

## Policy

- Never falsify data or make a check pass. Do not skip, delete, or disable tests; do not weaken assertions or raise thresholds; do not add `@ts-ignore`, lint bypasses, or `continue-on-error`. Fix the real root cause.
- Never commit `.env`, JWT secrets, or other credentials. Copy from `.env.example`. Outside Development, `JWT__SecretKey` must be unique, at least 32 characters, and not a committed placeholder (`api/LeadTracker.Api/Security/JwtSecretValidator.cs`).
- Keep tenant isolation. Authenticated requests take `org_id` from the JWT. `X-Org-Id` is a compatibility header and must match that claim; unauthenticated `X-Org-Id` is rejected (`api/LeadTracker.Infrastructure/Middleware/TenantResolutionMiddleware.cs`). New tenant-scoped entities need an EF Core query filter in `api/LeadTracker.Infrastructure/Data/LeadTrackerDbContext.cs`. Use `IgnoreQueryFilters()` only on intentional auth/bootstrap paths.
- Keep access tokens in memory (`web/src/lib/auth.ts`). Refresh tokens stay in the HttpOnly `refreshToken` cookie scoped to `/api/auth` (`api/LeadTracker.Api/Security/RefreshTokenCookie.cs`). Do not persist access or refresh tokens in `localStorage`.
- Treat `docs/adr/` as accepted decisions, then confirm the current behavior in code. Example: `docs/DOCUMENTATION_TECHNIQUE.md` describes refresh-token cookies as `SameSite=Strict`; the cookie implementation uses `SameSite=Lax` (`api/LeadTracker.Api/Security/RefreshTokenCookie.cs`).

## Where things are

- Changing auth, tenancy, jobs, import/export, observability, or CI: read the matching ADR in `docs/adr/` (`001` auth, `002` tenant isolation, `004` Hangfire, `006` import/export, `007` Serilog, `008` CI/CD).
- Configuring local environment variables: see `.env.example`.
- Running the full stack: `docker-compose.yml` (Postgres host port `5434`, API `8080`, web `3000`).
- Production on one server, with backups and restore: `deploy/` (`deploy/test.sh` proves it with local images; CI runs it).
- API entry: `api/LeadTracker.Api/Program.cs`. Solution: `api/LeadTracker.sln`.
- Web scripts: `web/package.json`. Playwright: `web/playwright.config.ts` and `web/e2e/`.
- CI gates: `.github/workflows/ci.yml`, which calls `.github/workflows/e2e.yml` for the browser tests.
- UI color tokens: `web/docs/COLOR_PALETTE.md` and `web/tailwind.config.js`.
- BMad runtime: `_bmad/`. Cursor skills: `.agents/skills/`. Planning output: `_bmad-output/` (local).

## Running and verifying

Required runtimes from repo declarations: .NET 10 (`net10.0`), Node `>=20.19.0` for `web/` (`web/package.json` engines; CI uses Node 24). `web/` pins Next.js `15.5.31` and React `19.3.1`. Jest loads `parse5@8.1.1` through jsdom, and that ESM package cannot be `require()`d before Node 20.19. BMad setup needs Node 22+, `uv`, and Git.

API (from repo root unless noted):

- `dotnet restore api/LeadTracker.sln`
- `dotnet build api/LeadTracker.sln --configuration Release`
- `dotnet test api/tests/LeadTracker.UnitTests --configuration Release`
- `dotnet test api/tests/LeadTracker.IntegrationTests --configuration Release` — needs PostgreSQL. CI sets `ConnectionStrings__DefaultConnection` to localhost:5432 / `leadtracker_test`. Tests also accept port 5433 (`api/docker-compose.test.yml`) or Testcontainers when Docker is available (`api/tests/LeadTracker.IntegrationTests/Infrastructure/TestPostgres.cs`). Redis is required for the CI integration job (`Redis__ConnectionString=localhost:6379`).
- Local API default listen address is `http://0.0.0.0:8080` (`ASPNETCORE_URLS` fallback in `Program.cs`); reach it at `http://localhost:8080`. Health: `/health`, `/health/ready`, `/health/live`.

Web (working directory `web/`). `web/` uses pnpm with `web/pnpm-lock.yaml` and the pinned `packageManager` version `pnpm@12.30.1` in `web/package.json`. Enable that pin with `corepack enable`. pnpm 12 needs corepack 0.34.5 or later; an older one fails with `Cannot find module '.../bin/pnpm.cjs'`, fixed by `npm install -g corepack@0.34.6` (or run `npx pnpm@12.30.1`).

- `pnpm install --frozen-lockfile` then `pnpm run lint`, `pnpm run type-check`, `pnpm run test:ci`, `pnpm run build`
- `next build` also fails on type and lint errors. CI fails on `pnpm audit` (moderate and above), on any vulnerable NuGet package, and on any Trivy finding in the repository or the web image.
- Jest coverage floor is 70% branches/functions/lines/statements (`web/jest.config.js`). Do not lower it.
- E2E: start API + web, then `pnpm exec playwright test`. On pull requests and pushes CI installs Chromium with `pnpm exec playwright install --with-deps chromium` and runs **Chromium only** (`pnpm exec playwright test --project=chromium`). `.github/workflows/e2e.yml` runs the full browser matrix on `main` every night, unless that commit already passed, and on manual runs; start one before a release.
- Login JS budget: `web/e2e/performance/performance.spec.ts` loads `/login` and asserts total JS `< 500` KB. Do not raise that limit.

Match CI before opening a PR: API restore/build/unit/integration, web lint/type-check/`test:ci`/build, then Chromium E2E against a production `next start` on port 3000 and API on port 5000 as `.github/workflows/e2e.yml` does.

## Conventions that differ from defaults

- Frontend package manager in this tree is pnpm with `web/pnpm-lock.yaml` and `packageManager` `pnpm@12.30.1`. Use `pnpm install --frozen-lockfile` / `pnpm run <script>` / `pnpm exec <bin>`.
- JSON is camelCase. API routes are under `/api/...`. SignalR hub path is `/kanbanhub`. AI assistants use `/mcp` (`api/LeadTracker.Api/Assistants/`), with an access key instead of a JWT.
- Frontend API calls send `Authorization: Bearer` plus `X-Org-Id` from the stored organization (`web/src/lib/api.ts`).
- Hangfire dashboard is off unless `Hangfire__EnableDashboard=true` (Development compose/docs turn it on).
- UI copy is bilingual (`web/src/locales/fr*.json`, `web/src/locales/en*.json`, see `web/docs/I18N.md`). Keep both in sync when changing user-facing strings.

## Known pitfalls

- `docs/DOCUMENTATION_TECHNIQUE.md` still describes GitLab CI in places. GitHub Actions in `.github/workflows/ci.yml` is the PR gate.
- `docker compose up` needs `JWT__SecretKey` in the root `.env` (see `README.md`); without it the API container exits at startup.
- `.github/workflows/deploy.yml` still targets Azure and only has a manual trigger, on which its deploy jobs are skipped. CI publishes the API and web images to GHCR from `main` and `develop`, `linux/amd64` only.
- Docker Compose publishes Postgres on host `5434`, while local `appsettings` and CI use `5432`. Point the connection string at the port you actually started.
- CI E2E sets `ASPNETCORE_URLS=http://localhost:5000` and `NEXT_PUBLIC_API_URL=http://localhost:5000`. Local README flow uses API `8080`.
- `web/src/lib/api.ts` stores organization metadata in `localStorage` for the `X-Org-Id` header. That is not a token store.
