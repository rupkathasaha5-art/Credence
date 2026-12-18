# Credence

## Organizer reports

Use **Collapse sidebar** beside the breadcrumb to give the page the full window width. Use **Expand sidebar** in the same spot to bring navigation back. The browser remembers your choice. At widths of 720 pixels or less, **Open menu** shows the mobile drawer.

Open **Overview** at `/dashboard` to see registration totals, attendance, certificates issued, active events, recent activity and the next upcoming events. **View reports** opens the complete event list. Select an event to see its status, registration breakdown, attendance and staff count. **Attendees** supports name or email search and check-in filters. It displays masked ticket suffixes, local check-in times and certificate status. Only confirmed attendees with a recorded arrival at a closed event are eligible. Continue managing the queue under **Overview**.

The **Checked in** card shows the attendance percentage and how many confirmed attendees have yet to check in. The check-in desk also shows this count. Waitlisted participants and unfilled seats are excluded. In **Attendees**, switching attendance groups clears the previous search and returns to page one. Enter a name or email after choosing the group to narrow the results. The result count covers all matching pages.

The following endpoints require an organizer session. The server scopes every report to the current owner.

| Request | Result |
| --- | --- |
| GET /api/dashboard | All owned events, totals, weekly activity and up to ten recent registrations and arrivals. |
| GET /api/events/:id/report | One owned event with the same metrics and event-day activity grouped by local hour. |
| GET /api/events/:id/registrations | Confirmed attendees in registration order. Optional `q` is a literal name or email search, `attendance` accepts `in` or `out`, and `page` starts at 1 with 20 rows per page. |

The shared MongoDB pipeline in `server/reports/metrics.ts` matches owned events before joining grouped records. Registration totals count confirmed seats, including promotions at the time of confirmation. Waitlisted people are excluded. Attendance is the number of arrivals divided by confirmed registrations, rounded to one decimal percent with a zero guard. The dashboard uses combined counts across events. Weekly charts start on Monday in each event’s time zone. Event charts show hours with activity on the scheduled date, while the summary cards cover the event’s entire history.

## Feedback and recaps

After closing an event, share its public page. Anyone with the link can submit feedback through `POST /api/public/events/:slug/feedback` without signing in. Each response gets a random ID. The server strips recognizable contact details, identifiers and registered name tokens before storage. Free text can still identify someone through context, so leave personal details out.

In **Feedback & recap**, choose **Analyze feedback**. Only the owner can request analysis. The server sends redacted text and IDs to Gemini via the Vercel AI SDK. It validates up to five qualitative themes with Zod and checks every citation against the input and a fresh MongoDB query for this event. Invalid results leave the previous draft intact. Expand a theme to read its sources and review whether they support the interpretation.

The verified theme sentences form an editable draft. **Save recap** persists the narrative separately from figures calculated by the dashboard pipeline. Reload the tab for new responses. Regenerating with new responses replaces the draft after confirmation. The owner endpoints under `/api/events/:id` are `POST /themes`, `GET /recap` and `PATCH /recap`. Both writes require the current revision. Manual editing works without AI credentials.

Credence is a college event registration, check-in and certificate verification platform in development. See [PLAN.md](PLAN.md) for milestone status, planned data models, API boundaries and release scenarios. [SPEC.md](SPEC.md) contains the product requirements.

## Certificates

In **Event management**, select an event and open **Certificate template**. The default PDF is available immediately. Change the title, issuer, recognition text, accent and optional logo, then choose **Save & preview**. Each event keeps its own template. The preview uses a sample name and a non-issued code. **Restore defaults** takes effect when saved. The PDF always includes the attendee name, event name, type, date, local time, venue, issue date and verification QR. The renderer supports standard Western text and embeds Noto fonts for Bengali and Devanagari. Unsupported characters produce a visible failure.

After closing the event, open **Manage certificates**. Review the eligible attendees and confirm issuance. The server joins confirmed registrations to check-ins for this event only. It processes up to ten recipients per request, two at a time. Keep the tab open for the full batch. If interrupted, reopen the panel and retry. An abandoned processing claim becomes retryable after three minutes.

