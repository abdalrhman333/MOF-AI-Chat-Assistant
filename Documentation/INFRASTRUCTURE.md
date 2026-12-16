# Infrastructure — MOF Enjaz Chatbot

**Last verified:** 2026-08-12
**Machine:** owner's own PC — Windows, RTX 3070, 32GB RAM, Docker Desktop
(Compose v5, WSL2 backend)

This is the operational reference: what runs, where, how to bring it up,
and every gotcha hit while building it. For *why* these choices were made,
see `SOLUTION_ARCHITECTURE.md`.

**Standing this up on a different machine?** `scripts\bootstrap.ps1` does
the sequence below and checks its own prerequisites first; `MIGRATION.md`
covers what has to travel, what rebuilds itself from a clone, and whether
the 4.4 GB under `D:\MOF_Installations\volumes` is worth copying (mostly
not — §5 there). This file remains the reference for what each service is
and what has gone wrong with it.

---

## 1. Architecture at a glance

```
Windows (Docker Desktop, WSL2 backend, engine disk relocated to D:)
└── docker compose @ "D:\MOF Enjaz Chatbot\infra"  (project: mof-enjaz-chatbot,
    network: mof-net, all services restart: unless-stopped)
    ├── postgres-spm ......... pgvector/pgvector:0.8.7-pg16-trixie  :5432
    │                          SPM project data AND the document vectors
    ├── qdrant ............... RETIRED 2026-12-16, nothing reads it. Kept as a
    │                          way back (STATUS_AND_ROADMAP.md §34)
    ├── redis ................ redis:7-alpine       :6379   Celery broker + result
    │                          backend for the ingestion worker, and the store
    │                          behind the cross-process stage locks
    │
    ├── langfuse-postgres .... postgres:16-alpine    :5433   Langfuse's own metadata DB
    ├── langfuse-clickhouse .. clickhouse-server:24  :8123, :9004   Langfuse trace store
    │                          (named Docker volume, NOT bind-mounted — see §4.1)
    ├── langfuse-redis ....... redis:7-alpine        (no host port)   Langfuse's queue
    ├── langfuse-minio ....... minio/minio:latest    :9002, :9003   Langfuse blob store
    ├── langfuse-minio-init .. minio/mc (one-shot) .. creates the bucket, exits — expected
    ├── langfuse-worker ...... langfuse/langfuse-worker:3  :3030
    ├── langfuse-web ......... langfuse/langfuse:3        :3001 (container's :3000)
    │
    ├── grafana-lgtm ......... grafana/otel-lgtm:latest  :3000 UI, :4317/:4318 OTLP
    │                          (Prometheus/Mimir + Loki + Tempo + Grafana, one container)
    ├── portainer ............ portainer/portainer-ce  :9000, :9443   Docker web UI
    │
    ├── pipeline-worker ...... built from ./Dockerfile   THE INGESTION PIPELINE
    │                          Celery worker; corpus bind-mounted READ-ONLY at
    │                          /data. Healthchecked via `celery inspect ping`.
    ├── pipeline-beat ........ same image; fires the scheduled full ingest.
    │                          Schedule persisted to D:, not /tmp.
    └── chat-api ............. built from ./Dockerfile (target app)  THE APP
                               API + frontend on 127.0.0.1:8000 only.
                               Healthchecked via /health.
```

**14 containers total** (`langfuse-minio-init` runs once and exits — that's
correct, not a failure). The last three are application code — the
ingestion pipeline and the chat app; everything above them is
infrastructure.

**The chat app runs as a container since 2026-09-14.** Before that it was
started by hand on the Windows host, and stopped whenever the terminal — or
the session — that started it closed. As `chat-api` it starts with the
stack, restarts itself after a crash, and returns after a reboot once
Docker Desktop auto-start is on (§4.4). Two things worth knowing:

- **Its port is bound to `127.0.0.1` only.** The demo sign-in uses one shared,
  documented password, so publishing it on every interface would let anyone
  on the network sign in. To demo from another device, change the mapping
  to `"8000:8000"` deliberately.
- **Code changes need a rebuild:** `docker compose up -d --build chat-api`
  for the app, `docker compose up -d --build pipeline-worker pipeline-beat`
  for the pipeline. One Dockerfile builds two runnable targets (`pipeline`,
  `app`) on a shared base, so rebuilding one does not recreate the other.
  Since 2026-12-08 there is a third, non-runnable stage — **`ui`**, a
  `node:22-slim` that builds the Next.js frontend and whose `out/` is
  copied into the `app` image. **No Node reaches the running container**,
  and a UI change needs the same `--build` as any other code change.
  ⚠️ Forgetting this is silent: the classify stage, added 2026-09-07, was
  skipped by every scheduled run until the pipeline image was rebuilt on
  2026-09-14.

