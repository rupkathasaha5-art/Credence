# Project Overview

## Project Name

Credence

## Project Type

Event Registration, Check-In, and Certificate Verification Platform

## Description

Build a platform for college events, workshops, and fests that manages participant registration, on-site check-in, attendance reporting, feedback summaries, and certificate distribution.

Organizers create and publish event pages. Students and external participants register through a public link and receive a unique QR ticket on screen and by email. Authorized staff scan tickets at the venue or enter ticket codes manually. After an event closes, checked-in attendees can receive downloadable PDF certificates. Each certificate includes a QR code that opens a public verification page showing the certificate’s status, the attendee’s name, and event details.

The platform must handle simultaneous ticket scans safely, prevent duplicate check-ins, and ensure that attendees who did not check in do not receive certificates. AI-generated feedback themes must include valid supporting response IDs, and event metrics must be calculated by the server using MongoDB aggregation pipelines.

The initial use case is college events. Keep the architecture modular so it can support additional event types and attendance workflows in the future without a major rewrite. Future use cases do not need to be fully implemented in the initial release.

# Tech Stack

## Frontend

- React
- Vite
- React Router
- Tailwind CSS
- Recharts for dashboard charts and metrics
- `qrcode` for generating QR codes
- `qr-scanner` for camera-based QR scanning
- Fetch API or Axios for API communication

## Backend

- Node.js
- Express
- Mongoose
- Zod for validating API inputs and AI-generated output
- `bcryptjs` for password hashing
- JWT-based authentication stored in secure, HTTP-only cookies

## Database

- MongoDB Atlas
- MongoDB aggregation pipelines for registration, attendance, and event metrics
- Mongoose for schemas, models, indexes, and database access

## QR Tickets and Check-In

- `qrcode` for generating ticket and certificate QR codes
- `qr-scanner` for scanning QR codes using a camera
- Manual ticket-code entry as a fallback
- Cryptographically random ticket and certificate verification tokens
- MongoDB unique indexes and atomic updates to prevent duplicate check-ins

## PDF Certificates

- `pdf-lib` for generating downloadable PDF certificates
- QR codes embedded in certificates link to the public verification page
- Cloudinary for storing certificate PDFs and reusable certificate assets

## Email

- Nodemailer for sending registration tickets and certificate emails
- Ethereal Email or another email sandbox for development and testing
- Keep the email provider configurable so a production email service can be connected later

## AI Feedback

- Vercel AI SDK with a supported LLM provider for generating structured feedback themes and recaps
- Zod schemas for validating the AI response format
- Server-side validation of every AI-provided feedback response ID
- Remove participant-identifying information before sending feedback to the AI service

## File and Image Storage

- Cloudinary for event cover images, certificate templates, certificate PDFs, and other relevant uploaded assets
- Upload files through the backend using signed Cloudinary uploads
- Store Cloudinary public IDs and required metadata in MongoDB
- Do not expose Cloudinary secrets in frontend code or commit them to the repository

## Testing

- Vitest or Jest for unit and integration tests
- Supertest for Express API tests
- Playwright for important browser-based user flows

# Features

## 1. Authentication and User Management

- Allow organizers to create accounts, sign in, and sign out.
- Allow authorized staff to sign in and access the check-in tools assigned to them.
- Hash passwords securely.
- Protect organizer and staff routes.
- Enforce role-based access for organizers and staff.
- Prevent users from accessing or modifying another organizer’s events.
- Allow event organizers to assign authorized staff to an event.
- Keep authentication tokens in secure, HTTP-only cookies.
- Validate user inputs on both the frontend and backend.
- Provide clear loading, error, and success states for authentication actions.

## 2. Landing Page

- Create an attractive landing page introducing Credence.
- Explain how event registration, QR check-in, and certificate verification work.
- Show the platform’s main features.
- Provide clear buttons to explore events, sign in, or create an event.
- Include responsive navigation.
- Keep the landing page consistent with the provided Credence UI prototype.

## 3. Organizer Dashboard

- Provide organizers with a dashboard showing their events.
- Allow organizers to create, publish, and close events.
- Display event status, dates, registration counts, attendance counts, and certificate status.
- Show server-calculated registration and attendance metrics.
- Display recent activity, such as new registrations and check-ins.
- Provide clear empty states when an organizer has not created any events.
- Provide access to event management, registrations, attendance reports, and feedback recaps.
- Use MongoDB aggregation pipelines for dashboard calculations.