- Set `APP_ORIGIN` to the public site before issuing. The QR encodes `APP_ORIGIN/verify/<code>`. A PDF issued with a localhost address will only open on a device running that site. Its code can still be entered manually on a site using the same database.
- Configure Cloudinary as described below. Logos must be PNG or JPEG, up to 2 MB and 16 megapixels. The server decodes, resizes and re-encodes them as PNG. Logos and PDFs use authenticated raw Cloudinary storage. MongoDB keeps template text, revisions, asset IDs and issuance metadata. The local preview can render sample PDFs without cloud credentials.
- With SMTP configured, each attendee receives their own PDF attachment. Without SMTP, owners can issue PDFs and send them later. Retry reuses the stored PDF. A unique registration index prevents duplicate issuance, and successful deliveries are skipped. If SMTP accepts a message immediately before an interruption, a retry can deliver another copy.
- The owner can download issued PDFs from the panel. Changing the template affects future issuance only. Existing files and codes remain unchanged.

Owner-only routes are under `/api/events/:id/certificates`. GET the base route for the template and eligible recipients. GET `/preview` for the sample PDF. POST `/template` for text and color changes, or POST `/logo` with the current revision in `If-Match`. POST `/issue` with the template revision and optional pagination cursor `after` or an individual `registrationId`. GET `/:registrationId/download` for an issued PDF. The server checks ownership, event closure and attendance again before download.

## Public certificate verification

Scan the QR on an issued PDF or choose **Verify certificate** and enter the printed code at `/verify`. Codes start with `CR-CERT-` followed by 32 hexadecimal characters. Letter case and surrounding spaces are ignored. No account is required.

GET `/api/verify/:code` matches the issued record to a closed event, a confirmed registration and a check-in for that same registration and event. A valid response includes the recipient name, certificate title, event name, date, time zone, venue and issue date. Certificates issued before titles were saved use the generic heading **Certificate**. Invalid and revoked responses include only their status. The endpoint limits each IP to 60 requests per minute and sets `Cache-Control: no-store`. Treat the QR and code as shareable access to the listed details.

Event owners can open **Manage certificates** and choose **Revoke** next to an issued certificate. After confirmation, POST `/api/events/:id/certificates/:registrationId/revoke` permanently marks it revoked. Revoked certificates remain in historical issuance totals. The app blocks further downloads and email retries. Existing attachments remain with recipients, so use a fresh verification lookup to check current validity.

## Finding events

Search results update after a short typing pause. Deleting the search text keeps the selected event type. Changing the event type applies immediately. **Clear** resets both filters. Each change returns to the first page.

The home page at `/` introduces Credence and shows up to three upcoming published events. Choose **Explore events** to browse the directory at `/events` without signing in. Search by event name or venue, filter by event type, and share the resulting URL. The list is ordered by start time. **Create event** opens the builder for an organizer and takes guests through account creation first.

The public API at `GET /api/public/events` accepts optional `q` (literal search, up to 80 characters), `type`, and `page` (starting at 1). It returns `events` and `hasNext` with 12 events per page. The home page uses `upcoming=yes` to request three future events. The server sends only public event fields.

Drafts are private. Closed events disappear from discovery, but their shared URLs at `/events/:slug` continue to show the closure notice. Published pages show the configured capacity, eligible audience and registration availability.

## Registration and waitlists

The event builder shows **Waitlist** beside Capacity once a seat limit is entered. Waitlist and offline check-in switches display **off** in lavender and **on** in coral. Use **Add cover** or **Replace cover** beside Live preview to choose an image.

Students and external guests can register from an event’s public link. The form requires a name, email and eligible participant type. College or organization is optional. Each normalized email is unique within an event. A confirmed seat opens **My ticket** at `/ticket`. The ticket shows the attendee, event, venue, local date and start time, a manual code and a QR. Use **Save ticket** to print or save a local PDF. The latest ticket stays in page memory until reload, sign-in or sign-out. Save it before refreshing, especially if email is unavailable.

Confirmation assigns a random 96-bit code in the seat transaction. A sparse unique index prevents code reuse. Waiting entries receive their code only when promoted. The QR encodes the code alone. Credence renders the PNG in memory for the screen and email attachment. MongoDB stores ticket and delivery metadata only.