Running it on the host instead (`.venv/Scripts/python -m Application.backend.api`)
still works for development — stop the container first, since both want
port 8000.

---

## 2. The "nothing on C:" constraint, and how it's actually satisfied

Docker Desktop on Windows normally stores its entire WSL2 virtual disk (all
images, containers, and named volumes) on C:, regardless of what a compose
file's bind mounts point to. Two things were done to actually satisfy the
constraint:

1. **Docker Desktop's own engine disk was relocated**, via
   Settings → Resources → Advanced → Disk image location →
   `D:\MOF_Installations\docker-data`, then Apply & Restart. This is a GUI
   action (safe, no data loss, Docker handles the move) — not something to
   script via raw `wsl --export`/`--import`. Verified: the folder is several
   GB and growing.
2. **Every service's persistent data bind-mounts** to
   `D:\MOF_Installations\volumes\<service>\` (set via `DATA_ROOT` in
   `infra/.env`) — a plain, browsable folder per service.

**Exception:** ClickHouse uses a **named Docker volume**, not a bind mount
— see §4.1 for why. Named volumes still live on D: (inside the relocated
engine disk from step 1), just not as a visible folder under
`D:\MOF_Installations\volumes\`.

---

## 3. Folder layout

```
D:\MOF Enjaz Chatbot\infra\        <- tracked in the repo
  docker-compose.yml
  .env                              <- real secrets, GITIGNORED, never commit
  .env.example                      <- template, safe to commit
  postgres-spm\init\                <- SQL run ONCE on first container creation
                                        (extensions only)
  postgres-spm\migrations\          <- ongoing, additive SPM schema (001-014).
                                        Apply with the runner, never by hand
                                        — see §7b.
  postgres-spm\apply_migrations.py  <- the migration runner
  README.md                         <- setup + service/port/credential reference

D:\MOF Enjaz Chatbot\
  .venv\                            <- project virtualenv, GITIGNORED.
                                       Never install into system Python.
  requirements.txt                  <- pinned runtime deps
  requirements-dev.txt              <- + pytest
  pipeline\                         <- application code
    __init__.py
    config.py                       <- ALL settings, loaded from infra\.env.
                                       No module reads os.environ directly
                                       or hardcodes a path/deployment name.
    chunker.py                      <- markdown -> retrieval chunks
    db.py                           <- the spm_admin connection, and only
                                       that one. A pipeline module wanting
                                       spm_app is doing something wrong.
    locking.py                      <- cross-process stage locks (Redis).
                                       Taken by the CLI *and* the worker —
                                       idempotence does not stop two runs
                                       overlapping and both paying for OCR.
    tasks.py                        <- Celery app, one task per stage, the
                                       schedule (daily 13:00 Asia/Amman),
                                       and a manual trigger:
                                       `python -m pipeline.tasks ingest --wait`
    status.py                       <- operational health check. Exit 0
                                       healthy / 1 needs attention, so it
                                       works as a cron or container check:
                                       `python -m pipeline.status [--json]`
    scanner.py                      <- Stage 0: walk DOCUMENT_ROOT, hash,
                                       upsert document_links. Run with
                                       `python -m pipeline.scanner
                                        [--project CODE] [--dry-run] [--list]`
    ocr.py                          <- Stage 1: Document Intelligence ->
                                       document_content. Run with
                                       `python -m pipeline.ocr
                                        [--project CODE] [--dry-run]
                                        [--limit N] [--retry-failed]`
    native_extract.py               <- fallback ONLY, for Office files DI
                                       rejects. Never the primary path,
                                       and never used for PDFs — see
                                       SOLUTION_ARCHITECTURE.md 4.9
    indexer.py                      <- Stages 2+3 in one module: chunk ->
                                       embed -> document_chunks in
                                       Postgres. Run with
                                       `python -m pipeline.indexer
                                        [--project CODE] [--dry-run]
                                        [--limit N] [--skip-failed]`

D:\MOF_DataSample\                  <- NOT in the repo, the mock document corpus
  PRJ-01\ ... PRJ-08\                  (fictional, generated from
                                        mock-data\spm_manifest.json)
  TEST-PROJECT\                        (13 real sample documents)

D:\MOF_Installations\               <- NOT in the repo, all persistent data + tools
  docker-data\                      <- Docker Desktop's relocated engine disk
  tools\dbeaver-ce-portable\        <- DBeaver CE, portable (no installer),
                                        for visually browsing spm_data
  volumes\
    postgres-spm-pgvector\  redis\
    postgres-spm\  qdrant\           <- the way back, no longer used (§4.4e)
    langfuse-postgres\  langfuse-redis\  langfuse-minio\
    grafana-lgtm\  portainer\
    (langfuse-clickhouse is a named volume, not here — see §2)
