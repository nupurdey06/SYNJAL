SYNJAL --- System Architecture, Backend Design & Frontend Implementation Roadmap
Project: SYNJAL --- Intelligent Pump Scheduling and Water Audit
Copilot for Odisha's Lift Irrigation Schemes
Document type: Technical architecture and phased implementation
plan
Date: 3 December 2026
Primary delivery: Authority web portal and its backend
Status: Architecture baseline based on the repository status report
supplied by the project team. Verify all database contracts against the
live shared Supabase project before implementation.
1. Executive Summary
SYNJAL is an irrigation operations and monitoring platform for Odisha's
Lift Irrigation Schemes. The existing farmer Android application is
already part of the ecosystem and uses a shared Supabase project. This
workstream develops the government/authority web portal and its
Express.js backend.

The authority portal enables authorized officials to monitor schemes,
farmers, irrigation requests, pumps, water and energy usage,
escalations, reports, and authority accounts. It must consume the same
underlying farmer and scheme data rather than creating a disconnected
parallel system.
1.1 Confirmed technology direction
  Layer                               Technology
  Authority web application           Next.js 16, App Router, TypeScript

  UI styling and components           Tailwind CSS; existing component
system; shadcn/ui where compatible

  Charts                              Recharts

  Forms and validation                React Hook Form + Zod

  Backend API                         Express 5 + TypeScript

  API validation                      Zod

  Authentication                      Supabase Auth

  Database                            Existing Supabase PostgreSQL
project

  Email                               Brevo transactional email

  API documentation                   Swagger / OpenAPI

  Backend tests                       Vitest (already reported in the
repository) and Supertest where
appropriate

  Frontend tests                      Add a suitable unit/component and
browser test setup after inspecting
existing tooling
Deployment                          To be decided based on project
hosting and operational
requirements
1.2 Existing implementation status (from the supplied Claude Code report)
Backend (apps/api) - Express 5 + TypeScript foundation exists. -
Correlation/request ID, centralized error response, Zod validation,
pagination, Helmet, CORS and health endpoints are reported as
implemented. - Supabase token authentication and trusted profile loading
are reported as implemented. - Permission guards and district scoping
are reported as implemented. - Read APIs exist for dashboard, districts,
schemes, farmers, irrigation requests, pumps, pump telemetry, water
audits and audit logs. - Farmer profile detail view creates an audit
event. - 22 Vitest tests exist, using an in-memory Supabase fake. - Not
yet completed: irrigation request decisions, authority
invitations/activation, initial Super Admin bootstrap, escalation
worker, scheduler, reports, Swagger/OpenAPI and RLS review.

Frontend (apps/web) - Next.js 16 application and authentication
pages exist: login, forgot password, reset password and access denied. -
Responsive application shell and permission-filtered navigation exist. -
Page files exist for dashboard, farmers, irrigation requests, schemes,
pumps, water-energy, audit logs, escalations, authorities, reports,
settings, scheduler, crop intelligence, satellite and weather. - Several
pages may still be placeholders because corresponding backend
functionality is incomplete. - Browser-level verification and automated
frontend tests are not yet confirmed.

Database - No migrations have been applied according to the supplied
report. - Draft migration exists at
supabase/migrations_DRAFT_NOT_APPLIED/0001_authority_foundation.sql. -
The draft must be reviewed against the actual shared database, existing
farmer app contract, constraints, triggers, functions and RLS policies
before any deployment.
This document is a target architecture and delivery plan, not proof
that every listed feature already exists. Treat the repository and
live database as the source of truth.

2. System Scope and Actors
2.1 System boundary
The platform has three principal parts:
1. Farmer Android application --- already exists and submits farmer
   information and irrigation requests.
2. Authority web portal --- used by government and operational
   officials to review, monitor and manage permitted activities.
3. Backend API and shared Supabase platform --- authenticates
   users, enforces authorization, applies business rules, reads/writes
   data and records audit events.
The authority portal must not create a second farmer/request system. It
must integrate with the existing data model and status contract.
2.2 Roles
  Role                                Scope and primary responsibility
  super_admin                       Platform-wide access; authority
administration; cross-district
monitoring; escalations; audit and
platform oversight

  district_magistrate               Access restricted to assigned
district; district oversight and
Level 1 escalation handling

  municipality                      Access limited to assigned
municipality and permitted
functions

  contractor                        Access limited to assigned
schemes/contracts and permitted
operational functions

  officer                           Access limited to assigned
district/scheme and assigned duties

  electricity_officer               Access to permitted
electricity/energy monitoring and
audit functions
operator                          Access to assigned pump/scheme
operational tasks
Role names are proposed application-level identifiers. Confirm the exact
role enum/table and jurisdiction relationships in the existing schema
before using them.
2.3 Authorization principles
- Supabase Auth proves the identity of the signed-in user.
- The application database determines the user's SYNJAL role and
  jurisdiction.
- A role sent by the browser is never trusted.
- The backend checks both permission and resource scope for
  every protected operation.
