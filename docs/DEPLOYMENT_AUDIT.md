> **Dated snapshot (2026-09-28).** Written before the multi-user work and many pipeline changes. Treat each finding as
> *to re-check* (the ones re-checked on 2026-12-29 are listed in STATUS.md item 10), not as current fact. Current status: [STATUS.md](STATUS.md).

# Visay AI Video Generation Platform — Deployment Audit

**Date:** 2026-09-28  
**Version:** 1.0.0 (based on commit 2c68062)  
**Audience:** Technical leadership / DevOps / Product  

---

## EXECUTIVE VERDICT

### ⚠️ CONDITIONAL GO — **Not Production Ready Without Fixes**

**Summary:** The platform is architecturally sophisticated with novel features (audio-first rendering, entity-aware asset routing, niche-based channels, two-pass AI keyword generation). However, **critical infrastructure gaps, security vulnerabilities, and operational blindspots** must be resolved before any real deployment.

**Confidence Level:** 65/100 — Core pipeline works; operational maturity is low.

---

## CRITICAL DRAWBACKS & RISKS

### 1. Infrastructure Hard Dependencies (Blockers)

| Dependency | Status | Risk |
|------------|--------|------|
| **MySQL 8.0+** | Required, not containerized | ❌ **Deploy fails without it** — no SQLite fallback, no Docker Compose |
| **FFmpeg (full build)** | Required, PATH-only config | ❌ **Silent failures** if missing/partial — no startup validation |
| **Python + edge-tts** | Required for free TTS | ❌ **Windows PATH issues** — `python` vs `python3`, pip install not automated |
| **Node.js 20+** | Required | ✅ Standard |

**No `docker-compose.yml`, no `Dockerfile`, no provisioning scripts.** You must manually provision a VM, install MySQL, FFmpeg, Python, Node, configure `.env`, run migrations.

---

### 2. Security Vulnerabilities (High Severity)

| Issue | Location | Impact |
|-------|----------|--------|
| **JWT Secret default** | `config/index.js:148` | `your-secret-key-change-in-production` — **anyone can forge tokens** |
| **No bcrypt cost config** | `auth.service.js` | Uses default cost (10) — acceptable but not configurable |
| **Refresh tokens stored in plaintext** | `auth.service.js:142` | DB breach = full account takeover for 30 days |
| **No rate limiting on auth endpoints** | `auth.routes.js` | Brute-forceable login/register |
| **CORS origin = `*` in development** | `app.js` | If deployed without env override, open to CSRF |
| **No Helmet/security headers** | `app.js` | Missing CSP, HSTS, X-Frame-Options |
| **API keys in `.env.example` committed** | `.env.example` | Template encourages committing real keys |
| **No request size limits** | `app.js` | DoS via large script uploads (50k chars but no body parser limit) |

---

### 3. Operational Blindspots

| Gap | Consequence |
|-----|-------------|
| **No health checks** | K8s/ECS/Cloud Run can't probe readiness/liveness |
| **No structured logging / log aggregation** | `console.log` + pino — no correlation IDs across requests |
| **No metrics / Prometheus** | Zero observability: job duration, queue depth, error rates, provider latency |
| **No distributed tracing** | Can't debug multi-stage pipeline failures |
| **No backup/restore strategy for MySQL** | Data loss = catastrophic |
| **No job cleanup / retention policy** | `storage/jobs/` grows unbounded — disk fills, server crashes |
| **No graceful shutdown handling for in-progress jobs** | `SIGTERM` kills FFmpeg mid-render → corrupted output |
| **No database migration system** | Schema changes = manual SQL |

---

### 4. Scalability Ceiling (Single-Instance Only)