```

---

## 4. Known gotchas (hit and fixed while building this)

### 4.1 ClickHouse cannot use a bind-mounted Windows path

**Symptom:** container `Restarting`/`unhealthy`; logs show
`filesystem error: in rename: Permission denied` on internal MergeTree part
renames.

**Cause:** ClickHouse's storage engine needs atomic POSIX rename semantics
that the WSL2↔Windows bind-mount filesystem bridge doesn't provide.

**Fix:** give ClickHouse's data + log directories a **named Docker volume**
instead of a bind mount (`langfuse_clickhouse_data`,
`langfuse_clickhouse_logs` in `docker-compose.yml`). Named volumes live
inside Docker's own (already-relocated) engine disk — a real Linux
filesystem — so this doesn't reintroduce the C: problem.

### 4.2 ClickHouse healthcheck false-unhealthy

**Symptom:** ClickHouse is actually serving fine (`curl localhost:8123/ping`
from the host returns `Ok.`), but Docker reports it unhealthy and dependent
containers (Langfuse web/worker) refuse to start.

**Cause:** the healthcheck ran `wget http://localhost:8123/ping` *inside*
the container, where `localhost` resolves to `::1` (IPv6) first — and
ClickHouse's IPv6 listener fails to bind in this environment, so the
healthcheck gets connection-refused even though IPv4 is fine.

**Fix:** point the healthcheck at `http://127.0.0.1:8123/ping` explicitly
instead of `localhost`.

### 4.3 Portainer's first-run admin setup has a 5-minute window

**Symptom:** Portainer's initial "Create the initial administrator user"
screen shows a "the instance timed out for security purposes" error if you
don't finish before the window closes.

**Fix:** `docker restart mof-portainer` reopens a fresh 5-minute window,
and prints a new setup token to its logs:
```bash
docker logs mof-portainer 2>&1 | grep -i setup_token
```
Paste that token into the setup form's "Setup token" field alongside your
chosen username/password.

### 4.4 Docker Desktop `AutoStart` was off

**Checked via** `%APPDATA%\Docker\settings-store.json` → `"AutoStart": false`.
This is the equivalent of a problem the colleague's RiskIntel build hit
(WSL not staying alive headless) — if Docker Desktop isn't running, no
container comes back after a reboot/logout, regardless of
`restart: unless-stopped`.

**Fix (manual, app-level GUI setting — not something to hand-edit in the
live config file):** Docker Desktop → Settings → General → check "Start
Docker Desktop when you sign in". **Status: off again.** It was enabled
on 2026-08-04, but a Docker Desktop update (4.90) rewrote
`settings-store.json` and reset it to `false` — found 2026-09-13, when
nothing was running after a restart. Re-enable it in the GUI, and re-check
it after any Docker Desktop update.

### 4.4b A Docker Desktop update can move the engine back to C:

**Symptom:** Docker starts, but `docker info` reports **0 images, 0
containers**, and `docker compose up` tries to pull everything from scratch.
Nothing is lost — the engine is simply looking at a new, empty disk.

**Cause:** the same update reset `CustomWslDistroDir` in
`%APPDATA%\Docker\settings-store.json` to the default
`C:\Users\<you>\AppData\Local\Docker\wsl`, while the real 43 GB disk stayed
at `D:\MOF_Installations\docker-data\DockerDesktopWSL\disk\docker_data.vhdx`.

**Fix — with Docker quit, never through the GUI:**
1. Back up `docker_data.vhdx` (a plain copy on D:).
2. Edit `settings-store.json` so `CustomWslDistroDir` is
   `D:\\MOF_Installations\\docker-data\\DockerDesktopWSL` again.
3. Start Docker; `docker info` should show the images and containers back.

⚠️ **Do not use Settings → Resources → Advanced → Disk image location.** That
control *moves* the current disk to the chosen folder. The current disk is
the empty one, so pointing it at D: risks overwriting the real disk with it.

### 4.4c Stop Docker gracefully — force-quitting it breaks the next start

`Stop-Process` on Docker Desktop left two problems behind:
- **Unix-socket files in `%LOCALAPPDATA%\Docker\run`** that Windows cannot
  open, move or delete. The next start crashed renaming them
  (`sailor-ingest.sock` … "The file cannot be accessed by the system"). Fix:
  rename the whole `run` folder aside with Docker stopped; Docker recreates it.
