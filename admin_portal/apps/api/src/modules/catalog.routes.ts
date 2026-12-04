import { Router } from 'express';
import { z } from 'zod';
import { authenticate, getAuth, requirePermission } from '../common/auth/guards.js';
import { validateBody } from '../common/middleware/validate.js';
import { sendSuccess } from '../common/http/envelope.js';
import { paginationSchema } from '../common/http/pagination.js';
import { parseParams, parseQuery, safeSearch } from '../common/http/query.js';
import { auditLogsService } from './audit-logs/audit-logs.service.js';
import { dashboardService } from './dashboard/dashboard.service.js';
import { districtsService } from './districts/districts.service.js';
import { farmersService } from './farmers/farmers.service.js';
import { activeSchema, createAuthoritySchema } from './authorities/authorities.schemas.js';
import { authoritiesService } from './authorities/authorities.service.js';
import { escalationService } from './escalation/escalation.service.js';
import { reportsService } from './reports/reports.service.js';
import { schedulerService } from './scheduler/scheduler.service.js';
import { waterAllocationService } from './water-allocation/water-allocation.service.js';
import { workflowSchema } from './request-workflow/request-workflow.schemas.js';
import { requestWorkflowService } from './request-workflow/request-workflow.service.js';
import { decisionSchema } from './request-reviews/request-reviews.schemas.js';
import { requestReviewsService } from './request-reviews/request-reviews.service.js';
import { requestsService } from './irrigation-requests/irrigation-requests.service.js';
import { pumpsService } from './pumps/pumps.service.js';
import { schemesService } from './schemes/schemes.service.js';
import { waterAuditService } from './water-audit/water-audit.service.js';

/** Thin read-only handlers: validate input, call the service, return the envelope. Each route authenticates before authorising (per route, so unknown paths still 404). */
export const catalogRouter = Router();

const idParam = z.object({ id: z.string().min(1).max(64) });
const isoDate = z.string().datetime({ offset: true }).optional();

catalogRouter.get('/dashboard/summary', authenticate, requirePermission('dashboard:read'), async (req, res) => {
  sendSuccess(res, await dashboardService.summary(getAuth(req)));
});

catalogRouter.get('/dashboard/districts', authenticate, requirePermission('dashboard:system'), async (_req, res) => {
  sendSuccess(res, await dashboardService.districts());
});

catalogRouter.get('/districts', authenticate, requirePermission('districts:read'), async (req, res) => {
  sendSuccess(res, await districtsService.list(getAuth(req)));
});

catalogRouter.get('/schemes', authenticate, requirePermission('schemes:read'), async (req, res) => {
  const r = await schemesService.list(getAuth(req), parseQuery(paginationSchema, req));
  sendSuccess(res, r.data, r.meta);
});
catalogRouter.get('/schemes/:id', authenticate, requirePermission('schemes:read'), async (req, res) => {
  sendSuccess(res, await schemesService.detail(getAuth(req), parseParams(idParam, req).id));
});

catalogRouter.get('/farmers', authenticate, requirePermission('farmers:read'), async (req, res) => {
  const q = parseQuery(paginationSchema.extend({ q: z.string().max(100).optional(), status: z.string().max(32).optional() }), req);
  const r = await farmersService.search(getAuth(req), { ...q, q: q.q ? safeSearch(q.q) || undefined : undefined });
  sendSuccess(res, r.data, r.meta);
});
catalogRouter.get('/farmers/:id', authenticate, requirePermission('farmers:read'), async (req, res) => {
  const data = await farmersService.detail(getAuth(req), parseParams(idParam, req).id, { correlationId: req.correlationId, ip: req.ip });
  sendSuccess(res, data);
});

catalogRouter.get('/irrigation-requests', authenticate, requirePermission('requests:read'), async (req, res) => {
  const f = parseQuery(
    paginationSchema.extend({ status: z.string().max(32).optional(), schemeId: z.string().max(64).optional(), category: z.enum(['water', 'electricity']).optional(), stage: z.enum(['new', 'assigned_to_dm', 'dm_approved', 'sector_assigned', 'work_done', 'resolved', 'rejected']).optional(), escalated: z.enum(['true']).transform(() => true).optional(), from: isoDate, to: isoDate }),
    req,
  );
  const r = await requestsService.list(getAuth(req), f);
  sendSuccess(res, r.data, r.meta);
});
catalogRouter.get('/irrigation-requests/:id', authenticate, requirePermission('requests:read'), async (req, res) => {
  sendSuccess(res, await requestsService.detail(getAuth(req), parseParams(idParam, req).id));
});

catalogRouter.post('/irrigation-requests/:id/decision', authenticate, requirePermission('requests:review'), validateBody(decisionSchema), async (req, res) => {
  const result = await requestReviewsService.decide(getAuth(req), parseParams(idParam, req).id, req.body, { ip: req.ip, correlationId: req.correlationId });
  sendSuccess(res, result);
});

catalogRouter.post('/irrigation-requests/:id/workflow', authenticate, requirePermission('requests:read'), validateBody(workflowSchema), async (req, res) => {
  sendSuccess(res, await requestWorkflowService.step(getAuth(req), parseParams(idParam, req).id, req.body, { ip: req.ip, correlationId: req.correlationId }));
});
catalogRouter.get('/irrigation-requests/:id/assignable-dms', authenticate, requirePermission('requests:assign'), async (req, res) => {
  sendSuccess(res, await requestWorkflowService.assignableDms(getAuth(req), parseParams(idParam, req).id));
});