| Limitation | Current | Needed for Scale |
|------------|---------|------------------|
| **Job queue** | In-memory array (`job.manager.js`) | Redis Bull/BullMQ or RabbitMQ |
| **File storage** | Local disk (`./storage`) | S3/GCS + CDN |
| **FFmpeg workers** | Sequential, single process | Worker pool / Kubernetes Jobs |
| **Session store** | MySQL `user_sessions` table | Redis cluster |
| **Entity cache** | Per-job JSON file | Redis with TTL |
| **Concurrent jobs** | 1 at a time (blocking) | Horizontal scaling |

**Current architecture cannot run multiple instances.** Job state lives on local disk; `job.manager.js` loads `state.json` from filesystem.

---

### 5. Cost & Provider Risks

| Provider | Free Tier | Risk |
|----------|-----------|------|
| **Gemini (Google AI Studio)** | 1,500 req/day | **Hard limit** — 131-scene job = 5 chunks = 5 calls. ~300 jobs/day max. |
| **Edge-TTS** | Free (Microsoft) | Requires Python + `pip install edge-tts`; no SLA; CLI-based, brittle |
| **Fish Audio** | `s2.1-pro-free` model | New provider, unknown stability; API key required even for free tier |
| **Wikimedia Commons** | Free | Rate limits undocumented; 500ms delay hardcoded; no auth = no priority |
| **Pexels/Pixabay/Unsplash** | Free tiers (200-500 req/hr) | **Will hit limits fast** — 131 scenes × 3 providers = 393 calls/job |
| **Cloudflare Workers AI** | 100K neurons/day free | Requires separate Worker deployment; not included in repo |

**No cost tracking, no budget alerts, no fallback provider prioritization by cost.**

---

### 6. Data Integrity & Correctness Bugs

| Bug | File | Impact |
|-----|------|--------|
| **Entity cache TTL not enforced on read** | `entity-cache.service.js` | Expired entries returned; 7-day TTL only checked on write |
| **`pickUnusedCandidate` falls back to used asset** | `resource.service.js:619` | Duplicate visuals across scenes |
| **No validation of `actualDuration` > 0** | `video.service.js:1044` | Zero-duration clips crash renderer |
| **FFmpeg `drawtext` font paths hardcoded to Windows** | `video.service.js:579` | **Fails on Linux/macOS** — `C:/Windows/Fonts/arial.ttf` |
| **`sanitizeForFFmpeg` strips too aggressively** | `video.service.js:121` | Loses punctuation in quotes/stats; may produce empty strings |
| **`job.manager.ts` progress can exceed 100%** | `job.manager.js` | UI shows >100% during music assembly |
| **No transaction wrapping for multi-table auth ops** | `auth.service.js` | Partial writes on failure (user created, session failed) |

---

## USER EXPERIENCE ASSESSMENT

### ✅ Strengths

| Area | Rating | Notes |
|------|--------|-------|
| **Script input flexibility** | ★★★★★ | 3 formats (prose, paragraphs, `[SCENE N]` markers) — excellent UX |
| **Niche/channel system** | ★★★★★ | Reusable configs with AI prompts, voices, visual styles — unique differentiator |
| **Real-time job progress** | ★★★★☆ | WebSocket-style polling with per-stage percentages |
| **Scene review/keyword editing** | ★★★★☆ | Users can override AI keywords before rendering — crucial control |
| **Video preview in browser** | ★★★★☆ | Native `<video>` playback with timestamp scrubbing |
| **Custom video builder** | ★★★★☆ | Scene-by-scene editor, trim/speed/upload — powerful for creators |
| **Multi-mode support** | ★★★★★ | 7 distinct modes (documentary, short, podcast, etc.) with tailored configs |

### ❌ Weaknesses