## 4. Event Creation and Management

- Allow organizers to create, edit, publish, and close events.
- Include event name, description, event type, date, start time, venue, registration capacity, and relevant event information.
- Allow organizers to upload an event cover image to Cloudinary.
- Allow organizers to preview an event before publishing it.
- Show event status, such as draft, published, closed, or completed.
- Allow organizers to manage registrations and authorized event staff.
- Prevent registration after an event is closed or when capacity has been reached, if capacity limits are enabled.
- Record event creation and modification timestamps.

## 5. Public Event Page and Registration

- Give every published event a shareable public registration link.
- Show the event details, date, time, venue, description, and registration status.
- Allow both students and external participants to register.
- Collect the attendee information required by the event organizer.
- Validate registration data on the server.
- Prevent duplicate or invalid registrations according to the event’s rules.
- Respect event capacity and waitlist rules when those features are enabled.
- Show clear registration success, validation, and capacity messages.

## 6. QR Ticket Generation and Delivery

- Generate one unique QR ticket per successful registration.
- Ensure that each ticket belongs to a specific attendee and event.
- Show the QR ticket and ticket code on the registration confirmation screen.
- Email the ticket to the participant using the configured email service.
- Include the event name, date, time, venue, attendee name, and ticket code in the ticket view and email.
- Store a secure ticket token or ticket identifier in MongoDB.
- Do not expose sensitive attendee information in the QR code itself.
- Handle email delivery failures and provide an appropriate retry or status message.
- Do not generate duplicate tickets for the same registration.

## 7. Staff Check-In

- Provide an authorized staff check-in page for each assigned event.
- Support camera-based QR ticket scanning.
- Provide manual ticket-code entry if scanning is unavailable.
- Validate that the ticket exists and belongs to the current event.
- Reject invalid tickets and tickets belonging to a different event.
- Record a successful check-in only once.
- Handle two staff members scanning the same ticket at the same time without recording duplicate check-ins.
- Show a clear result for valid, already-used, invalid, or wrong-event tickets.
- Display the attendee and event information needed by staff to confirm a valid check-in.
- Keep check-in information private to authorized event staff and organizers.

## 8. Attendance and Event Reports

- Display total registrations, check-ins, attendance rate, and other useful event metrics.
- Allow organizers to view and manage registered participants.
- Show each participant’s registration type and check-in status.
- Show certificate eligibility based on check-in status and event status.
- Calculate all displayed counts and percentages on the server using MongoDB aggregation pipelines.
- Ensure that dashboard metrics and event recaps use the same server-calculated figures.
- Provide clear empty and loading states when data is unavailable.

## 9. Certificate Generation and Delivery

- Generate a downloadable PDF certificate for each checked-in attendee after the event closes.
- Do not issue certificates to attendees who did not check in.
- Include the attendee’s name, event name, event details, issue date, and a unique certificate verification QR code.
- Use `pdf-lib` to generate the PDF.
- Store generated PDF files and reusable certificate assets in Cloudinary.
- Store certificate metadata and the Cloudinary public ID in MongoDB.
- Email the certificate or a secure download link to the eligible attendee.
- Support batch certificate email delivery.
- Handle certificate generation and email failures clearly.
- Prevent unauthorized users from generating or accessing another event’s certificates.

## 10. Public Certificate Verification

- Provide a public verification page opened by scanning the certificate QR code.
- Allow verification by entering a certificate code when QR scanning is unavailable.
- Display whether the certificate is valid, invalid, or revoked.
- For a valid certificate, show the attendee’s name and event details.
- Confirm that the certificate belongs to an attendee who checked in at the event.
- Do not expose unnecessary private attendee information.
- Provide a clear result when the certificate code is unknown or invalid.

## 11. Feedback Collection and AI-Generated Themes

