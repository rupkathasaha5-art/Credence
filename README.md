# Credence

Credence is a college event registration, check-in and certificate verification platform in development. See [PLAN.md](PLAN.md) for milestone status, planned data models, API boundaries and release scenarios. [SPEC.md](SPEC.md) contains the product requirements.

## Accounts

Open `/register` to create an organizer account or `/login` to sign in. Organizers and staff share the login form. Public sign-up cannot create staff accounts. Staff provisioning belongs to the event assignment milestone. Email password reset is unavailable.

| Request | Behavior |
| --- | --- |
| POST /api/auth/register | Send name, email and password. Creates an organizer and signs them in. Duplicate normalized emails return 409. |
| POST /api/auth/login | Send email, password and optional boolean rememberMe. Invalid credentials return 401. |
| GET /api/auth/me | Restores the current user or returns 401. |
| POST /api/auth/logout | Deletes the current session, expires the cookie and returns 204. |

Write requests must include the configured browser Origin. Signup passwords require at least 12 characters and are limited to 72 UTF-8 bytes for bcrypt. The users collection indexes email uniquely and excludes hashes from normal reads. A signed JWT identifies a revocable MongoDB session. Requests check expiry and reload the current role. MongoDB removes expired sessions with a TTL index. Normal sessions expire after eight hours or when the browser discards its session cookie. Remember me extends the lifetime to 30 days. Production cookies require HTTPS.

## Creating and managing events

Choose **Create event** on the organizer dashboard. The preview changes as you type. Enter the name, event type, local date and time, venue, description and eligible participant types. Leave capacity blank for unlimited seats. Both saving and publishing require valid details. Times are stored in UTC with the organizer’s browser time zone. The public page uses the event time zone.

**Save draft** keeps the event private. Use **Event management** to find all events, edit an event, publish it, or copy its public link. Publishing keeps the same link through later edits. Closing requires confirmation, prevents further edits and registration, and keeps a closed notice at the shared URL. Participant registration and seat allocation are scheduled for M5.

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

Playwright compares sign-in and event builder layouts and computed styles against the local HTML reference when present in Downloads. Use `CREDENCE_REFERENCE` to specify a different local path. CI can run without that file.

## Modules and integrations

- `client/src` contains the React application. `server` contains the Express API, configuration and MongoDB startup. The client uses same-origin API requests.
- The following integration settings are reserved for later milestones. No external providers are called during local checks.
- Reusable template assets and certificate PDFs will use Cloudinary with separate access controls. MongoDB will store references and metadata only.
- Use sandbox SMTP credentials from Ethereal or an equivalent service in `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `MAIL_FROM`. Ticket and certificate delivery will use Nodemailer.
- Configure `AI_MODEL` and `AI_API_KEY` when the feedback provider is selected. Only anonymized responses and response IDs go to the model. Metrics come from MongoDB aggregation.