- Hiding a navigation item in the frontend is a usability feature, not
  a security boundary.
- Users must not be able to assign themselves super_admin.
- Audit history must not be editable by ordinary application users.
3. High-Level Architecture
```mermaid
flowchart TB
    F[Farmer Android App]
    W[Authority Web Portal<br/>Next.js + TypeScript]
    A[Express API<br/>TypeScript]
    AUTH[Supabase Auth]
    DB[(Supabase PostgreSQL)]
    EMAIL[Brevo Email Service]
    WORKER[Background Worker<br/>Escalations / Scheduled Jobs]
    SENSOR[Pump / IoT Data Sources]
    EXT[Weather / Satellite / External Data]

    F --> AUTH
    F --> DB
    W --> AUTH
    W -->|Bearer access token + API request| A
    A -->|Validate user token| AUTH
    A -->|Read / write through controlled server client| DB
    A --> EMAIL
    WORKER --> DB
    WORKER --> EMAIL
    SENSOR --> A
    EXT --> A
```
3.1 Request flow from the authority portal
1. Official opens the Next.js application.
2. Supabase Auth establishes or restores the user's session.
3. Frontend obtains the current access token.
4. Frontend sends an HTTPS request to the Express API with
   Authorization: Bearer <access_token>.
5. Express authentication middleware validates the token with Supabase
   Auth (getUser(accessToken)).
6. Backend loads the trusted application profile, role and jurisdiction
   from the database.
7. Permission middleware checks whether the user can perform the
   requested operation.
8. Jurisdiction middleware checks whether the requested district,
   scheme, pump or record belongs to the user's allowed scope.
9. Controller validates request data and calls the service layer.
10. Service applies business rules and uses a repository/database
    operation.
11. Sensitive changes and profile views create audit events.
12. API returns a consistent response envelope.
13. Frontend updates the page and shows a success, empty, loading or
    error state.
3.2 Important security boundary
The browser is untrusted. It may send a requested district ID, role
name, user ID or record ID, but the server must independently verify
that the authenticated actor is allowed to access that resource.
4. Backend Architecture and Design
4.1 Backend responsibilities
The Express API is the application boundary between the web portal and
the shared database. It should:
- Validate Supabase access tokens.
- Load trusted user profiles and permissions.
- Enforce role and jurisdiction checks.
- Validate all incoming request bodies, query parameters and route
  parameters.
- Implement irrigation request review and decision workflows.
- Provision authority accounts through controlled invitations.
- Record audit events.
- Trigger and process escalations reliably.
- Expose dashboard, reporting and operational data.
- Integrate Brevo and approved external data sources.
- Provide API documentation, logging, health checks and tests.
4.2 Recommended module structure
Adapt this to the existing repository; do not reorganize working code
merely to match this example.
apps/api/
├── src/
│   ├── app.ts
│   ├── server.ts
│   ├── config/
│   │   ├── env.ts
│   │   ├── supabase.ts
│   │   └── cors.ts
│   ├── middleware/
│   │   ├── authenticate.ts
│   │   ├── require-permission.ts
│   │   ├── enforce-jurisdiction.ts
│   │   ├── validate.ts
│   │   ├── request-id.ts
│   │   └── error-handler.ts
│   ├── modules/
│   │   ├── auth/
│   │   ├── users/
│   │   ├── authorities/
│   │   ├── dashboard/
│   │   ├── districts/
│   │   ├── schemes/
│   │   ├── farmers/
│   │   ├── irrigation-requests/
│   │   ├── pumps/
│   │   ├── telemetry/
│   │   ├── water-audits/
│   │   ├── escalations/
│   │   ├── reports/
│   │   ├── notifications/
│   │   └── audit-logs/
│   ├── integrations/
│   │   ├── supabase/
│   │   ├── brevo/
│   │   ├── weather/
│   │   └── satellite/
│   ├── jobs/
│   │   ├── escalation.job.ts
│   │   └── scheduler.job.ts
│   ├── shared/
│   │   ├── errors/
│   │   ├── types/
│   │   ├── utils/
│   │   └── constants/
│   └── docs/
├── scripts/
│   └── bootstrap-superadmin.ts
└── tests/
4.3 Layer responsibilities
  Layer                   Responsibility          Example
  Route                   HTTP method/path and    POST /irrigation-requests/:id/decision
middleware chain        

  Controller              HTTP input/output only  Read validated request and return response

  Service                 Business rules and      Verify decision is allowed and apply it
orchestration           

  Repository              Database access         Fetch request and persist approved
decision

  Schema                  Input validation        Zod schema for decision payload

  Middleware              Cross-cutting           Authentication, permission and scope
enforcement             

  Integration             External provider       Supabase Auth, Brevo
communication           
Job                     Work outside an HTTP    Find overdue unresolved requests
request
Keep controllers thin. Put business rules in services. Avoid embedding
database mutations directly in route handlers.
4.4 Authentication design
Expected flow - Frontend signs in through Supabase Auth. - Frontend
sends its access token to Express. - Express validates the token using
Supabase Auth getUser(accessToken). - Express obtains the Auth UUID
from the verified user. - Express loads the matching application profile
and role. - Express creates a trusted request context, for example
req.auth.