| Area | Rating | Issue |
|------|--------|-------|
| **Error messaging** | ★★☆☆☆ | "Job failed" with stack trace — no user-friendly guidance |
| **No job cancellation** | ☆☆☆☆☆ | Once started, cannot stop — wastes credits/time |
| **No draft/auto-save** | ☆☆☆☆☆ | Browser refresh = lost script |
| **No video quality selector** | ★★☆☆☆ | Fixed CRF/preset per mode — no 4K/1080p/720p toggle |
| **No thumbnail generation** | ★★☆☆☆ | Library shows first frame only |
| **Mobile responsive** | ★★☆☆☆ | Dashboard usable but cramped; custom builder broken on mobile |
| **Accessibility** | ★☆☆☆☆ | No ARIA labels, keyboard nav broken in custom builder, color contrast issues |
| **Onboarding/empty states** | ★★☆☆☆ | No guided first run, no tooltips for advanced features |
| **Progress estimation** | ★★☆☆☆ | "Rendering 45%" — no ETA, no stage time estimates |

---

## REQUIRED FIXES BEFORE LAUNCH (P0 — Blockers)

### Security (Do First)
1. **Generate cryptographically strong JWT secret** (64+ chars) and enforce via startup validation
2. **Hash refresh tokens** in DB (bcrypt) — never store plaintext
3. **Add rate limiting** on `/auth/*` (express-rate-limit)
4. **Add Helmet middleware** with CSP, HSTS, frame options
5. **Restrict CORS** to explicit origins via env var
6. **Add request body size limit** (e.g., 1MB for JSON)

### Infrastructure
7. **Create `Dockerfile` + `docker-compose.yml`** with MySQL, Redis, app
8. **Add health endpoints** (`/health`, `/ready`) checking DB, FFmpeg, disk space
9. **Containerize FFmpeg** (use `jrottenberg/ffmpeg` base image)
10. **Add database migration system** (knex, db-migrate, or custom)

### Reliability
11. **Implement graceful shutdown**: drain in-progress jobs, save state, exit cleanly
12. **Add job retention/cleanup cron** (delete jobs > 30 days, cap storage at 50GB)
13. **Fix Windows-only font paths** — bundle fonts or use fontconfig
14. **Validate `actualDuration`** at audio generation time; reject ≤ 0
15. **Add transaction wrapper** to `auth.service.js` register/login

---

## REQUIRED FIXES BEFORE LAUNCH (P1 — High Priority)

### Observability
16. **Structured JSON logging** with correlation IDs (requestId → jobId)
17. **Prometheus metrics**: `jobs_total`, `job_duration_seconds`, `provider_latency_seconds`, `ffmpeg_render_seconds`, `errors_total`
18. **Error tracking** (Sentry/DataDog) with context

### Scalability Prep
19. **Extract job queue to Redis** (BullMQ) — enables horizontal workers
20. **Move file storage to S3/GCS** with signed URLs
21. **Externalize entity cache to Redis** with TTL
22. **Add worker pool** for FFmpeg (separate process pool)

### Cost Control
23. **Provider priority by cost** (free → paid) with config
24. **Per-job cost estimation** (API calls × provider pricing)
25. **Daily budget limits** with circuit breaker

### UX
26. **Job cancellation API + UI button**
27. **Draft auto-save to localStorage**
28. **Quality preset selector** (4K/1080p/720p)
29. **Thumbnail generation** (FFmpeg extract frame at 10%)
30. **Accessibility audit** (WCAG 2.1 AA)

---

## NICE TO HAVE (P2 — Post-Launch)

- Multi-region deployment with CDN
- Webhook callbacks for job completion
- Team/workspace collaboration (shared niches, approval workflows)
- Analytics dashboard (views, completion rates, popular niches)
- A/B testing framework for prompts/voices
- Scheduled/published video pipeline (YouTube/TikTok API integration)
- i18n support
- Dark mode (partial exists in Tailwind config)

---

## INFRASTRUCTURE REQUIREMENTS CHECKLIST