After confirmation, Nodemailer sends the ticket to the registered address. **Sent** means the SMTP server accepted the message. Delivery errors leave the seat intact. Choose **Retry email** on the ticket to resend the same code. An atomic delivery claim blocks concurrent sends, expires after two minutes if interrupted and prevents resending a successfully submitted message. Retries are limited to six per IP per minute. Without SMTP settings, the page offers a local copy and reports email as unavailable.

To enable a waitlist, enter a capacity in the event builder and turn **Waitlist** on. When seats run out, applicants explicitly choose **Join waitlist**. If a seat fills while someone is completing the form, the page asks them to opt in. Keep the original tab open because reloading clears the private status key. **Check status** shows the check time and whether the position changed. After promotion it opens the confirmed ticket. If the connection fails, retry in the same tab.

Organizers can increase capacity, then use **Confirm seat** in the event’s waitlist to promote the first person. Existing entries retain priority even when new waitlist entries are disabled. A closed event accepts neither registrations nor promotions.

| Request | Behavior |
| --- | --- |
| POST /api/public/events/:slug/registrations | Accepts name, email, type, optional organization and joinWaitlist. Returns confirmed or waitlisted with a position and private status key. |
| POST /api/public/events/:slug/registrations/status | Requires the event-specific private key. Returns the waiting position, closure or the confirmed ticket. |
| POST /api/public/events/:slug/registrations/retry | Requires the same private key. Retries delivery to the original address only. |
| GET /api/events/:id/waitlist | Lists the owner’s queue with server-calculated positions and promotion availability. |
| POST /api/events/:id/waitlist/:registrationId/promote | Confirms only the first waiting person when a seat is available. |

Registration requires MongoDB Atlas or a replica set. Local preview and integration tests start a temporary single-node replica set. Each transaction writes the event sequence first, serializing seat decisions against concurrent admissions, edits and closure. The registration and reservation counters commit together. A unique event/email index prevents duplicates. The event/status/sequence index supports queue ordering. MongoDB aggregation calculates positions using a count at entry and ordered document numbers for subsequent reads. Only a digest of the private status key is stored.

## Accounts

Open `/register` to create an organizer account or `/login` to sign in. Organizers and staff share the login form. Staff join through an invitation. Email password reset is unavailable.

| Request | Behavior |
| --- | --- |
| POST /api/auth/register | Send name, email and password. Creates an organizer and signs them in. Duplicate normalized emails return 409. |
| POST /api/auth/login | Send email, password and optional boolean rememberMe. Invalid credentials return 401. |
| GET /api/auth/me | Restores the current user or returns 401. |
| POST /api/auth/logout | Deletes the current session, expires the cookie and returns 204. |

Write requests must include the configured browser Origin. Signup passwords require at least 12 characters and are limited to 72 UTF-8 bytes for bcrypt. The users collection indexes email uniquely and excludes hashes from normal reads. A signed JWT identifies a revocable MongoDB session. Requests check expiry and reload the current role. MongoDB removes expired sessions with a TTL index. Normal sessions expire after eight hours or when the browser discards its session cookie. Remember me extends the lifetime to 30 days. Production cookies require HTTPS.

## Creating and managing events

Choose **Create event** on the organizer dashboard. The preview changes as you type. Enter the name, event type, local date and time, venue, description and eligible participant types. Leave capacity blank for unlimited seats. Both saving and publishing require valid details. Times are stored in UTC with the organizer’s browser time zone. The public page uses the event time zone.

**Save draft** keeps the event private. Use **Event management** to find all events, edit an event, publish it, or copy its public link. Publishing keeps the same link through later edits. Closing requires confirmation, prevents further edits and registration, and keeps a closed notice at the shared URL.

| Request | Behavior |
| --- | --- |
| GET or POST /api/events | List the organizer's events or create a draft with a unique slug. |
| GET or PATCH /api/events/:id | Read or update an owned event. Send the editable fields and current revision. |
| POST /api/events/:id/publish or /close | Send the current revision to advance from draft to published or from published to closed. |
| POST /api/events/:id/cover | Send the raw image with its content type and a quoted revision in the If-Match header. |
| GET /api/public/events/:slug | Show published or closed event details without owner IDs, internal revisions or private data. |

MongoDB indexes the unique public slug, owner/status/start time and status/start time. Mongoose checks the revision on writes. A stale update returns 409 so another editor’s change is preserved.

### Cover images