Illustrative trusted context:
type AuthContext = {
  userId: string;
  email: string;
  role: string;
  districtId?: string;
  municipalityId?: string;
  schemeIds?: string[];
};
This is a conceptual type. Match the actual project model and do not
trust these fields when supplied by the client.

Never - Decode a JWT without verifying it and treat it as
authenticated. - Accept role: "super_admin" from the frontend. -
expose Supabase secret/service-role credentials in Next.js. - create a
public Super Admin registration route.
4.5 Role and permission design
Prefer explicit permissions rather than scattered role-name checks.

Illustrative permissions:
dashboard.read
districts.read
schemes.read
farmers.read
farmers.profile.read
irrigation_requests.read
irrigation_requests.review
irrigation_requests.approve
irrigation_requests.reject
authorities.read
authorities.invite
authorities.manage
audit_logs.read
escalations.read
escalations.resolve
pumps.read
pump_telemetry.read
water_audits.read
reports.read
A policy can combine role permission with scope:
Can user perform action?
    AND
Does the target record belong to the user's assigned jurisdiction?
    AND
Is the record in a state where this action is allowed?
Super Admin may have platform-wide scope, but still must pass
authentication and business-state checks.
4.6 API conventions
Base path:
/api/v1
Suggested endpoint catalogue (final paths must match existing routes and
OpenAPI):
  Module            Method            Endpoint                                Purpose
  Health            GET               /health/live                          Process liveness

  Health            GET               /health/ready                         Dependency
readiness

  Auth              GET               /auth/me                              Current
authenticated
profile and
permissions

  Dashboard         GET               /dashboard/summary                    KPI summary

  Districts         GET               /districts                            Allowed districts

  Schemes           GET               /schemes                              Allowed schemes

  Schemes           GET               /schemes/:id                          Scheme details

  Farmers           GET               /farmers                              Search/filter
farmers

  Farmers           GET               /farmers/:id                          Audited farmer
detail

  Requests          GET               /irrigation-requests                  List and filter
requests

  Requests          GET               /irrigation-requests/:id              Request detail

  Requests          POST              /irrigation-requests/:id/decisions    Record a review
decision

  Authorities       GET               /authorities                          List authority
users

  Authorities       POST              /authorities/invitations              Invite an
authority

  Authorities       POST              /authorities/invitations/:id/resend   Resend invitation

  Pumps             GET               /pumps                                Pump inventory

  Pumps             GET               /pumps/:id                            Pump details

  Telemetry         GET               /pumps/:id/telemetry                  Telemetry history

  Water audit       GET               /water-audits                         Water/energy
audit data

  Escalations       GET               /escalations                          Escalation list

  Audit             GET               /audit-logs                           Read-only audit
search
Reports           GET               /reports/...                          Report
data/export
Use pagination, filters, stable sorting and consistent error responses.
Do not implement endpoints until the data contract and permission rules
are agreed.
4.7 Response envelope
Use one consistent shape across the API. Example:
{
  "data": {
    "id": "example-id"
  },
  "meta": {
    "requestId": "request-id"
  }
}
Example error:
{
  "error": {
    "code": "FORBIDDEN",
    "message": "You do not have permission to perform this action."
  },
  "meta": {
    "requestId": "request-id"
  }
}
Do not expose stack traces, SQL errors, tokens or provider secrets to
clients.
5. Core Backend Workflows
5.1 Initial Super Admin provisioning
There should be no public Super Admin signup.

Recommended one-time process 1. Confirm the existing
user/profile/role schema. 2. Confirm how the project links auth.users
to the application profile. 3. Use a trusted operator-controlled backend
script or secure invitation workflow. 4. Create/invite the Auth identity
through Supabase Admin API using a backend-only privileged key. 5.
Obtain the new Auth UUID. 6. Create or update the matching application
profile/role record using the existing schema. 7. Assign super_admin
only through this trusted process. 8. Verify the user can sign in and
GET /auth/me returns the expected role. 9. Verify a non-Super Admin
cannot call Super Admin-only endpoints. 10. Disable/remove the one-time
bootstrap mechanism after successful provisioning, or make it idempotent
and tightly controlled.

Important: Supabase dashboard project membership is not the same as
the SYNJAL application super_admin role. Creating an Auth user alone
does not grant application permissions.
5.2 Irrigation request review workflow
The farmer app submits requests. The authority portal reviews those same
records.

Three decisions are required:
- Approve: record the approved decision, permitted
  allocation/hours and remarks according to the agreed contract.
- Reject: require a rejection reason.
- No Changes: record REVIEWED_NO_CHANGE (or the agreed
  equivalent) without altering the farmer's original request or
  allocation.
The exact status values must come from the existing Android app/database
contract. Do not invent or rename statuses before inspecting
constraints, enums and triggers.