catalogRouter.get('/irrigation-requests/:id/assignable-officers', authenticate, requirePermission('requests:review'), async (req, res) => {
  sendSuccess(res, await requestWorkflowService.assignableOfficers(getAuth(req), parseParams(idParam, req).id));
});

catalogRouter.get('/pumps', authenticate, requirePermission('pumps:read'), async (req, res) => {
  const r = await pumpsService.list(getAuth(req), parseQuery(paginationSchema, req));
  sendSuccess(res, r.data, r.meta);
});
catalogRouter.get('/pumps/:id', authenticate, requirePermission('pumps:read'), async (req, res) => {
  sendSuccess(res, await pumpsService.detail(getAuth(req), parseParams(idParam, req).id));
});
catalogRouter.get('/pumps/:id/telemetry', authenticate, requirePermission('monitoring:read'), async (req, res) => {
  const { limit } = parseQuery(z.object({ limit: z.coerce.number().int().min(1).max(500).default(100) }), req);
  sendSuccess(res, await pumpsService.telemetry(getAuth(req), parseParams(idParam, req).id, limit));
});

catalogRouter.get('/water-audits', authenticate, requirePermission('water_audits:read'), async (req, res) => {
  const f = parseQuery(paginationSchema.extend({ schemeId: z.string().max(64).optional() }), req);
  const r = await waterAuditService.list(getAuth(req), f);
  sendSuccess(res, r.data, r.meta);
});

catalogRouter.get('/audit-logs', authenticate, requirePermission('audit_logs:read'), async (req, res) => {
  const f = parseQuery(
    paginationSchema.extend({ action: z.string().max(64).optional(), actorUserId: z.string().max(64).optional(), from: isoDate, to: isoDate }),
    req,
  );
  const r = await auditLogsService.list(getAuth(req), f);
  sendSuccess(res, r.data, r.meta);
});

catalogRouter.get('/authorities', authenticate, requirePermission('authorities:read'), async (req, res) => {
  const r = await authoritiesService.list(getAuth(req), parseQuery(paginationSchema, req));
  sendSuccess(res, r.data, r.meta);
});
catalogRouter.post('/authorities', authenticate, requirePermission('authorities:create'), validateBody(createAuthoritySchema), async (req, res) => {
  sendSuccess(res, await authoritiesService.create(getAuth(req), req.body), undefined, 201);
});
catalogRouter.post('/authorities/:id/invite', authenticate, requirePermission('authorities:create'), async (req, res) => {
  sendSuccess(res, await authoritiesService.resendInvitation(getAuth(req), parseParams(idParam, req).id));
});
catalogRouter.patch('/authorities/:id/active', authenticate, requirePermission('authorities:create'), validateBody(activeSchema), async (req, res) => {
  sendSuccess(res, await authoritiesService.setActive(getAuth(req), parseParams(idParam, req).id, req.body.isActive));
});

catalogRouter.get('/escalations', authenticate, requirePermission('escalations:read'), async (req, res) => {
  const r = await escalationService.list(getAuth(req), parseQuery(paginationSchema, req));
  sendSuccess(res, r.data, r.meta);
});

const reportFilters = z.object({ from: isoDate, to: isoDate, schemeId: z.string().max(64).optional() });
catalogRouter.get('/reports/summary', authenticate, requirePermission('reports:read'), async (req, res) => {
  sendSuccess(res, await reportsService.summary(getAuth(req), parseQuery(reportFilters, req)));
});
catalogRouter.get('/reports/requests.csv', authenticate, requirePermission('reports:read'), async (req, res) => {
  const csv = await reportsService.requestsCsv(getAuth(req), parseQuery(reportFilters, req), { correlationId: req.correlationId });
  res.type('text/csv').set('Content-Disposition', 'attachment; filename="irrigation-requests.csv"').send(csv);
});

const schemeParam = z.object({ id: z.string().min(1).max(64) });
const dayQuery = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });
catalogRouter.get('/water-allocation/schemes/:id', authenticate, requirePermission('reports:read'), async (req, res) => {
  sendSuccess(res, await waterAllocationService.forScheme(getAuth(req), parseParams(schemeParam, req).id, parseQuery(z.object({ from: isoDate, to: isoDate }), req)));
});
catalogRouter.get('/scheduler/schemes/:id/proposal', authenticate, requirePermission('schedules:read'), async (req, res) => {
  sendSuccess(res, await schedulerService.propose(getAuth(req), parseParams(schemeParam, req).id, parseQuery(dayQuery, req).date));
});
catalogRouter.get('/scheduler/schemes/:id/schedule', authenticate, requirePermission('schedules:read'), async (req, res) => {
  sendSuccess(res, await schedulerService.list(getAuth(req), parseParams(schemeParam, req).id, parseQuery(dayQuery, req).date));
});
catalogRouter.post('/scheduler/schemes/:id/schedule', authenticate, requirePermission('schedules:write'), validateBody(dayQuery), async (req, res) => {
  sendSuccess(res, await schedulerService.save(getAuth(req), parseParams(schemeParam, req).id, req.body.date, { correlationId: req.correlationId, ip: req.ip }), undefined, 201);
});
