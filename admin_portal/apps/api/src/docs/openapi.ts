/**
 * OpenAPI 3.0 description of the API. Hand-maintained from one compact route table; test/openapi.test.ts fails if a
 * route is added to the routers without being documented here (and if a documented route does not exist).
 */
type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
interface Op {
  method: Method;
  path: string; // OpenAPI style, e.g. /pumps/{id}
  tag: string;
  summary: string;
  /** Permission required; omit for public routes. `authenticated` means any portal user. */
  permission?: string;
  query?: { name: string; description: string }[];
  note?: string;
}

const page = [
  { name: 'page', description: 'Page number, default 1' },
  { name: 'limit', description: 'Page size, default 20, max 100' },
];
const iso = (name: string) => ({ name, description: 'ISO-8601 datetime with offset' });

export const operations: Op[] = [
  { method: 'get', path: '/health', tag: 'Health', summary: 'Liveness' },
  { method: 'get', path: '/health/live', tag: 'Health', summary: 'Liveness (alias)' },
  { method: 'get', path: '/health/ready', tag: 'Health', summary: 'Readiness: Supabase Auth reachability (200 or 503)' },
  { method: 'get', path: '/auth/me', tag: 'Auth', summary: 'Trusted identity, role, permissions and district of the caller', permission: 'authenticated' },
  { method: 'get', path: '/dashboard/summary', tag: 'Dashboard', summary: 'KPI summary scoped to the caller\'s district', permission: 'dashboard:read' },
  { method: 'get', path: '/dashboard/districts', tag: 'Dashboard', summary: 'Per-district rollup (Super Admin only)', permission: 'dashboard:system' },
  { method: 'get', path: '/districts', tag: 'Districts', summary: 'Districts list', permission: 'districts:read' },
  { method: 'get', path: '/schemes', tag: 'Schemes', summary: 'Paginated schemes', permission: 'schemes:read', query: page },
  { method: 'get', path: '/schemes/{id}', tag: 'Schemes', summary: 'Scheme detail with pumps', permission: 'schemes:read' },
  {
    method: 'get', path: '/farmers', tag: 'Farmers', summary: 'Search farmers (mobile masked)', permission: 'farmers:read',
    query: [...page, { name: 'q', description: 'Search text (max 100 chars)' }, { name: 'status', description: 'Verification status' }],
  },
  {
    method: 'get', path: '/farmers/{id}', tag: 'Farmers', summary: 'Farmer detail (id = Unique Farmer ID)', permission: 'farmers:read',
    note: 'Writes a VIEWED_FARMER_PROFILE audit event; if the audit write fails no data is returned.',
  },
  {
    method: 'get', path: '/irrigation-requests', tag: 'Irrigation requests', summary: 'Paginated irrigation requests', permission: 'requests:read',
    query: [...page, { name: 'status', description: 'Request status' }, { name: 'schemeId', description: 'Scheme id' }, iso('from'), iso('to')],
  },
  { method: 'get', path: '/irrigation-requests/{id}', tag: 'Irrigation requests', summary: 'Request detail', permission: 'requests:read' },
  { method: 'post', path: '/irrigation-requests/{id}/decision', tag: 'Irrigation requests', summary: 'Approve, reject (reason required) or mark reviewed with no change', permission: 'requests:review' },
  { method: 'get', path: '/authorities', tag: 'Authorities', summary: 'Officials in the caller jurisdiction', permission: 'authorities:read', query: page },
  { method: 'post', path: '/authorities', tag: 'Authorities', summary: 'Provision an official; emails a single-use set-password link', permission: 'authorities:create' },
  { method: 'post', path: '/authorities/{id}/invite', tag: 'Authorities', summary: 'Resend the set-password link', permission: 'authorities:create' },
  { method: 'patch', path: '/authorities/{id}/active', tag: 'Authorities', summary: 'Activate or deactivate an account', permission: 'authorities:create' },
  { method: 'get', path: '/escalations', tag: 'Escalations', summary: 'Escalated requests (L1/L2) in the caller jurisdiction', permission: 'escalations:read', query: page },
  { method: 'get', path: '/reports/summary', tag: 'Reports', summary: 'Request, allocation and water-energy summary from stored records', permission: 'reports:read', query: [iso('from'), iso('to'), { name: 'schemeId', description: 'Scheme id' }] },
  { method: 'get', path: '/reports/requests.csv', tag: 'Reports', summary: 'CSV export of requests in scope (audited)', permission: 'reports:read', query: [iso('from'), iso('to'), { name: 'schemeId', description: 'Scheme id' }] },
  { method: 'get', path: '/water-allocation/schemes/{id}', tag: 'Water allocation', summary: 'Approved allocations vs rated (nameplate) capacity', permission: 'reports:read', query: [iso('from'), iso('to')] },
  { method: 'get', path: '/scheduler/schemes/{id}/proposal', tag: 'Scheduler', summary: 'Proposed pump schedule for a date (not persisted)', permission: 'schedules:read', query: [{ name: 'date', description: 'YYYY-MM-DD' }] },
  { method: 'get', path: '/scheduler/schemes/{id}/schedule', tag: 'Scheduler', summary: 'Saved schedule for a date', permission: 'schedules:read', query: [{ name: 'date', description: 'YYYY-MM-DD' }] },
  { method: 'post', path: '/scheduler/schemes/{id}/schedule', tag: 'Scheduler', summary: 'Recompute on the server and save the schedule for a date', permission: 'schedules:write' },
  { method: 'post', path: '/irrigation-requests/{id}/workflow', tag: 'Irrigation requests', summary: 'Workflow step: ASSIGN_DM, ASSIGN_SECTOR, COMPLETE_WORK, VERIFY, SEND_BACK', permission: 'requests:read', note: 'Each action needs its own permission (requests:assign, requests:review or requests:execute) and is re-checked against the request by the database function.' },
  { method: 'get', path: '/irrigation-requests/{id}/assignable-dms', tag: 'Irrigation requests', summary: 'District Magistrates a request can be assigned to (Super Admin)', permission: 'requests:assign' },
  { method: 'get', path: '/irrigation-requests/{id}/assignable-officers', tag: 'Irrigation requests', summary: 'Active sector officials of the request district (assigned DM)', permission: 'requests:review' },
  { method: 'get', path: '/pumps', tag: 'Pumps', summary: 'Paginated pumps', permission: 'pumps:read', query: page },
  { method: 'get', path: '/pumps/{id}', tag: 'Pumps', summary: 'Pump detail', permission: 'pumps:read' },
  {
    method: 'get', path: '/pumps/{id}/telemetry', tag: 'Pumps', summary: 'Recent telemetry for a pump', permission: 'monitoring:read',
    query: [{ name: 'limit', description: '1 to 500, default 100' }],
    note: 'Each reading carries dataOrigin: MEASURED, SIMULATED or UNSPECIFIED.',
  },
  {
    method: 'get', path: '/water-audits', tag: 'Water audits', summary: 'Paginated water and energy audits', permission: 'water_audits:read',
    query: [...page, { name: 'schemeId', description: 'Scheme id' }],
  },
  {
    method: 'get', path: '/audit-logs', tag: 'Audit logs', summary: 'Audit log, newest first (Super Admin only)', permission: 'audit_logs:read',
    query: [...page, { name: 'action', description: 'Action name' }, { name: 'actorUserId', description: 'Actor profile id' }, iso('from'), iso('to')],
  },
];