Decision flow
```mermaid
flowchart TD
    A[Farmer submits irrigation request] --> B[Request stored in shared database]
    B --> C[Authority opens request]
    C --> D[Backend validates identity, role and jurisdiction]
    D --> E{Decision}
    E -->|Approve| F[Validate allocation and hours]
    E -->|Reject| G[Require rejection reason]
    E -->|No Changes| H[Record review without changing original allocation]
    F --> I[Persist decision and audit event]
    G --> I
    H --> I
    I --> J[Return updated request state]
    J --> K[Farmer app reads the agreed shared status/data]
```
Use a transaction or a database function/RPC for multi-record changes
where atomicity is needed. Prevent duplicate decisions and concurrent
conflicting updates. Consider optimistic concurrency/version checks.
5.3 Authority invitation and activation
1. Authorized administrator enters email, role and jurisdiction.
2. Backend checks whether inviter can create that role in that
   jurisdiction.
3. Backend creates a pending invitation with an expiry and single-use
   token (store a hash, not the raw token, where practical).
4. Backend sends an invitation through Brevo.
5. Recipient opens the time-limited link and completes Supabase Auth
   setup.
6. Backend verifies the invitation and links the Auth UUID to the
   application profile.
7. Account becomes active with the pre-approved role and jurisdiction.
8. Audit invitation creation, resend, acceptance, expiry and
   revocation.
A District Magistrate must not create another Super Admin or another
District Magistrate unless an explicit approved policy says otherwise.
5.4 Escalation workflow
Business rules currently specified: - Unresolved request after 5
hours: Level 1 escalation to the District Magistrate. - Unresolved
request after 48 hours: Level 2 escalation to the District
Magistrate and Super Admin.

Implementation requirements: - Use a durable background worker, not
browser timers. - Store escalation state in the database. - Make
processing idempotent so repeated job runs do not create duplicate
escalations or notifications. - Use UTC timestamps in storage and
display in IST. - Define what counts as unresolved and which request
statuses stop the escalation clock. - Define business
calendar/working-hour rules if the project needs them; do not assume
them. - Retry transient email failures and record delivery status. - Do
not silently lose failed jobs.
```mermaid
flowchart TD
    A[Scheduled worker runs] --> B[Find requests eligible for escalation]
    B --> C{Still unresolved?}
    C -->|No| D[Skip]
    C -->|Yes| E{Age >= 48 hours?}
    E -->|Yes| F[Create or verify Level 2 escalation]
    E -->|No| G{Age >= 5 hours?}
    G -->|Yes| H[Create or verify Level 1 escalation]
    G -->|No| D
    F --> I[Notify District Magistrate and Super Admin]
    H --> J[Notify District Magistrate]
    I --> K[Persist status and delivery outcome]
    J --> K
```
The worker hosting model must be selected before implementation
(dedicated process, scheduler platform or managed job runner). Do not
rely on a web server process that may sleep or scale to zero without a
durable scheduler.
5.5 Audit logging
Audit records should be append-only from the application's perspective.

Capture relevant events such as: - Login/security events where
available. - Authority invitations and account activation. -
Role/jurisdiction changes. - Farmer profile views
(VIEWED_FARMER_PROFILE). - Irrigation request decisions and allocation
changes. - Escalation creation/resolution. - Pump/schedule actions if
later authorized. - Report exports and sensitive administrative actions.

Suggested fields (adapt to the current schema):
id
actor_user_id
action
entity_type
entity_id
occurred_at
request_id
metadata
Do not store passwords, access tokens, API keys, full secrets or
unnecessary personal data in audit metadata. Provide a read-only audit
interface with filters and pagination.
5.6 Pump, telemetry and water-energy audit
Keep these concepts separate: - Pump inventory and configuration. - Pump
status and fault history. - Telemetry readings. - Scheduled operation
records. - Water measurements. - Energy measurements. - Calculated audit
metrics.

Clearly label each value as measured, calculated, estimated
or simulated. Never present simulated values as actual sensor
readings.

Useful formulas:

Energy intensity:
Energy intensity = (energy_kWh / water_litres) * 1000
Water loss percentage:
Water loss % = ((upstream_litres - delivered_litres) / upstream_litres) * 100
Validate units, zero denominators, timestamps and sensor quality. Do not
issue physical pump-control commands unless an approved, authenticated
and safety-reviewed integration exists.
5.7 Smart scheduler and AI
Build the data foundation before AI features.

A scheduler should consider verified inputs such as: - Approved
irrigation demand. - Pump capacity and availability. - Scheme operating
constraints. - Water availability. - Electricity availability/tariffs,
if available. - Crop and weather information, if validated. -
Maintenance/fault status.

Recommendations should show their inputs, assumptions, timestamp and
confidence/limitations. Keep human approval for operational decisions.
AI must not fabricate telemetry, override permissions or directly
control pumps without an approved control system.
6. Database and Migration Strategy
6.1 Shared database rule
The existing Supabase project is shared with the farmer application.
Treat it as a production-sensitive shared system even during
development.

