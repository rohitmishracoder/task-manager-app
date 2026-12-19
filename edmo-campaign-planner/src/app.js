import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { authenticate, login, logout, requireRole, ROLES, seedUsers } from './auth.js';
import { AUDIENCES, CHANNELS, EVENT_TYPES } from './channels.js';
import { HttpError } from './errors.js';
import * as svc from './service.js';

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function createApp({ store, generator }) {
  seedUsers(store);
  const app = express();
  app.use(express.json({ limit: '100kb' }));

  const ctx = (req) => ({ store, generator, user: req.user });
  const sendPlan = (req, res, planId, status = 200) => res.status(status).json(svc.getPlan(ctx(req), planId));

  const api = express.Router();
  api.post('/auth/login', wrap((req, res) => res.json(login(store, req.body?.email, req.body?.password))));
  api.use(authenticate(store));
  api.post('/auth/logout', (req, res) => { logout(store, req.token); res.json({ ok: true }); });
  api.get('/me', (req, res) => res.json({ user: req.user }));

  // Everything below is the planner. The role gate sits on the router, so no planner route can skip it.
  const planner = express.Router();
  planner.use(requireRole(ROLES.MARKETING));
  planner.get('/meta', (_req, res) =>
    res.json({ eventTypes: EVENT_TYPES, audiences: AUDIENCES, channels: Object.fromEntries(Object.entries(CHANNELS).map(([k, c]) => [k, { label: c.label, cpr: c.cpr }])) }));
  planner.get('/plans', (req, res) => res.json({ plans: svc.listPlans(ctx(req)) }));
  planner.post('/plans', (req, res) => sendPlan(req, res, svc.createPlan(ctx(req), req.body), 201));
  planner.get('/plans/:id', (req, res) => sendPlan(req, res, req.params.id));
  planner.patch('/plans/:id/options/:optionId', (req, res) =>
    sendPlan(req, res, svc.updateOption(ctx(req), req.params.id, req.params.optionId, req.body)));
  planner.post('/plans/:id/approve', (req, res) => sendPlan(req, res, svc.approvePlan(ctx(req), req.params.id)));
  planner.post('/plans/:id/drafts', wrap(async (req, res) => sendPlan(req, res, await svc.generateDrafts(ctx(req), req.params.id), 201)));
  planner.post('/plans/:id/launch', (req, res) => sendPlan(req, res, svc.launch(ctx(req), req.params.id, req.body)));
  planner.put('/assets/:id', (req, res) => sendPlan(req, res, svc.editAsset(ctx(req), req.params.id, req.body?.content)));
  planner.post('/assets/:id/regenerate', wrap(async (req, res) => sendPlan(req, res, await svc.regenerateAsset(ctx(req), req.params.id))));
  planner.post('/assets/:id/approve', (req, res) => sendPlan(req, res, svc.approveAsset(ctx(req), req.params.id)));
  planner.get('/audit', (req, res) => res.json({ entries: svc.listAudit(ctx(req), req.query.planId) }));
  api.use(planner);

  app.use('/api', api);
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found')));
  app.use(express.static(publicDir));

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, ...err.details });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Request body is not valid JSON' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on the server' });
  });
  return app;
}
