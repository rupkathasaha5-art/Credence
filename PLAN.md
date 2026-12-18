# Credence development plan

SPEC.md defines the product and acceptance requirements. Each milestone is a separately reviewable change. Complete and test one at a time. An unchecked item is pending unless marked in progress.

## Milestones and acceptance

- [x] **M0 · Project setup**. Initialized Git on its default branch and excluded local references and secrets. Configured a locked install, React/Vite/Tailwind, Express, MongoDB, Zod, environment checks, isolated tests, CI and setup docs. Lint, type checks, production build, three API/configuration tests and two Playwright startup checks passed locally. The user supplies the GitHub URL separately.
- [x] **M1 · Accounts and sessions** (SPEC 1). Organizer signup, shared organizer/staff login, remember me, restored sessions, logout and protected role-specific routes. Duplicate accounts, invalid credentials, role injection, tampered or expired cookies and unauthorized access are rejected. Eight API/configuration tests and ten browser checks passed, including local desktop and mobile reference comparisons. Staff provisioning and event ownership need events in M2–M3.
- [x] **M2 · Event builder and lifecycle** (SPEC 4). Organizers can preview, save, edit, publish, share and close events. Required details, optional capacity, participant types, owner access, timestamps and competing edits are validated. Closed events reject registrations. Signed Cloudinary uploads and failure handling were tested with a simulated provider. Lint, type checks, production build, 17 automated tests and 18 browser checks passed, including desktop and mobile builder comparisons. Pushed in `136049b`.
- [x] **M3 · Staff assignments** (SPEC 1, 4, 7). Owners can create and revoke single-use invitation links that expire in 24 hours. Staff see only assigned published desks. Tested concurrent acceptance, expiry, cross-organizer isolation, returning staff, unassigned staff and immediate server-side revocation. Lint, type checks, production build, 20 unit/API tests and 20 browser checks passed. Pushed in `82fb4f4`.
- [x] **M4 · Landing page and event discovery** (SPEC 2, 5). The home page explains the attendee journey and shows upcoming events. Guests can search published events by name or venue, filter by type, share links, sign in and start creating an event. Drafts stay private and shared links show closure status. Lint, type checks, production build, 22 unit/API tests and 26 browser checks passed. Pushed in `c138764`.
- [x] **M5 · Public registration and capacity** (SPEC 5, 13). Student and external registration, validation, duplicate prevention, capacity enforcement and optional waitlists are implemented. Only owners can promote the first waiting person into an available seat. Verified concurrent last-seat requests and simultaneous promotions. Lint, type checks, production build, 25 unit/API tests and 28 browser checks passed. Pushed in `4855f76`.
- [x] **M6 · QR tickets and delivery** (SPEC 6). Registration and promotion issue one random code atomically. The ticket page and Nodemailer attachment share an on-demand QR containing only that code. Verified uniqueness, private delivery retries, failure handling and prototype layout on desktop and mobile. Lint, type checks, production build, 26 unit/API tests and 30 browser checks passed. SMTP was simulated. Pushed in `d6c3263`.
- [x] **M7 · On-site check-in** (SPEC 7). Owners and assigned staff can scan QR tickets or enter codes manually. Verified one arrival across concurrent scans, invalid and wrong-event responses, revoked access, camera cleanup, manual fallback and desktop/mobile prototype layout. Lint, type checks, production build, 27 unit/API tests and 32 browser checks passed. Camera tests used a simulated video stream and mobile emulation. Pushed in `acb4692`.
- [x] **M8 · Dashboard and reports** (SPEC 3, 8). Added shared owner-scoped MongoDB metrics, Recharts activity by event-local week and hour, upcoming events, recent activity, management tabs and a searchable, paginated attendee list. Verified zero states, duplicate scans, waitlist exclusion, attendance, eligibility and seeded issuance counts. Desktop and mobile prototype checks, lint, type checks, production build, 29 unit/API tests and 34 browser checks passed. Pushed in `1050950`.
- [x] **M9 · Templates, issuance and delivery** (SPEC 9, 14). Added per-event text, accent and logo customization, PDF previews, authenticated Cloudinary storage, owner downloads, checked-in-only batch issuance after closure, QR URLs and email attachments with retries. Verified PDF contents, QR decoding, access control, repeat issuance, failures and desktop/mobile previews. Lint, type checks, production build, 31 unit/API tests and 36 browser checks passed. Cloudinary and SMTP were simulated. Pushed in `d0fa4f2`.
- [x] **M10 · Certificate verification** (SPEC 10). Public QR and manual lookup match issuance, closed event, confirmed registration and check-in. Only valid results show recipient and event details. Owners can permanently revoke and block further downloads and retries. Lint, type checks, production build, 33 unit/API tests and 42 desktop/mobile browser checks passed, including prototype comparison. Pushed in `26e8d70`.
- [x] **M11 · Feedback and recap** (SPEC 11). Closed events collect anonymous feedback. The server redacts common identifiers, validates Gemini themes with Zod and rechecks each citation against event records. Owners can inspect evidence and save a revision-checked narrative alongside shared report figures. Lint, type checks, production build and 36 unit/API tests passed with simulated AI. All 42 browser checks passed across the full run and the desktop/mobile prototype rerun. Pushed in `17cc3c2`.
- [x] **M12 · Offline check-in** (SPEC 12). Opt-in IndexedDB queues isolate each account and event. Manual reconciliation rechecks current access, preserves previous arrivals and distinguishes accepted, rejected and review outcomes. Tested disconnection, reload after reconnecting, lost access, account changes, collisions and interrupted sync. Lint, type checks, production build, 36 unit/API tests and 46 desktop/mobile checks passed across the full run and targeted rerun. Pushed in `9563149`.
- [x] **M13 · Local release review** (SPEC 15 and acceptance criteria). Lint, types, production build, 38 unit/API tests and 52 desktop/mobile checks passed. Reviewed all eight prototype screens, keyboard focus, sampled increased contrast, loading, empty, success and error states. Checked secrets, HTTPS configuration, security headers, rate limiting and documentation. Paused for push confirmation.
- [ ] **Deferred by request · Deployment and live smoke tests.** Confirm public HTTPS origin, proxy handling, rate limits and provider configuration for the selected host. Obtain explicit approval before provisioning, deploying or testing live integrations.