Before migration: - Inspect actual tables, columns and types. - Inspect
foreign keys and check constraints. - Inspect enums, triggers and
functions. - Inspect RLS policies and grants. - Inspect existing
migrations/history. - Compare the proposed migration with the live
schema. - Review effects on Android app queries and writes.
6.2 Migration safety
- Prefer additive changes.
- Never reset the shared database.
- Never use DROP or TRUNCATE as a shortcut.
- Never overwrite an applied migration.
- Do not disable RLS to make development easier.
- Do not change farmer authentication or request status semantics
  without approval.
- Test migrations on a separate development/staging database or a safe
  branch first.
- Obtain explicit approval before applying any migration to the shared
  production project.
6.3 Potential data domains
These are logical domains, not instructions to create all these
tables. Reuse existing structures wherever possible.
  Domain                              Data concepts
  Identity                            Supabase Auth identity, application
profile

  Authorization                       Role, permission, role assignment,
jurisdiction assignment

  Geography                           District, block/municipality,
scheme

  Farmer                              Farmer profile, farm, crop

  Irrigation                          Irrigation request,
review/decision, allocation

  Authority                           Invitation, activation, account
status

  Pump                                Pump asset, pump status, fault,
maintenance

  Telemetry                           Sensor/device, reading, data
quality

  Water/energy                        Measurement, audit calculation

  Escalation                          Escalation, event, notification
attempt

  Audit                               Append-only audit event
Reporting                           Report definition/job/export
metadata
7. Frontend Architecture and Design
7.1 Frontend responsibilities
The Next.js application should: - Provide secure sign-in and recovery
screens. - Restore Supabase sessions. - Send access tokens to the
Express API. - Display navigation based on permissions returned by the
backend. - Provide dashboards, data tables, details, filters and
workflow screens. - Validate forms for usability while relying on
backend validation for security. - Handle loading, empty, success,
forbidden, unauthenticated and error states. - Avoid direct privileged
database operations from the browser.
7.2 Suggested frontend structure
Adapt to the existing App Router structure. Do not create a second app
shell if one already exists.
apps/web/
├── src/
│   ├── app/
│   │   ├── (auth)/
│   │   │   ├── login/
│   │   │   ├── forgot-password/
│   │   │   └── reset-password/
│   │   ├── (portal)/
│   │   │   ├── dashboard/
│   │   │   ├── districts/
│   │   │   ├── schemes/
│   │   │   ├── farmers/
│   │   │   ├── irrigation-requests/
│   │   │   ├── pumps/
│   │   │   ├── water-energy/
│   │   │   ├── escalations/
│   │   │   ├── authorities/
│   │   │   ├── audit-logs/
│   │   │   ├── reports/
│   │   │   ├── scheduler/
│   │   │   ├── crop-intelligence/
│   │   │   ├── satellite/
│   │   │   ├── weather/
│   │   │   └── settings/
│   ├── components/
│   │   ├── layout/
│   │   ├── navigation/
│   │   ├── data-table/
│   │   ├── charts/
│   │   ├── forms/
│   │   └── ui/
│   ├── features/
│   │   ├── auth/
│   │   ├── dashboard/
│   │   ├── farmers/
│   │   ├── irrigation-requests/
│   │   ├── authorities/
│   │   ├── pumps/
│   │   ├── audits/
│   │   └── escalations/
│   ├── lib/
│   │   ├── api-client.ts
│   │   ├── supabase/
│   │   ├── permissions.ts
│   │   └── utils.ts
│   ├── hooks/
│   └── types/
7.3 Visual design direction
The portal should look like a professional government operations
platform: - Deep forest green as a primary identity color. - Navy and
neutral surfaces for hierarchy. - Clear typography and strong
contrast. - Compact but readable data tables. - Consistent status labels
and severity indicators. - Responsive sidebar and topbar. - Charts only
where they improve operational understanding. - Avoid excessive
gradients, decorative animation and generic AI-dashboard styling. -
Ensure keyboard navigation, visible focus states and accessible labels.
7.4 Main application shell
The common shell should contain: - Sidebar with permission-filtered
navigation. - Header/topbar with page title and breadcrumbs. - Current
user's name and role. - District/scheme context where applicable. -
Notification area if implemented. - Profile menu and secure sign-out. -
Main content region. - Responsive mobile navigation.
7.5 Page design requirements
  Page                    Main content            Key interactions
  Dashboard               KPIs, request status,   Date/district filters,
scheme health, pump     drill-down
status, alerts          

  Districts               District list and       Search, open district
summary                 

  Schemes                 Scheme list, location,  Filter, scheme detail
status, pump summary    

  Farmers                 Farmer directory and    Search, filter, audited
request summary         profile view

  Farmer detail           Profile, farm/crop and  Read-only details
request history         unless explicitly
permitted

  Irrigation requests     Queue, status,          Search, filters, open
district/scheme, age    detail

  Request detail          Farmer request,         Approve, reject, no