- **The disk left attached to Windows** (`Get-DiskImage` → `Attached: True`),
  so WSL could not mount it: `ERROR_SHARING_VIOLATION`, retried endlessly.
  Fix: `Dismount-DiskImage -ImagePath <vhdx>` in an **administrator**
  PowerShell.

Use `docker desktop stop` and `docker desktop start` instead; neither leaves
anything behind.

### 4.4d The stack needs 8 GB — on 4 GB the VM restarts itself

**Symptom:** the containers show "Up", but the app, the tests and Qdrant or
Grafana fail with `server closed the connection unexpectedly` or connection
refused, then recover, then fail again minutes later. Nothing reports a crash.

**Cause:** `%USERPROFILE%\.wslconfig` capped the WSL VM at `memory=4GB`. The
stack uses about 2.9 GB a minute after starting — Langfuse's web server alone
~1.15 GB, with ClickHouse spiking — so the VM ran out of headroom and
restarted, and Windows' port forwarding stayed broken for a while after each
restart.

**Fix:** `memory=8GB` in `.wslconfig` (this machine has 15.8 GB), applied
with `docker desktop stop` → `wsl --shutdown` → `docker desktop start`.
Confirm with `docker info` (`MemTotal` ≈ 7.8 GB). Stable since 2026-09-14.

### 4.4e Never point the pgvector image at the old `postgres-spm` folder

`volumes\postgres-spm` was written by the Alpine image; the pgvector image
is Debian. The two sort text differently, so Postgres would start, look
fine, and trust indexes built in the wrong order. That is why the data was
**exported and imported** into `volumes\postgres-spm-pgvector` rather than
the folder being reused, and why the image pins the Debian release as well
as the version.

### 4.5a Python crashes printing Arabic to the console

**Symptom:** `UnicodeEncodeError: 'charmap' codec can't encode characters`
when a script prints Arabic — even though the data itself is fine.

**Cause:** Windows consoles default to cp1252, which has no Arabic. It's a
*display* failure, not a data failure, and it will crash a script that was
otherwise working.

**Fix:** prefix the command with `PYTHONIOENCODING=utf-8`:

```bash
PYTHONIOENCODING=utf-8 .venv/Scripts/python -m pytest tests/ -q
PYTHONIOENCODING=utf-8 .venv/Scripts/python some_script.py
```

Writing to a file with `encoding="utf-8"` is unaffected — only stdout is.
Expect to need this constantly, since most of the corpus is Arabic.

### 4.5 Git Bash path mangling when touching container paths

Commands like `docker exec <container> tail /var/log/...` run through Git
Bash's MSYS layer will mangle the leading `/var/...` into a Windows path
and fail with "No such file or directory". Prefix with
`MSYS_NO_PATHCONV=1` when running such commands from this environment's
Bash tool.

---

## 5. Bringing the stack up / health-check sweep

```bash
cd "D:\MOF Enjaz Chatbot\infra"
docker compose up -d
docker compose ps                                  # all 13 (+1 one-shot) present
```

First boot pulls a lot (Langfuse's full v3 stack + Grafana's all-in-one LGTM
image) — several minutes is normal.

```bash
# Quick per-service sanity checks
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3001    # Langfuse web  -> 200
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000    # Grafana LGTM  -> 200
curl -s -o /dev/null -w "%{http_code}\n" -k https://localhost:9443 # Portainer     -> 307
docker exec mof-redis redis-cli -a <REDIS_PASSWORD from .env> ping # -> PONG
```

---

## 6. Services, URLs, credentials — how to actually get into each one

All real credential values live in `infra/.env` (gitignored) — never
duplicated here. `infra/.env.example` documents every variable name with
a blank value.

| Service | URL | Purpose | Credentials (var name in `.env`) |
|---|---|---|---|
| Postgres (SPM) | `localhost:5432` | SPM data and the document vectors — `projects`, `users`, `project_assignments`, `document_links`, `document_content`, `document_chunks`, and the four registers `risks` / `issues` / `change_requests` / `deliverables` (see §8) | `POSTGRES_SPM_USER` / `POSTGRES_SPM_PASSWORD`, db `POSTGRES_SPM_DB` |
| Redis | `localhost:6379` | Celery broker + result backend for the ingestion worker, and the store behind the cross-process stage locks | `REDIS_PASSWORD` |
| **الوكيل الذكي / Smart Agent Platform** | **http://localhost:8000** | **The application itself** — sign-in, project picker, assistant chat, knowledge base, styled to the MOF design (DIN Next LT Arabic, #005459). `/docs` for the OpenAPI UI. Container `mof-chat-api`, reachable from this machine only; rebuild after code changes with `docker compose up -d --build chat-api` | **Demo sign-in:** any seeded address (e.g. `noura.alharbi@enjaz.gov.sa`) with password `Enjaz@2026` |