## Architecture and boundaries

- `client/` contains React Router pages, a common shell, CSS design tokens, accessible controls and same-origin Fetch calls. Match the local HTML reference including its 1050px and 720px breakpoints. The landing and signup pages reuse existing components because the reference supplies no separate layouts for them.
- `shared/` contains Zod request contracts and public response types. `server/` contains Express routes and services by feature. Mongoose owns persistence. Keep email, file delivery, AI, certificate rendering and check-in policy behind focused modules. Use configuration for new event types and registration fields.
- `tests/` exercises contracts and APIs against disposable MongoDB. `e2e/` exercises the built site with Playwright. External services use fakes or an authorized sandbox. Use a replica set for multi-document transactions.

## Planned data and indexes

| Collection | Key fields and invariants |
| --- | --- |
| Users and sessions | Normalized unique email, name, hidden bcrypt hash and organizer or staff role. Never accept a client-supplied role at signup. Session documents store user ID and TTL-indexed expiry. Logout removes the active session. |
| Events | Owner, unique public slug, type, name, description, venue, UTC start, time zone, capacity, reserved seats, registration settings, status, cover metadata and timestamps. Index owner/status/start and public status/start. |
| Staff assignments | Unique event/user pair. Pending invitations use an expiring, single-use token digest. |
| Registrations | Event, normalized attendee email, name, type, optional organization and configured answers, confirmed or waitlisted status, ticket token and delivery state. Unique event/email and sparse unique ticket code index. Index event/status/sequence for the queue. |
| Check-ins | Event, registration, operator, source and server timestamp. Unique event/registration, plus event/time index. Serialize arrivals against event closure and staff removal. Concurrent scans retry the transaction and return the original arrival for a used ticket. |
| Certificates | Unique registration and unique random verification token, event, issue time, template version, revocation status, Cloudinary reference and delivery state. Index event/status. |
| Templates and assets | Owner, supported text, branding and Cloudinary public ID, resource type, version, format and dimensions as needed. Signed backend uploads only. No file bytes, base64, images, PDFs, GridFS or expiring links in MongoDB. |
| Feedback and recaps | Unique response ID, event, text and timestamp. Index event/time. One recap per event with validated themes, evidence IDs, editable narrative and revision. |
| Delivery jobs | Unique type/subject key, attempt count, state and retry time. Retry the same issued item. Keep files and credentials out of jobs. |

Use a conditional seat reservation and registration insert in one transaction. A failed or duplicate registration rolls back the seat. Recheck event status for staff writes, promotions and issuance. Serialize closure against new admissions. Never authorize with a public slug alone.

## HTTP contracts

All routes below use `/api`. Validate path, query and body on the server. Use JSON, except bounded binary uploads and secure downloads. Return a safe error message with a stable code. Use 400 for invalid input, 401 for missing authentication, 403 for denied roles, 404 for unavailable resources, 409 for conflicts and 429 for throttling.