history, context        changes

  Pumps                   Asset inventory and     Search, filter, detail
status                  

  Pump detail             Status, telemetry and   Read-only unless action
fault history           is authorized

  Water-energy            Measurements and        Date/scheme filters,
calculated audit        metric drill-down
metrics                 

  Escalations             Level, age, owner and   Assign/resolve where
status                  authorized

  Authorities             Accounts, roles,        Invite, resend, revoke,
jurisdiction and        change permitted
invitation status       assignment

  Audit logs              Actor, action, entity   Read-only
and timestamp           filters/export if
permitted

  Reports                 Available reports and   Generate/download
parameters              

  Scheduler               Suggested/approved      Review and approve if
schedules               supported

  Crop intelligence       Crop-related            Filters and detail
information and
validated insights      

  Satellite               Imagery/derived         Map/layer/time
observations with       selection
timestamps              

  Weather                 Forecast/observations   District/scheme
and source timestamp    selection
Settings                User preferences and    Save authorized
permitted configuration settings
Do not show fake values to make unfinished pages look complete. Use an
honest empty state such as "Data integration pending" or "No readings
received".
7.6 Frontend API integration
Create one typed API client that: - Reads the configured API base URL. -
Obtains the current Supabase access token. - Adds the bearer token to
API requests. - Parses the standard response envelope. - Handles 401,
403, validation errors, network failures and server errors
consistently. - Avoids duplicating fetch logic in every page.

Recommended page state model: - Loading/skeleton. - Loaded with data. -
Empty result. - Validation error. - Unauthenticated (401). - Forbidden
(403). - Recoverable server/network error.

The frontend may use React Query/TanStack Query if already installed or
approved, but do not add dependencies without checking the current
package setup.
8. Phase-by-Phase Delivery Roadmap
Each phase should finish with a reviewable result. Do not ask the coding
agent to implement every phase in one run. Use the phase acceptance
criteria before moving forward.
Phase 0 --- Repository and environment verification
Goal: Establish what actually exists.

Backend: - Inspect apps/api structure, scripts, environment
validation, routes, middleware and tests. - Confirm API port, base path
and readiness checks. - Confirm TypeScript strictness and package
versions.

Frontend: - Inspect apps/web structure, route groups, auth provider,
UI kit and API client. - Identify placeholders versus connected pages. -
Confirm environment variable names and session handling.

Database: - Inspect Supabase project identity and schema metadata
without exposing secrets. - Confirm migration history and current RLS
state. - Verify whether the Android source/contract is available.

Deliverables: Current-state report, dependency map,
missing-information list and prioritized backlog.

Acceptance: No code/database changes; assumptions are documented.
Phase 1 --- Shared database and contract verification
Goal: Ensure the authority portal integrates safely with the farmer
app.
- Confirm irrigation request status values and transitions.
- Confirm farmer, district, scheme and pump relationships.
- Inspect constraints, triggers, functions and RLS policies.
- Review the draft authority migration.
- Identify the canonical user/profile/role structure.
- Confirm how the Android app reads request updates.
Deliverables: Verified schema map, request contract, RLS summary,
migration review and explicit unresolved questions.

Acceptance: Android/backend data contract is documented; no guessed
statuses; migration impact is understood.
Phase 2 --- Database migration design and approval
Goal: Prepare the minimum safe schema changes.
- Reuse existing tables where possible.
- Design only missing authority, invitation, decision, escalation or
  audit structures.
- Add constraints and indexes based on actual queries.
- Define RLS policies and backend access pattern.
- Prepare rollback/forward-recovery notes.
- Test on a non-production database/branch.
Deliverables: Reviewed migration SQL, schema diagram, policy matrix,
test results and deployment plan.

Acceptance: Explicit approval is obtained before applying to shared
production. Never apply a migration automatically.
Phase 3 --- Authentication and initial Super Admin
Goal: Prove the full identity and authorization path.
- Validate Supabase access token in Express.
- Load trusted application profile and role.
- Confirm permission and jurisdiction middleware.
- Provision first Super Admin through a controlled one-time process.
- Ensure no public Super Admin registration endpoint exists.
- Verify frontend login and /auth/me.
- Test non-admin denial.
Deliverables: Bootstrap procedure/script, auth tests, permission
tests and login verification.

Acceptance: Real Super Admin can log in; non-admin cannot access
admin APIs; role is database-trusted.

Temporary local mock mode: If needed for UI development, isolate it
behind an explicit development-only flag. Reject it in production at
both frontend and backend. It must never authenticate against production
or weaken the real Supabase flow.
Phase 4 --- Backend API hardening
Goal: Stabilize API conventions before completing workflows.
- Standardize response/error envelopes.
- Validate query/body/route input with Zod.
- Ensure pagination and filtering are consistent.
- Verify request correlation IDs and safe logs.
- Fix readiness checks and document required environment
  configuration.
- Add integration tests for authentication, forbidden access and scope
  boundaries.