⚠️ **That password is a demo credential for four fictional users in a mock
dataset, not a secret in the sense of `infra/.env`.** It is written here
because a demo nobody can sign in to is not a demo. It must never be
carried into anything real, and migration `015` says so beside the data.
The four addresses are `fahad.alqahtani@`, `noura.alharbi@`,
`abdullah.alshehri@` and `reem.aldosari@enjaz.gov.sa` — only Noura holds
three projects (PRJ-02, PRJ-05, PRJ-06), so she is the one that exercises
the switcher. Fahad holds PRJ-01, Abdullah PRJ-03, Reem PRJ-04.
**PRJ-07, PRJ-08 and TEST-PROJECT are assigned to nobody**, so no one can
open them in the app — TEST-PROJECT, the 13 real documents, included. One
row in `project_assignments` changes that.
| Langfuse | http://localhost:3001 | LLM execution tracing — **in use since 2026-08-16**. Turns of one conversation appear as a single **session**, attributed to the user, with a span per phase | Own account, created in-browser (unrelated to Enjaz/AD auth). API keys: `LANGFUSE_SECRET_KEY`/`LANGFUSE_PUBLIC_KEY` |
| Grafana (LGTM) | http://localhost:3000 | App workflow observability — **in use since 2026-08-16**. Traces under service `enjaz-chat` in Tempo; OTLP on :4317/:4318 | `GRAFANA_ADMIN_USER`/`GRAFANA_ADMIN_PASSWORD` |

**Both receive the same spans from one instrumentation.** Langfuse v3
exposes an OTLP endpoint (`/api/public/otel/v1/traces`, Basic auth with the
project keys), so there is no second SDK. Enable with
`OBSERVABILITY_ENABLED=true` in `infra/.env`; see `observability/tracing.py`
and `STATUS_AND_ROADMAP.md` §19.

⚠️ **`LANGFUSE_CAPTURE_CONTENT=true` puts project material into BOTH trace
stores, and a trace store has no notion of AC09.** The name says Langfuse,
but the one instrumentation exports identical attributes to Grafana: every
step's input and output — the question and answer, the passages retrieval
found, the project record, the full prompt. Anyone who can sign in to
*either* tool can read every project's material, regardless of assignment.
(This was documented as Langfuse-only until 2026-09-14; the prompt had in
fact been reaching Tempo all along.) Acceptable here only because both are
containers on this machine holding the same corpus. Set it `false` against
anything shared or hosted; timing and token counts, which are most of the
operational value, are unaffected.