| Scope | Planned requests and results |
| --- | --- |
| Public identity | POST /auth/register (name, email, password), POST /auth/login (email, password, rememberMe) return a safe user and HTTP-only JWT cookie. GET /auth/me restores the active user. POST /auth/logout invalidates the session. |
| Organizer | GET/POST /events, GET/PATCH /events/:id, POST /events/:id/publish or /close return owner-scoped event data. POST /events/:id/cover validates and stores a Cloudinary reference. |
| Owner and staff | Owner GET/POST /events/:id/staff and DELETE /events/:id/staff/:assignmentId. POST /invitations/inspect and /invitations/accept use private tokens. GET /assignments and /assignments/:eventId return only assigned published desks. GET /check-in/:id returns a private desk tally and recent arrivals. POST /check-in/:id checks access, validates the code and records the first arrival only. |
| Public participation | GET /public/events and /public/events/:slug return safe event details. POST /public/events/:slug/registrations accepts attendee fields and returns confirmation with ticket or waitlist status. Rate-limit delivery retries. |
| Organizer reporting | GET /dashboard, /events/:id/report and /events/:id/registrations return scoped metrics and paginated rows. POST /events/:id/waitlist/:registrationId/promote returns updated status. |
| Credentials | Owner preview, branding, issuance, retry and download under /events/:id/certificates. Participants receive PDF attachments. Public GET /verify/:code returns valid, invalid or revoked. Owner POST /events/:id/certificates/:registrationId/revoke permanently revokes issuance. |
| Feedback | POST /public/events/:slug/feedback records one response. Owner POST /events/:id/themes and GET/PATCH /events/:id/recap return verified evidence and server figures. |

## MongoDB pipelines

1. Start with an indexed event match on owner and optional event ID. Use scoped lookups with grouped registration, check-in, certificate and feedback subpipelines. Avoid multiplying rows across collections. Group confirmed student and external totals with conditional sums, count check-ins once, and project attendance as checked in divided by confirmed times 100 with a zero guard. Reuse this output for reports, dashboard and recap.
2. Group registrations and check-ins by time bucket in the event time zone for chart series. Sort and limit recent records for activity. Exclude waitlisted participants from attendance denominators.
3. Match closed, owned events for eligibility. Join confirmed registrations to their matching check-ins and existing certificates. Skip absent or already issued recipients. Recheck uniqueness when writing.
4. Scope feedback to the event, count with aggregation and send only sanitized text and IDs. Compare the returned evidence set to a fresh event-scoped query before saving or displaying any results.

## Decisions to confirm as work reaches them

- Organizers share invitation links privately. Events default to the organizer's browser time zone. Waitlist promotion is manual in first-in, first-out order. Pending offline scans stay in the browser until resolved or explicitly discarded. Masked results remain until cleared.
- Choose an SMTP sandbox, AI provider and Cloudinary account before live integration checks. Local tests require no production credentials.
- The user creates the remote and provides its URL. Keep local setup independent of GitHub availability. Obtain separate explicit approval for each commit and push.

## Manual testing follow-up

- [x] 1. Update public event results as the name, venue or event type changes. Preserve keyboard focus and reset pagination.
- [x] 2. Give waitlist, cover, offline check-in, discard and password help controls visible raised buttons. Verified with 38 unit/API tests and 12 desktop/mobile checks.
- [x] 3. Show the last check time and position update on the waitlist. Verified retry after a network error and ticket display after promotion on desktop and mobile.
- [x] 4. Add a desktop sidebar toggle and remember the preference across reloads. Verified keyboard and mobile navigation, responsive resizing and prototype layouts. All 38 unit/API tests and 26 targeted browser checks passed.
- [x] 5. Show confirmed attendees still awaiting check-in across reports and the desk. Filter by check-in record, reset search and pagination on group changes, and show matching totals. Verified with 38 unit/API tests and 12 desktop/mobile checks.

## Review and release evidence

At each feature, run lint, type checks, unit and integration tests, production build and relevant Playwright flows. Review permission failures, leaked secrets, private data and ignored files. Update this checklist and README, report results and unresolved issues, and remind the user to commit and push with a suggested message.

The local acceptance scenario decoded both student and external ticket attachments from captured mail. Duplicate and wrong-event scans left one dashboard arrival. After closure only the attendee received a PDF, and its QR resolved to a valid verification record. A repeated feedback theme traced to both source responses. The server rejected a fabricated ID and returned recap figures matching the dashboard. Mail, cloud storage and AI used test substitutes.