Acceptance: Core read endpoints pass tests and readiness accurately
reports dependency state.
Phase 5 --- Authority management
Goal: Securely manage official accounts.
- Invite authority by email.
- Validate inviter's permission to create the requested role.
- Enforce district/scheme jurisdiction assignment.
- Use expiring single-use invitation flow.
- Activate and revoke accounts.
- Record all lifecycle actions in audit logs.
- Integrate Brevo with retry/error handling.
Acceptance: Invitation lifecycle works end-to-end and users cannot
elevate their own role.
Phase 6 --- Irrigation request decision workflow
Goal: Complete the most important farmer-to-authority workflow.
- Implement approve, reject and no-change actions using the verified
  Android contract.
- Require rejection reason.
- Validate allocation/hours.
- Preserve original request and allocation on no-change.
- Prevent duplicate/conflicting decisions.
- Record decision history and audit event.
- Ensure farmer app sees the agreed updated status/data.
Acceptance: Tested end-to-end with a test farmer request and
verified Android-compatible state.
Phase 7 --- Escalation and notifications
Goal: Automatically escalate unresolved requests.
- Define unresolved statuses and clock start/stop rules.
- Implement durable scheduled worker.
- Create Level 1 after 5 hours.
- Create Level 2 after 48 hours.
- Ensure idempotency and concurrency safety.
- Notify the correct officials through Brevo.
- Persist notification attempts and failures.
Acceptance: Simulated test cases prove thresholds, recipients,
retries and no duplicate escalations.
Phase 8 --- Operational data modules
Goal: Complete pump, telemetry and water-energy features.
- Confirm telemetry source and units.
- Separate measured/calculated/estimated/simulated values.
- Validate readings and timestamps.
- Implement pump health/fault history.
- Implement water/energy calculations.
- Add scheme health summaries.
- Keep physical control disabled unless separately approved and
  integrated.
Acceptance: Metrics are traceable to source readings and formulas;
missing data is shown honestly.
Phase 9 --- Scheduler, crop, satellite and weather
Goal: Add decision-support features on verified data.
- Define input datasets and data ownership.
- Integrate approved weather/satellite sources.
- Display source, freshness and confidence/limitations.
- Implement scheduling recommendations with constraints.
- Require authorized human review for operational schedules.
- Add AI only after deterministic data and authorization are stable.
Acceptance: No fabricated data; recommendations are explainable and
do not execute unauthorized pump actions.
Phase 10 --- Frontend API integration
Goal: Connect existing pages to real backend functionality.
- Complete typed API client.
- Connect dashboard, schemes, farmers and request pages.
- Connect authority, audit and escalation pages.
- Connect pumps and water-energy pages.
- Connect reports and decision-support pages as backend APIs become
  available.
- Add loading, empty, error and forbidden states.
- Remove placeholder/sample values from production paths.
Acceptance: Each page is mapped to a real API or clearly marked as
not yet available.
Phase 11 --- Testing, documentation and release readiness
Goal: Verify the complete platform.

Backend: - Unit tests for business rules. - Integration tests for
route/middleware/database behavior. - Permission and jurisdiction
tests. - Migration tests. - OpenAPI documentation. - Safe logging and
error tests.

Frontend: - Component/form tests. - Authentication and role navigation
tests. - Browser tests for core workflows. - Responsive layout and
accessibility checks. - Error/empty/loading state checks.

End-to-end: - Super Admin login. - District-scoped official login. -
Farmer profile view and audit event. - Request
approve/reject/no-change. - Authority invitation. - 5-hour/48-hour
escalation. - Pump/water-energy views. - Unauthorized access denial.

Acceptance: Critical workflows pass in staging, migration and
rollback/recovery plan is approved, and production secrets/configuration
are verified.
9. Testing Strategy
9.1 Backend test matrix
  Area                                Required tests
  Authentication                      Missing, invalid, expired and valid
token

  Role authorization                  Super Admin allowed; unauthorized
role denied

  Jurisdiction                        Own district allowed; other
district denied

  Input validation                    Missing fields, invalid types,
invalid IDs

  Irrigation decisions                Valid approval, rejection reason
required, no-change preserves
allocation

  Concurrency                         Duplicate/conflicting decisions
rejected safely

  Invitations                         Unauthorized inviter denied,
expired token rejected, replay
rejected

  Escalations                         5-hour and 48-hour thresholds,
idempotency

  Audit                               Correct actor/action/target; no
secret leakage
Readiness                           Dependency unavailable returns
truthful not-ready state
9.2 Frontend test matrix
- Login and password recovery.
- Session restoration and sign-out.
- Protected route behavior.
- Role-filtered navigation.
- 401 and 403 handling.
- Table search, filter, sort and pagination.
- Form validation.
- Decision confirmation dialogs.
- Invitation form and status display.
- Responsive sidebar and key pages.
- Honest empty/error states.
9.3 End-to-end scenarios
Use a non-production test environment and test accounts. Do not test
destructive workflows against live farmer data.
10. Environment and Secret Management
Use separate frontend and backend environment files. The exact names
must match the current code's validated configuration.