**Reading a trace.**
- *Langfuse* (http://localhost:3001 → Traces): open a `chat.turn`. The trace
  shows the question and answer; `retrieval.search` shows the passages found
  with their scores — the first place to look when an answer is wrong. Only
  turns recorded after 2026-09-14 carry content on every step.
- *Grafana* (http://localhost:3000 → Explore → data source **Tempo** →
  Search → Run query): the timeline of each step. Content is there too,
  under **Span Attributes** as `langfuse.observation.input` / `output`, but
  unformatted — use Langfuse to read it and Grafana to see where time went.
  Tempo's own query port is not published; scripts reach it through
  Grafana's datasource proxy (`INVENTORY.md` §7).
| Portainer | https://localhost:9443 | Docker/container management UI | Own admin account, created in-browser (see §4.3 if the 5-min setup window expires) |
| MinIO console | http://localhost:9003 | Langfuse's internal blob storage (debugging only) | `MINIO_ROOT_USER`/`MINIO_ROOT_PASSWORD` |

**Postgres (SPM) — no browser access, it's not a webpage.** Three ways in:

1. **Ask the assistant** — has Docker access, can run any query directly.
2. **`psql` via Docker, no local install**:
   ```bash
   docker exec -it mof-postgres-spm psql -U spm_admin -d spm_data
   ```
   Then `\dt` (list tables), `\d <table>` (schema), `\q` (exit).
3. **DBeaver** (portable, installed at
   `D:\MOF_Installations\tools\dbeaver-ce-portable\dbeaver\dbeaver.exe` —
   see §3): launch it, **Database → New Database Connection → PostgreSQL**,
   host `localhost`, port `5432`, database `spm_data`, username
   `spm_admin`, password from `.env`. Let it download the PostgreSQL JDBC
   driver on first connect (its own small internal driver cache, not a
   separate install). Gives a full visual table browser + SQL editor.

**Grafana, Langfuse, MinIO console** — plain web UIs, just open the URL.

**The vectors** — rows in `document_chunks`, so DBeaver or `psql` is enough:

```bash
MSYS_NO_PATHCONV=1 docker exec -i mof-postgres-spm psql -U spm_admin -d spm_data -c "SELECT project_code, count(*) FROM document_chunks GROUP BY 1 ORDER BY 1"
```

**Portainer** — first visit needs an admin account created within a
5-minute window (§4.3); if you miss it, `docker restart mof-portainer`
reopens the window.

**Redis** — no UI; check it's alive with
`docker exec mof-redis redis-cli -a <REDIS_PASSWORD from .env> ping` (→
`PONG`), or ask the assistant.

---

## 7. Reload / change rules

| You changed | What to do |
|---|---|
| `docker-compose.yml` | `docker compose up -d` (recreates only what changed) |
| `.env` | `docker compose up -d` (containers using the changed var need recreation — compose handles this automatically on `up -d`) |
| `postgres-spm/init/*.sql` | Only runs on **first** container creation. To re-apply: stop the container, delete `D:\MOF_Installations\volumes\postgres-spm\`, then `docker compose up -d postgres-spm` (destructive — wipes existing data) |
| `postgres-spm/migrations/*.sql` | Ongoing, additive schema changes. **Add the file, then run the migration runner** (below) — never apply by hand. Numbered sequentially; each file should still be written idempotently (`IF NOT EXISTS` / `ON CONFLICT DO NOTHING`). This is the "raw SQL migrations" pattern from `SOLUTION_ARCHITECTURE.md` §4.5 — distinct from `init/`, which only ever runs once on a fresh volume. |
| Adding a new service | Follow the pattern in §2: bind-mount its data to `D:\MOF_Installations\volumes\<service>`, add env vars to both `.env` and `.env.example`, never write real secrets into `.env.example` |

---

## 7b. The migration runner

Never apply migrations by hand — use the runner. It's the only thing that
keeps `schema_migrations` (the record of what's actually been applied) in
sync with reality.

```bash
python infra/postgres-spm/apply_migrations.py --status   # preview, changes nothing
python infra/postgres-spm/apply_migrations.py            # apply anything pending
```

Rebuilding the database from empty is then one command instead of twelve.

**What it does for you:**

| Guarantee | How |
|---|---|
| A migration never half-applies | Each file runs in a **single transaction** — `psql` otherwise autocommits per statement, so a file failing on statement 3 would leave 1–2 applied |
| No false "applied" records | A migration is recorded **only after** it succeeds |
| Edited-after-applying is caught | Each file's **SHA-256 is stored and re-verified** every run. Drift stops the run with an explanation |
| Clear failure when Docker is down | Pre-flight container check, rather than a cryptic docker error |
| Arabic in seed files survives | SQL is piped to `psql` as raw **bytes**, sidestepping the shell codepage (see §4.5) |

**On drift:** if you edit an already-applied migration, the run refuses —
the database no longer matches the file that supposedly produced it. Review
the edit; if it was genuinely cosmetic, `--allow-drift` refreshes the
recorded checksums.

⚠️ **Checksums are computed on content with line endings normalised to LF,
not on raw bytes.** This matters: `core.autocrlf=true` on Windows rewrites
line endings on checkout, so raw-byte hashing would flag every file as
drifted on a fresh clone. `.gitattributes` pins `*.sql` to LF as a second
defence — both were needed, and the LF normalisation is the one that
actually holds.

---

## 7c. Row-level security — the SQL isolation boundary

Two database roles, deliberately:

| Role | Used by | Access |
|---|---|---|
| `spm_admin` | **Ingestion pipeline** | Owner — full access, **bypasses RLS** (it legitimately needs cross-project reach to process every document) |
| `spm_app` | **Chat application** | `SELECT` only, **RLS-constrained to one project** |

`spm_app` is `SELECT`-only because the BRD states the assistant performs no
write operations against any system — that constraint is now enforced by
the database rather than by convention (verified: `UPDATE` and `DELETE`
both return `permission denied`).

⚠️ **`spm_app`'s password is set by migration `021`, from `infra/.env`, and
must never be written into a migration again.** Migration `013` created the
role with the password spelled out in the file, so the live credential sat
in every clone of the repository until it was found and rotated on
2026-11-08 (`STATUS_AND_ROADMAP.md` §27). `apply_migrations.py` substitutes
`${POSTGRES_SPM_APP_PASSWORD}` as a quoted SQL literal just before the SQL
reaches psql; the tracked file holds only the placeholder, and a missing or
empty value fails the run rather than setting a blank password.
`tests/test_apply_migrations.py` fails on any migration with a literal
`PASSWORD '…'`. After rotating it again, recreate the app so its pool picks
the new value up: `docker compose up -d chat-api`.

Policies cover `projects`, `document_links`, `document_content`,
`project_assignments` (migration 013) and the four registers `risks`,
`issues`, `change_requests`, `deliverables` (migration 019).

⚠️ **RLS is granted PER TABLE, and a new table starts with none.** Adding a
table and granting the app role `SELECT` is a one-line change that opens
every project's rows with no error and no warning. `tests/test_rls.py`
asks the catalog rather than a hard-coded list, so it covers tables that
did not exist when it was written — verified on 2026-11-03 by disabling RLS
on `risks` and watching
`test_every_table_the_app_can_read_is_scoped_or_exempt` fail by name. A
table that genuinely should be unscoped goes in `INTENTIONALLY_UNSCOPED`
with the reason written down, not left out of the policy list.

### ⚠️ The app MUST use `SET LOCAL`, never `SET`

```sql
BEGIN;
SET LOCAL app.current_project  = 'PRJ-03';
SET LOCAL app.current_username = 'noura.alharbi';
-- ... queries ...
COMMIT;   -- scope resets automatically
```

**A plain `SET` persists on the connection after the request ends.** With a
connection pool, the next request to borrow that connection inherits the
previous project's scope — a cross-project leak *created by the isolation
mechanism itself*. `SET LOCAL` is scoped to the transaction and resets on
commit or rollback (verified: 5 rows visible inside the transaction, 0
after commit).

### What this buys

A forgotten `WHERE` clause stops being a breach:

```sql
-- as spm_app, scoped to PRJ-01
SELECT * FROM document_links;   -- 5 rows, all PRJ-01 (not 58 across 9 projects)
SELECT * FROM document_links WHERE project_code = 'PRJ-03';   -- 0 rows
```

**Fail-closed by construction:** `current_setting(..., true)` returns `NULL`
when unset, and `code = NULL` is never true — so a session that forgets to
scope itself sees **nothing**, rather than everything.

### What RLS does *not* solve

If the session is scoped to the wrong project, RLS faithfully serves that
wrong project. Validating the requested project against
`project_assignments` before opening the session remains application code —
but that reduces the places correctness matters from *every query ever
written* to *one gate that can be reviewed and tested once*.

---

## 8. SPM database schema (as of migrations 001–023)

| Table | Purpose | Key columns |
|---|---|---|
| `projects` | Project entity data | `code` (PK), `name_ar`/`name_en`, `status` (`on-track`/`at-risk`/`delayed`/`completed`; its Arabic form is supplied to the model from `Application/backend/spm.py`), `start_date`, `planned_end_date`, `budget_sar`, `sponsoring_department_ar`/`_en`. **016** — the ten-field overview: `owner_ar`/`_en`, `manager_ar`/`_en`, `completion_percent`, `phase_ar`/`_en`, `stage_ar`/`_en`. **017** — `updated_at`, maintained by a trigger and backfilled to `created_at`, so the record's date is honest |
| `users` | Mock AD accounts | `username` (PK), `full_name_ar`/`_en`, `email`. **015** — `password_hash` (PBKDF2) for the demo sign-in. The assistant addresses users by the first word of each name, titles skipped and "Abd" compounds kept whole |
| `project_assignments` | **The access-control boundary** — a project with no row here is invisible to every user, by construction, not application logic (BRD AC09) | `username`, `project_code` (composite PK, both FKs) |
| `document_links` | Structured project↔document relationship (AC11), source for the knowledge-base page's type + indexing-status columns (AC10) | `project_code` (FK), `filename`, `file_path`, `doc_type` (**free text, not an enum** — real documents don't fit a closed category set), `language`, `contains_table`, `indexing_status` (`pending`/`indexing`/`indexed`/`failed`). Pipeline diagnostics: `error_message` (why it failed; cleared on later success), `indexed_at` (last successful index — lets AC10 show "indexed 3 days ago", not just "indexed"), `chunk_count` (sanity check — a 20-page doc yielding 1 chunk means the chunker broke). Change detection: `file_hash` (SHA-256; `NULL` = never scanned, treated as new) + `file_size_bytes` (cheap `stat`-based pre-check before hashing) — lets the scanner tell new/unchanged/modified apart so unchanged files are skipped free and edited ones are re-indexed |
| `document_content` | OCR output cache, 1:1 with `document_links`. Exists so a chunking-strategy change never forces a re-OCR (which costs money per page). **The presence of a row here is the "OCR done" marker** — deliberately avoids a separate `ocr_status` column, so a failed embed/index step never re-pays for OCR | `document_link_id` (PK + FK, cascade), `markdown` (feeds chunking), `raw_response` (JSONB — full DI response, keeps structured tables/geometry that markdown drops), `page_count`, `ocr_model`, `ocr_api_version`, `extracted_at` |
| `document_chunks` | **023** — the document vectors (pgvector), one row per chunk. Written by the pipeline, searched by the chat app, filtered to one project by row-level security. See `SOLUTION_ARCHITECTURE.md` §4.2 and §4.7 | (`document_link_id`, `chunk_index`) PK, `project_code` (FK together with the document, cascade), `embedding vector(1536)`, `text`, `page`, `section`, `char_start`/`char_end`, `has_table` |

### The four registers (migrations 018–020, added 2026-11-03)

BRD v1.1 §5.3.6 names these as inputs alongside the project record and its
documents. Field names and types follow the SPM input data schema v0.3,
sheet "UC3 Enterprise Assistant". See `STATUS_AND_ROADMAP.md` §25 and
`SPM_DATA_MODEL_ERD.md`.

| Table | Purpose | Key columns |
|---|---|---|
| `risks` | The risk register, read as rows so "which risks are still open" is answerable — the Risk Register *documents* could only answer "what does the register say" | `risk_id` (PK), `project_code` (FK), `risk_title`, `description`, `risk_level`, `risk_owner`, `status`, `mitigation_plan`, `due_date`, `category`, `probability`, `impact`, `closure_notes`, `source` (`Manual`/`AI`) |
| `issues` | The issues register | `issue_id` (PK), `project_code` (FK), `issue_title`, `description`, `priority`, `owner`, `status`, `resolution`, `raised_date`, `resolved_date` |
| `change_requests` | Change requests and their schedule impact | `cr_id` (PK), `project_code` (FK), `cr_title`, `cr_type` (Scope/Schedule/Budget), `justification`, `impact_description`, `schedule_impact_days`, `status`, `requested_date`, `decision_date` |
| `deliverables` | Deliverables and delivery status — committed vs actual is what makes "delivered late" answerable | `deliverable_id` (PK), `project_code` (FK), `deliverable_name`, `deliverable_type`, `milestone_id` (plain column until `milestones` exists), `weight_pct`, `committed_date`, `delivered`, `actual_delivery_date`, `status`, `acceptance_status`, `reviewer_notes`, `modified_at`, `deletion_status` |

⚠️ **Choice fields are free text, like `document_links.doc_type`.** The
sheet marks `status`, `priority` and `risk_level` as SharePoint `choice`,
but the actual value lists are still TBC. A CHECK constraint guessed now
would reject real SPM data later, and a row that cannot be stored is worse
than one stored with an unfamiliar status.

⚠️ **The seeded statuses are six different vocabularies, on purpose.** The
risk rows were *extracted* from the six Risk Register documents, and the
six authors wrote `نشط`, `مراقَب`, `قيد المتابعة على مستوى الفريق`,
`مُصعّد إلى لجنة التوجيه`. Nothing maps them onto a common set — that would
be invention. A real SPM supplies the list (REF lookups on the schema
sheet).

⚠️ **Migration 019 is the other half of 018 and the two must never be
split.** RLS is granted per table: a register created without a policy is
readable across every project and nothing warns. See §7c.

Current data (2026-08-08, registers 2026-11-03): 9 projects, 4 users,
6 assignments, **58 document links, all 58 carrying a real SHA-256 and a
real `file_path`**, plus **64 risks, 21 issues, 12 change requests and
27 deliverables**
(Stage 0 has run, so the seeded placeholders are gone), and **58
`document_content` rows — the full corpus is OCR'd** (Stage 1). All 58 are
now `indexing_status='indexed'` with a `chunk_count` and `indexed_at`:
Stages 2+3 have run, and **749 vectors across 10 projects live in
`document_chunks`**. Query it
via `docker exec -it mof-postgres-spm psql -U spm_admin -d spm_data`, or
visually via DBeaver (§3) — see `STATUS_AND_ROADMAP.md` §7 for exactly
what's in `TEST-PROJECT`.

`document_content` records **155 pages** of extraction in **3.3 MB**, of
which **154 were billed** — the one fallback-extracted document counts as
a page but cost nothing. The raw
Document Intelligence JSON is ~9.3 MB, and Postgres TOAST-compresses it.
Which extractor produced each row is recorded:

```sql
SELECT ocr_model, count(*) FROM document_content GROUP BY 1;
--  prebuilt-layout    | 57
--  native:python-docx |  1   <- DI rejected this file; see SOLUTION_ARCHITECTURE.md 4.9
```

⚠️ **Verifying `file_path` with `LIKE` will lie to you.** `\` is `LIKE`'s
escape character, so `file_path LIKE 'D:\MOF_DataSample\%'` matches
**nothing** and looks exactly like a data bug. Use
`starts_with(file_path, 'D:\MOF_DataSample\')` instead.