const envelope = (desc: string) => ({
  description: desc,
  content: { 'application/json': { schema: { $ref: '#/components/schemas/Success' } } },
});
const errorRef = (desc: string) => ({
  description: desc,
  content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
});

export function buildOpenApiSpec() {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const op of operations) {
    const secured = op.permission !== undefined;
    const params = [
      ...(op.path.includes('{id}') ? [{ name: 'id', in: 'path', required: true, schema: { type: 'string', maxLength: 64 } }] : []),
      ...(op.query ?? []).map((q) => ({ name: q.name, in: 'query', required: false, description: q.description, schema: { type: 'string' } })),
    ];
    (paths[op.path] ??= {})[op.method] = {
      tags: [op.tag],
      summary: op.summary,
      description: [op.permission && op.permission !== 'authenticated' ? `Requires permission \`${op.permission}\`.` : '', op.note ?? ''].filter(Boolean).join(' ') || undefined,
      ...(secured ? { security: [{ bearerAuth: [] }] } : {}),
      parameters: params,
      responses: {
        200: envelope('Success'),
        ...(op.path === '/health/ready' ? { 503: errorRef('Dependency unavailable') } : {}),
        ...(secured ? { 401: errorRef('Missing or invalid token'), 403: errorRef('No permission or account not authorised') } : {}),
        ...(op.path.includes('{id}') ? { 404: errorRef('Not found or outside jurisdiction') } : {}),
      },
    };
  }
  return {
    openapi: '3.0.3',
    info: { title: 'SYNJAL Authority Portal API', version: '0.1.0', description: 'All protected routes need a Supabase access token as a Bearer token.' },
    servers: [{ url: '/api/v1' }],
    components: {
      securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer' } },
      schemas: {
        Success: {
          type: 'object',
          properties: {
            success: { type: 'boolean', enum: [true] },
            data: {},
            meta: { type: 'object', properties: { page: { type: 'integer' }, limit: { type: 'integer' }, total: { type: 'integer' } } },
          },
        },
        Error: {
          type: 'object',
          properties: {
            success: { type: 'boolean', enum: [false] }, statusCode: { type: 'integer' }, errorCode: { type: 'string' },
            message: { type: 'string' }, correlationId: { type: 'string' }, timestamp: { type: 'string', format: 'date-time' },
          },
        },
      },
    },
    paths,
  };
}
