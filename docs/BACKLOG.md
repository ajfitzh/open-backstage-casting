# Open Backstage — Engineering & Architecture Backlog

> **DEVELOPER DIRECTIVE:** Work items are prioritized based on the platform architecture audit. Complete jobs sequentially within each phase. Ensure all automated tests (`npm run test`) and typechecks (`npm run typecheck`) pass before promoting any task.

---

## 🏆 Current Architecture Scorecard & Benchmarks

| Pillar | Focus Domain | Initial Grade | Baseline GPA | Target Grade | Target GPA |
|---|---|---|---|---|---|
| 1 | Multi-Tenant Routing & Isolation | B | 2.80 | A | 3.80 |
| 2 | Data Layer & Query Architecture | B- | 2.70 | A- | 3.70 |
| 3 | Auth & Access Security | B- | 2.70 | A | 3.80 |
| 4 | Type Safety & Schema Drift | C- | 1.80 | A- | 3.70 |
| 5 | Component Hierarchy & State | D | 1.10 | B+ | 3.30 |
| 6 | Capacitor & Native iOS Support | B- | 2.70 | A- | 3.70 |
| 7 | Media, Real-Time & Audio Engines | B- | 2.70 | A- | 3.70 |
| 8 | Test Coverage & CI Operability | B+ | 3.20 | A+ | 4.00 |

---

## 🔴 Phase 1: Critical Stability & Decoupling (P0)

### Job 1.1: Component Decomposition & Modularization
| Attribute | Details |
|---|---|
| Status | **ACTIVE (In Progress)** |
| Goal | Break down monolithic pages (`director-deck`, `master-roster`) exceeding 800 lines into modular atoms and custom hooks |
| Action Items | Extract `useDirectorDeckState` hook; create isolated UI components; dynamically load WebGL/audio engines with `next/dynamic` |
| Acceptance | No single client file exceeds 250 LOC; bundle parse time reduced by >30%; all existing Playwright unit tests pass |

### Job 1.2: Type Safety & Zod Schema Validation
| Attribute | Details |
|---|---|
| Status | **QUEUED** |
| Goal | Eradicate runtime type drift within PostgreSQL JSONB properties |
| Action Items | Implement strict Zod schemas for `OrganizationSettings`; validate all incoming updates in server actions before writing |
| Acceptance | All JSONB reads/writes guarded by Zod schemas; strict schema parity validated without loose `as` assertions |

### Job 1.3: Data Layer Normalization
| Attribute | Details |
|---|---|
| Status | **QUEUED** |
| Goal | Extract high-velocity maps out of `organizations.settings` into relational Drizzle schemas |
| Action Items | Create relational tables for `production_mic_plots`, `rental_customer_meta`, and `family_ledgers`; generate migration scripts |
| Acceptance | Granular row-level writes eliminate concurrent JSONB overwrite conflicts; zero schema migration errors |

---

## 🟡 Phase 2: Security & Multi-Tenant Hardening (P1)

### Job 2.1: Authentication & Sandbox Access Lockdown
| Attribute | Details |
|---|---|
| Status | **QUEUED** |
| Goal | Eliminate plaintext password cookie checks in middleware and server actions |
| Action Items | Replace `SANDBOX_PASSWORD` cookie check with signed HMAC sessions; enforce rate-limiting on sensitive credential mutations |
| Acceptance | Automated penetration smoke test passes; no plaintext credentials accepted |

### Job 2.2: Multi-Tenant Database Guardrails
| Attribute | Details |
|---|---|
| Status | **QUEUED** |
| Goal | Prevent accidental data leakage between tenant organizations |
| Action Items | Wrap database transactions in tenant context helpers; evaluate PostgreSQL RLS rules for `organizationId` matching |
| Acceptance | Zero possibility of cross-tenant query execution even if manual `where(eq(...))` is omitted |

---

## 🟢 Phase 3: Mobile Native & Real-Time Polish (P2)

### Job 3.1: Offline Resilience & Capacitor Cache
| Attribute | Details |
|---|---|
| Status | **QUEUED** |
| Goal | Prevent blank screens in theater basements when internet connectivity drops |
| Action Items | Bundle local service worker shell in `capacitor-web/index.html`; queue check-ins and ticket scans in local IndexedDB |
| Acceptance | Barcode scanner functions offline and syncs automatically when connection is restored |

### Job 3.2: Audio & Real-Time Stage Management Reliability
| Attribute | Details |
|---|---|
| Status | **QUEUED** |
| Goal | Guarantee zero-latency sound cues and resilient WebRTC / OSC feeds |
| Action Items | Implement memory pre-buffering for sound cues; add exponential reconnect backoff to OSC relay scripts |
| Acceptance | LiveKit audio and OSC triggers reconnect seamlessly within 1.5 seconds of simulated packet loss |

### Job 3.3: Visual Regression & Ephemeral Database Testing
| Attribute | Details |
|---|---|
| Status | **QUEUED** |
| Goal | Protect mobile responsive stage views and simplify CI pipelines |
| Action Items | Add Playwright screenshot comparisons for mobile call sheets; containerize Postgres for deterministic integration runs |
| Acceptance | CI executes in <4 minutes with automated visual regression diff alerts |