- Allow organizers to collect feedback for an event.
- Store feedback responses with unique response IDs and an event association.
- Anonymize feedback before sending it to the AI service.
- Use an AI model to group feedback into a small number of themes.
- Require the AI response to include supporting feedback response IDs for each theme.
- Validate every returned response ID against the actual feedback records for that event.
- Reject fabricated, missing, or unrelated response IDs.
- Show the supporting response evidence beside each validated theme.
- Allow organizers to edit an event recap assembled from validated themes and server-calculated figures.
- Keep server-calculated metrics authoritative; AI-generated text must not invent or replace metric values.
- Show a clear warning or error if feedback analysis fails or contains unsupported references.

## 12. Offline Check-In and Reconciliation

- Allow staff to record check-ins when the network is unavailable, if offline check-in is enabled.
- Store offline check-in records locally until connectivity returns.
- Provide a reconciliation screen showing records to be synchronized.
- Detect and resolve conflicts, including duplicate scans and tickets already checked in by another staff member.
- Clearly show which records were accepted, rejected, or need review.
- Avoid silently overwriting server check-in records.

## 13. Event Capacity and Waitlist

- Allow organizers to set an event capacity.
- Stop or limit new registrations when capacity is reached.
- Allow participants to join a waitlist when enabled.
- Allow organizers to view and manage the waitlist.
- Clearly show registration and waitlist status to participants.
- Prevent the server from accepting more confirmed registrations than the configured capacity.

## 14. Certificate Templates

- Provide a default certificate template.
- Allow organizers to customize supported certificate text, branding, and visual assets.
- Store reusable certificate assets and uploaded images in Cloudinary.
- Allow organizers to preview the certificate before issuing it.
- Preserve the attendee name, event details, issue date, and verification QR code in every generated certificate.
- Keep certificate templates modular so more templates can be added later.

## 15. Responsive UI and Accessibility

- Make public event pages, registration, ticket display, check-in, dashboards, and certificate verification usable on desktop and mobile.
- Provide accessible labels, visible focus states, keyboard navigation, and readable contrast.
- Show clear loading, empty, success, and error states.
- Make staff check-in controls easy to use on a phone or tablet at an event venue.

# MongoDB Aggregation Workflow

Use MongoDB aggregation pipelines as a separate data-processing workflow for calculations that would otherwise be performed in SQL.

- Store registrations, check-ins, feedback responses, events, and certificates as appropriately related MongoDB documents.
- Add indexes for frequently queried fields such as `eventId`, `registrationId`, `ticketToken`, `certificateToken`, `attendeeEmail`, and event status.
- Use `$match` early in each pipeline to scope calculations to the requested event and authorized organizer.
- Use `$group` and conditional `$sum` operations to calculate registration totals, check-in totals, student and external participant totals, and other event counts.
- Use `$project` to calculate attendance percentages and return only the values needed by the dashboard.
- Use `$lookup` only when data from related collections is required.
- Calculate registration and attendance metrics directly from database records; do not ask the AI model to calculate them.
- Use the same aggregation results for the dashboard, event report, and recap figures so totals remain consistent.
- Use a separate aggregation for certificate eligibility that selects only attendees whose event is closed and whose check-in is recorded.
- Use aggregation pipelines to count feedback responses and related summary data where appropriate.
- Send only anonymized feedback text and the required response IDs to the AI feedback workflow.
- After the AI returns themes and supporting IDs, query MongoDB to verify that every ID exists and belongs to the current event.
- Reject unsupported IDs before displaying or saving AI-generated themes.
- Apply a unique compound index to prevent multiple check-in records for the same event and registration.
- Use an atomic MongoDB update or transaction where needed to ensure simultaneous scans cannot create duplicate check-ins.
- Document important aggregation pipelines, their input collections, and the metrics they produce.

# Extensibility Requirements

- Keep authentication, event management, registration, check-in, reporting, feedback, certificate generation, and file storage modular.
- Use reusable React components and a consistent API structure.
- Keep event, registration, check-in, feedback, and certificate data models clearly separated where practical.
- Avoid hardcoding event-type-specific fields throughout the application.
- Support future event types such as seminars, workshops, fests, conferences, and online or hybrid events.
- Keep the registration and check-in workflows configurable so additional attendance workflows can be added later.
- Keep certificate templates reusable and extendable.
- Keep feedback analysis independent of a single event category.
- Document important data models, API contracts, aggregation pipelines, and file-storage decisions.
- Future use cases should be possible without requiring a major rewrite of the core platform.