Frontend example (apps/web/.env.local)
NEXT_PUBLIC_APP_NAME="SYNJAL Official Authority Portal"
NEXT_PUBLIC_APP_URL="http://localhost:3000"
NEXT_PUBLIC_API_BASE_URL="http://localhost:4000/api/v1"
NEXT_PUBLIC_SUPABASE_URL="https://YOUR_PROJECT_ID.supabase.co"
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="YOUR_PUBLISHABLE_KEY"
Backend example (apps/api/.env)
NODE_ENV=development
PORT=4000
API_PREFIX=/api/v1
SUPABASE_URL="https://YOUR_PROJECT_ID.supabase.co"
SUPABASE_SECRET_KEY="YOUR_BACKEND_ONLY_SECRET"
BREVO_API_KEY="YOUR_BREVO_API_KEY"
BREVO_SENDER_EMAIL="YOUR_VERIFIED_SENDER"
BREVO_SENDER_NAME="SYNJAL Lift Irrigation Odisha"
FRONTEND_URL="http://localhost:3000"
Notes: - These are placeholders, not real credentials. - The frontend
publishable key is designed for browser use with correct RLS. - The
Supabase secret/service-role key is backend-only and must never use a
NEXT_PUBLIC_ prefix. - Do not commit .env or .env.local. - Provide
.env.example with placeholders only. - Rotate any privileged keys that
have been exposed in chat, logs or source control. - Use the key type
supported by the project's current Supabase client configuration; do not
blindly replace legacy keys without checking compatibility.
11. Observability and Operational Requirements
- Attach a correlation/request ID to every API request.
- Include the request ID in safe logs and error metadata.
- Record job run IDs and escalation processing outcomes.
- Monitor API liveness and dependency readiness separately.
- Track email delivery attempts/failures.
- Avoid logging access tokens, passwords, API keys or sensitive farmer
  information.
- Use UTC for storage and convert to Asia/Kolkata for portal
  display.
- Use structured logs with severity levels.
- Define retention and access controls for audit data.
12. Key Risks and Mitigations
  Risk                    Impact                  Mitigation
  Incorrect assumption    Farmer app workflow     Obtain actual
about Android status    breaks                  schema/contract before
values                                          coding

  Applying draft          Unauthorized access or  Read-only review,
migration without RLS   app breakage            staging test and
review                                          explicit approval

  Frontend role trusted   Privilege escalation    Load role from trusted
by backend                                      database after token
validation

  Service-role key        Full database           Keep privileged key
exposed to browser      compromise              server-only; rotate
exposed key

  No real Super Admin     End-to-end login cannot Controlled one-time
account                 be verified             bootstrap

  Mock auth reaches       Authentication bypass   Reject mock mode in
production                                      production in both apps

  Escalation worker not   Missed or duplicate     Persistent state,
durable                 alerts                  idempotency and
monitored worker

  Telemetry not actually  Misleading operational  Label data provenance
available               dashboard               and show missing data

  AI used before data     Incorrect               Start with
validation              recommendations         deterministic rules and
human approval
UI pages disconnected   False impression of     Track page-to-endpoint
from APIs               completion              integration status
13. Immediate Next Actions
Follow this exact order:
1. Run a read-only repository and database contract inspection. Do
   not edit files or apply migrations.
2. Obtain the Android irrigation_requests status values, constraints
   and trigger behavior if the Android source is outside this
   repository.
3. Review the draft migration against the live shared schema and RLS
   policies.
4. Investigate why /health/ready returns 503 without printing
   secrets.
5. Agree on the minimum migration and obtain explicit approval.
6. Provision and verify the first real Super Admin.
7. Complete request decisions using the confirmed contract.
8. Implement authority invitations and escalation processing.
9. Integrate and browser-test the existing frontend pages against real
   APIs.
First milestone definition
The first milestone is complete only when: - A real Super Admin can sign
in through Supabase Auth. - Express validates the user's access token. -
Express loads the trusted super_admin role from the application
database. - Super Admin APIs are accessible to that account. - A normal
user is denied those APIs. - The shared farmer app continues to
function. - No unsafe migration or public registration bypass has been
introduced.
14. Development Rules for Claude Code / Coding Agents
Use these rules for every implementation phase:
1. Inspect the existing implementation before editing.
2. Work only on the phase explicitly requested.
3. Preserve the current project structure unless a justified change is
   approved.
4. Use TypeScript, not JavaScript, for application code.
5. Do not invent database tables, enum values, status values or API
   contracts.
6. Do not duplicate existing functionality.
7. Do not modify the farmer app contract without explicit approval.
8. Do not apply migrations or modify live data without explicit
   approval.
9. Never expose or print secrets.
10. Add or update tests for every business rule.
11. Report files changed, commands run, tests passed/failed and
    remaining risks.
12. Stop at the end of the requested phase and wait for review.
Recommended agent interaction: Give the coding agent one phase
prompt at a time. Review the report and diff before approving the next
phase.