### Minimum Viable Deployment (Single VM)
- [ ] Ubuntu 22.04+ / Debian 12 / Windows Server 2022
- [ ] 4 vCPU, 16 GB RAM, 100 GB SSD (minimum for 1080p renders)
- [ ] MySQL 8.0 (local or managed)
- [ ] FFmpeg 6+ (full build with libx264, libfdk-aac)
- [ ] Python 3.10+ + `pip install edge-tts`
- [ ] Node.js 20 LTS
- [ ] PM2 or systemd for process management
- [ ] Nginx reverse proxy + TLS (Let's Encrypt)
- [ ] `.env` with all secrets (see `.env.example`)

### Production-Grade (Kubernetes)
- [ ] K8s 1.28+ cluster
- [ ] Redis cluster (ElastiCache / Cloud Memorystore)
- [ ] Managed MySQL (CloudSQL / RDS / PlanetScale)
- [ ] S3-compatible object storage (R2 / S3 / GCS)
- [ ] Ingress controller + cert-manager
- [ ] Prometheus + Grafana + Loki
- [ ] HorizontalPodAutoscaler for worker deployment
- [ ] KEDA for event-driven scaling (job queue length)
- [ ] Separate FFmpeg worker pods (resource limits: 2CPU/4GB per job)

---

## SECURITY CONSIDERATIONS SUMMARY

| Category | Status | Action Required |
|----------|--------|-----------------|
| **Authentication** | ⚠️ Partial | JWT rotation, refresh token hashing, rate limiting |
| **Authorization** | ✅ Good | Tier-based (free/premium), resource ownership checks |
| **Input Validation** | ⚠️ Partial | Zod schemas on some routes; script input sanitized but not all |
| **Secrets Management** | ❌ Missing | `.env` only — use Vault / AWS Secrets Manager / Doppler |
| **Dependency Scanning** | ❌ Missing | Add `npm audit` + `snyk` / `dependabot` to CI |
| **SAST/DAST** | ❌ Missing | Add CodeQL / Semgrep to pipeline |
| **Penetration Test** | ❌ Not done | Required before public launch |

---

## RECOMMENDED DEPLOYMENT PATH

### Phase 1: Hardening (2-3 weeks)
1. Fix all P0 blockers
2. Add Docker + Compose
3. Implement health checks + graceful shutdown
4. Security hardening (JWT, rate limits, Helmet)
5. Add structured logging + basic metrics

### Phase 2: Operational Maturity (2-3 weeks)
1. Redis queue + worker separation
2. S3 storage + CDN
3. Job retention + cleanup
4. Cost tracking + budgets
5. Error tracking (Sentry)

### Phase 3: Scale & Polish (Ongoing)
1. K8s manifests + Helm charts
2. Horizontal autoscaling
3. UX improvements (cancellation, drafts, thumbnails)
4. Accessibility audit
5. Multi-region / disaster recovery

---

## FINAL RECOMMENDATION

**Do not deploy to production users in current state.** The platform has exceptional core technology (audio-first pipeline, entity routing, niche system) but **operational maturity is at "hobby project" level**.

**Invest 4-6 weeks in hardening** (Phases 1-2 above) before any public launch. The codebase is well-structured enough that these fixes are straightforward — no rewrites needed, just engineering investment.

**If you must launch sooner:** Deploy to a **closed beta (invite-only, <50 users)** on a single beefy VM with manual ops, explicit "beta" disclaimer, and daily backups. Monitor disk, memory, and API quotas religiously.

---

## FILES TO PRIORITIZE REVIEWING

| File | Why |
|------|-----|
| `server/src/config/index.js` | All env validation, JWT secret default |
| `server/src/auth/auth.service.js` | Token generation, refresh token storage |
| `server/src/jobs/job.manager.js` | State machine, persistence, progress |
| `server/src/jobs/pipeline.js` | Main orchestrator, error handling |
| `server/src/services/resource/resource.service.js` | Asset routing, fallback chains, entity cache |
| `server/src/services/video/video.service.js` | FFmpeg rendering, Windows font paths |
| `server/.env.example` | Required secrets inventory |
| `client/src/pages/Dashboard.jsx` | UX flow, error handling, WebSocket polling |
| `server/src/app.js` | Express setup, missing middleware |

---

*Audit based on commit 2c68062 (v1.0.0 tag) and full codebase review as of 2026-09-28.*