# UI Design Requirements

- Use the provided Credence HTML prototype as the exact visual reference for the application.
- Reproduce the prototype’s color combinations, typography, spacing, rounded cards, gradients, shadows, elevated surfaces, and 3D visual style.
- Preserve the prototype’s light lavender background, coral accents, peach and lavender surfaces, dark text, and soft layered shadows.
- Match the layout and visual hierarchy of the prototype across the dashboard, event creation, public event, ticket, event management, check-in, sign-in, and certificate verification pages.
- Use reusable design tokens and components so colors, shadows, buttons, cards, forms, badges, and typography remain consistent.
- Do not redesign or replace the prototype’s visual direction during implementation.
- Make the UI responsive while keeping the same design identity.
- Provide intuitive controls and visible feedback for user actions.
- Provide loading, empty, success, and error states.
- Maintain readable contrast, accessible labels, visible focus states, and keyboard navigation.
- Keep the provided prototype file local and exclude it from Git using `.gitignore`.
- Do not add, commit, or push the UI prototype file to GitHub.

# Acceptance Criteria

- Register a student and an external attendee and show that each gets a distinct ticket on screen and by email.
- Scan one ticket twice, try a ticket from another event, and show that the dashboard records only the valid first check-in.
- Close the event and scan the issued certificate’s verification QR. Show that the attendee who missed check-in receives no certificate.
- Use seeded feedback with repeated themes and one unsupported claim. Trace a theme to its responses, reject a fabricated response ID, and verify that the recap totals match the dashboard.

# Development Workflow Requirements

## 1. Project Setup

- Use the tech stack specified in this specification.
- Follow a modular, maintainable folder structure.
- Configure frontend and backend as needed.
- Configure environment variables.
- Create `.gitignore` and `.env.example`.
- Never hardcode credentials, API keys, database URLs, or Cloudinary secrets.
- Configure development, build, lint, and test scripts.
- Use compatible, supported dependency versions.

### Git and GitHub Setup

- Check whether Git is initialized and initialize it if needed.
- Check the current branch and existing Git remotes. Preserve existing configuration and changes.
- If a GitHub repository is already connected, verify the destination before proposing any push.
- If no GitHub repository is connected, ask whether I want to connect an existing repository or create a new one.
- For a new repository, ask me for the repository name and whether it should be public or private.
- Show the repository name, owner, and visibility, then ask for my explicit approval before creating it.
- Help me authenticate with GitHub if needed. Never request or store credentials in project files.
- Ask for approval before configuring or changing the Git remote URL.
- Ask separately before every local commit and every push. Repository creation approval does not authorize either action.
- Keep the provided Credence UI prototype out of Git and GitHub.

## 2. Planning

- Read this specification before implementation.
- Create `PLAN.md` with incremental milestones.
- Identify the architecture, MongoDB schemas, aggregation pipelines, API contracts, and authorization rules.
- Plan the event, registration, check-in, feedback, certificate, and Cloudinary data models.
- Identify unclear requirements before making major decisions.
- Include acceptance criteria for every feature.
- Track completed and pending milestones.
- Plan extensibility for future event types and attendance workflows.

## 3. Implementation

- Implement one feature at a time.
- Follow existing coding conventions.
- Reuse components, API utilities, and validation schemas where appropriate.
- Handle loading, success, and error states.
- Validate frontend and backend inputs.
- Enforce authentication and authorization where needed.
- Avoid unnecessary dependencies.
- Preserve existing user changes.
- Keep the UI consistent with the supplied Credence prototype.
- Keep database calculations on the server and use MongoDB aggregation pipelines for event metrics.
- Keep AI-generated feedback evidence validated by the backend.
- Keep Cloudinary credentials and AI provider credentials on the backend.

## 4. Automated Testing

After implementing every feature:

- Write relevant unit and integration tests.
- Test successful and failed scenarios.
- Test edge cases and authorization.
- Run browser tests for important user flows where applicable.
- Run lint, type checks, and build checks where applicable.
- Fix confirmed defects and rerun affected tests.
- Use isolated test data and databases.
- Never weaken tests just to make them pass.
- Report any checks that could not be completed.

Include tests for:

- Organizer and staff authentication and authorization.
- Student and external participant registration.
- Ticket uniqueness and ticket email delivery behavior.
- Ticket validation for the correct event and rejection for another event.
- Duplicate and simultaneous ticket scans.
- MongoDB aggregation pipeline results for registration and attendance metrics.
- Certificate eligibility for checked-in and non-checked-in attendees.
- PDF certificate generation and verification QR contents.
- Public certificate verification for valid and invalid codes.
- AI theme output validation and rejection of fabricated response IDs.
- Recap totals matching server-calculated dashboard totals.
- Cloudinary upload validation and failure handling.
- Capacity limits and waitlist behavior when implemented.
- Offline check-in reconciliation when implemented.
- Responsive behavior and key user flows.

## 5. Code Review

Before proposing a commit:

- Review the changes for bugs.
- Check security and authorization.
- Check error handling.
- Check unnecessary complexity.
- Check for accidentally exposed secrets or personal data.
- Verify the feature meets its acceptance criteria.
- Confirm the UI prototype file is not included in the commit.

## 6. Git Branch Workflow

- Work on the current branch by default.
- Do not create or switch branches unless I request it.
- Keep each commit focused on one feature or fix.
- Preserve unrelated and pre-existing changes.
- Never force-push.
- Never amend existing commits without permission.
- Never reset, delete, or rewrite existing commits without permission.

## 7. Local Commit Approval

- After completing a feature or meaningful fix, run relevant tests and applicable lint and build checks.
- Review the changes and check for secrets before proposing a commit.
- Propose a descriptive commit message using Conventional Commits where appropriate.
- Show the files and changes to be included, along with test results and any unresolved issues.
- Ask for my explicit permission before every local commit, even when all checks pass.
- If I decline, leave the changes uncommitted and continue only with work I request.
- Stage only the approved feature changes. Preserve unrelated and pre-existing changes.
- If tests fail, cannot be run, or changes cannot be safely separated, report the issue and ask before committing.
- Report the commit message and hash after an approved commit.

Example commit messages:

- `feat: add event creation and publishing`
- `feat: add participant registration and QR tickets`
- `feat: implement staff event check-in`
- `feat: generate and verify event certificates`
- `feat: add feedback themes and event recap`
- `fix: prevent duplicate ticket check-ins`
- `test: cover event registration and attendance metrics`
- `docs: update Credence setup instructions`

## 8. GitHub

- Prepare the repository for GitHub using the setup and approval rules in Section 1.
- Check Git status, the current branch, and the configured remote.
- Check changes intended for staging and pushing for secrets and unwanted files.
- Ask separately for my explicit permission before every push to GitHub.
- Before pushing, show the destination repository, branch, and commits to be pushed.
- If I decline a push, keep the commits locally.
- Use the visibility I explicitly approve when creating a repository.
- Ask before creating a remote repository or changing the remote URL.
- Do not bypass branch protections or force-push.
- Keep local UI reference files excluded from Git.
- Never push the Credence UI prototype to GitHub.

## 9. Continuous Integration

- Configure GitHub Actions.
- Run appropriate checks on pushes and pull requests.
- Install dependencies using the lockfile.
- Run lint, tests, and production builds.
- Use isolated test services where needed.
- Never use production credentials in tests.

## 10. Documentation

- Create and maintain `README.md`.
- Document project setup and prerequisites.
- Document environment variables using placeholders.
- Document development and testing commands.
- Document important features and architecture.
- Document MongoDB schemas, indexes, and aggregation pipelines.
- Document QR ticket generation, check-in validation, certificate generation, feedback validation, and Cloudinary storage.
- Document how to configure the email sandbox and AI provider.
- Keep documentation consistent with implemented code.

## 11. Deployment

- Prepare production build configuration.
- Verify environment variable requirements.
- Check security and deployment settings.
- Ask before deploying or creating paid resources.
- Verify critical user flows after an authorized deployment.

## 12. Communication

- Explain important decisions in simple terms.
- After each feature, summarize:
  - What was implemented.
  - Files changed.
  - Tests run and results.
  - Remaining issues.
  - Proposed commit details, if ready for approval.
  - Git commit details, if approved and committed.
  - Push status, if applicable.