Set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET` in the backend environment for `npm run dev` or production. Keep the secret out of the client. **Add cover** accepts JPEG, PNG or WebP up to 5 MiB. The preview uses a temporary browser object URL. The backend checks ownership, size, MIME type and file signature before streaming a signed upload to Cloudinary. MongoDB stores only the public ID, version, format, width and height. Covers are public assets, so avoid confidential artwork.

The temporary local server deliberately runs without Cloudinary credentials. You can publish without a cover. If an upload fails, the draft remains editable and the previous cover is preserved. Retry or choose **Remove selection**.

## Assigning staff

In **Event management**, select a draft or published event. Under **Check-in staff**, enter the staff member’s email, choose **Create invitation**, and copy the private link. Share it directly with the intended person through a trusted channel. Credence does not send an email or independently verify mailbox ownership. Anyone with the link could claim a new account. The link is displayed once, expires in 24 hours and can be used once. Remove and recreate an invitation if it is lost or expired.

New staff set a name and password. Existing staff confirm their password. Acceptance signs the browser into the staff account. Staff see only their assigned published events at `/check-in`. Draft assignments appear after publication. Closing the event or removing the assignment blocks subsequent desk requests immediately. The assignment list refreshes on focus and every 30 seconds.

- Owners use GET and POST `/api/events/:id/staff` and DELETE `/api/events/:id/staff/:assignmentId`.
- The browser sends the private link fragment to POST `/api/invitations/inspect` and POST `/api/invitations/accept` in the request body. MongoDB stores a SHA-256 digest of the random token and an expiry. An atomic update consumes the digest. Unique indexes prevent duplicate event/email and event/user assignments.
- Staff use GET `/api/assignments` and GET `/api/assignments/:eventId`. The server checks the current role, assignment and publication status on each request.

## On-site check-in

Assigned staff choose **Open desk** at `/check-in`. Organizers select **Open check-in desk** on a published event’s management page. Open the desk while connected so the server can verify access. Choose **Start camera scan** and grant camera access over HTTPS or localhost. Camera frames stay on the device. The scanner stops after one QR, when hidden or when leaving the desk. If permission is denied, enter the ticket code manually. Spaces, letter case and hyphens are flexible.

- GET `/api/check-in/:id` returns the authorized event desk, live event tally and up to ten recent arrivals with masked codes. It refreshes after validation, on focus and every 15 seconds.
- POST `/api/check-in/:id` accepts `code` and `source` (`camera` or `manual`). The server returns 201 for an accepted arrival or 200 with `used`, `invalid` or `wrong-event` for a rejected ticket. Invalid and wrong-event results disclose no attendee details. The limit is 120 submissions per operator per minute.
- Only the event owner and assigned staff can access a published desk. The transaction checks current access, confirmation and ticket ownership. It coordinates writes with event closure and staff removal. A unique event and registration index protects the original arrival, operator, method and server timestamp. When the client supplies an `operatorId`, the server checks that it matches the signed-in account.

### Offline check-in

1. On a trusted device, turn on **Offline check-in** for this account and event. It starts off. Keep the authorized desk open during the outage. Reloading the app requires connectivity.
2. Scan or enter codes as usual. During connection failures the browser queues correctly formatted tickets in IndexedDB and flags repeated pending codes. A queued scan is unverified. The tally shows the last confirmed attendance.
3. Reconnect before closing the event. Return to the same account, event and browser if necessary. Under **Reconcile scans**, review the masked endings and local scan times, then choose **Sync pending**. Each scan goes through the normal authorization and admission transaction. If sync stops, retry the remaining scans after restoring connectivity or access.
4. **Accepted** records count at the server’s check-in time. **Rejected** means an invalid or wrong-event ticket. **Needs review** flags an existing arrival, including one whose earlier confirmation may have been lost. Compare the timestamps and leave the original arrival intact. A closed or revoked desk blocks replay.

Pending records contain the full code, method and device timestamp until resolved or explicitly discarded. A successful response removes the full code and keeps the masked outcome until **Clear results**. Switching off offline mode or signing out leaves the queue on this device. Browser storage can be cleared or evicted, so sync promptly. **Discard pending** permanently removes local unsynced scans after confirmation. Neither action changes attendance on the server.

## Quick start

Use Node.js 22.21 or a compatible newer LTS release with npm. Run the commands from the repository root.

```sh
npm ci
npm run build
npm run dev:local
```

Open [the local app](http://127.0.0.1:4180). This serves the last build on loopback and starts a **temporary MongoDB**. Its data and session key are discarded on shutdown. Rebuild after editing the client. The first run may download a MongoDB binary. No Atlas account, API keys or .env file are needed for this mode.

## Development with persistent data

1. Copy `.env.example` to `.env`. Use a dedicated development database and a fresh random secret.
2. Set `MONGODB_URI` to your MongoDB Atlas connection string, including a database name. Set `JWT_SECRET` to at least 32 random bytes. One way to generate it locally is `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
3. Run `npm run dev` and open [the Vite app](http://localhost:5173). Vite proxies `/api` to Express on port 4000. Keep `APP_ORIGIN` equal to the browser origin without a trailing slash. Set `PORT` to change the API port.

Keep secrets on the server. Never use a `VITE_` prefix for credentials. Production uses `NODE_ENV=production`, an HTTPS `APP_ORIGIN`, `npm run build` and `npm start` behind TLS. The Express server serves the built client and routes browser navigation back to its entry point. `GET /api/health` returns 200 with a ready database and 503 when disconnected.

## Checks

| Command | Purpose |
| --- | --- |
| `npm run lint` | ESLint and React hook checks |
| `npm run typecheck` | Strict TypeScript checks |
| `npm test` | Vitest and Supertest |
| `npm run build` | Type checks, Vite client build and server compilation |
| `npm run check` | Lint, tests and production build |
| `npm run test:e2e` | Playwright desktop and mobile tests against the last build on port 4181 |

Build before running browser tests. Windows uses installed Chrome by default. Set `PLAYWRIGHT_CHANNEL=msedge` for Edge. Other systems use `npx playwright install chromium`. Tests launch temporary databases and do not consume Atlas settings. GitHub Actions runs these checks from the lockfile on pushes and pull requests.

Playwright compares selected components on all eight reference screens at desktop and mobile sizes. These cover sign-in, dashboard, event builder, public event, ticket, event management, check-in and certificate verification. The local HTML reference stays in Downloads. Use `CREDENCE_REFERENCE` to specify a different local path. CI skips those comparisons when the file is absent.

For the public event banner, a short first paragraph of up to 180 characters followed by a blank line and more text becomes the introduction. The remaining text appears under **About the event**. Single-paragraph descriptions stay together. A trailing four-digit year uses the prototype’s coral accent.

## Local release review

Run `npm run check` followed by `npm run test:e2e`. The acceptance scenario in `tests/events.test.ts` decodes the student and external attendee ticket attachments, checks one arrival against duplicate and wrong-event scans, and verifies the QR in the single issued certificate PDF. It also checks that unsupported evidence fails and recap figures match the dashboard. The tests use temporary MongoDB instances, captured mail and simulated storage and AI. They do not exercise live providers.

Browser checks cover keyboard registration, focus visibility, increased contrast on sign-in, loading and error recovery, empty states, and successful submissions. The contrast checks sample specific controls and text. They do not establish full accessibility compliance.

Deployment and live smoke tests are deferred. Before going live, set the exact public HTTPS origin for cookies, write requests, invitations and verification links. Use separate server credentials for production. Check the hosting proxy configuration before relying on IP limits. Express currently uses the direct peer address, and rate counters are local to each process. Verify the public health endpoint, session cookies, real email delivery and private file access on an authorized environment.

## Modules and integrations

- `client/src` contains the React application. `server` contains the Express API, configuration and MongoDB startup. The client uses same-origin API requests.
- Local tests use isolated storage and mail substitutes.
- Certificate assets use private Cloudinary storage. Only the backend resolves signed asset URLs.
- Use sandbox SMTP credentials from Ethereal or an equivalent service in `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `MAIL_FROM`. Use a plain email address for `MAIL_FROM`. Nodemailer uses implicit TLS on port 465 and requires STARTTLS on other ports (default 587). Restart the server after changing settings. The disposable local preview skips live email.
- For analysis, set `AI_MODEL` to a Gemini model ID that supports structured output and `AI_API_KEY` to its Google API key. Restart the API after editing the local environment. Provider usage limits and charges may apply.
