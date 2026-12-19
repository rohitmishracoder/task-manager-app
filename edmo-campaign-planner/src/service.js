import { randomUUID } from 'node:crypto';
import { AUDIENCES, CHANNELS, EVENT_TYPES } from './channels.js';
import { assetLabel, fieldSpecs, normalizeContent } from './content.js';
import { checkAsset } from './checks.js';
import { HttpError } from './errors.js';
import { estimate, recommend } from './recommend.js';

// Business rules live here so the HTTP layer stays thin. Every function takes ctx = { store, generator, user }.
const now = () => new Date().toISOString();
const money = (n) => Math.round(n * 100) / 100;

function audit({ store, user }, action, planId, detail = {}) {
  store.data.audit.push({ id: randomUUID(), at: now(), userId: user.id, userEmail: user.email, role: user.role, action, planId, detail });
}

function findPlan(store, id) {
  const plan = store.data.plans.find((p) => p.id === id);
  if (!plan) throw new HttpError(404, 'Campaign plan not found');
  return plan;
}
function findAsset(store, id) {
  const asset = store.data.assets.find((a) => a.id === id);
  if (!asset) throw new HttpError(404, 'Asset not found');
  return asset;
}
const planAssets = (store, planId) => store.data.assets.filter((a) => a.planId === planId);

function notLaunched(plan) {
  if (plan.status === 'launched') throw new HttpError(409, 'This plan is already launched and can no longer be changed');
}

// ---------- brief ----------
export function validateBrief(b = {}) {
  const errors = [];
  const str = (k, label, max = 120) => {
    const v = typeof b[k] === 'string' ? b[k].trim() : '';
    if (!v) errors.push(`${label} is required`);
    else if (v.length > max) errors.push(`${label} must be ${max} characters or fewer`);
    return v;
  };
  const eventType = str('eventType', 'Event type');
  if (eventType && !EVENT_TYPES.includes(eventType)) errors.push(`Event type must be one of: ${EVENT_TYPES.join(', ')}`);
  const audience = str('audience', 'Audience');
  if (audience && !AUDIENCES.includes(audience)) errors.push(`Audience must be one of: ${AUDIENCES.join(', ')}`);
  const program = str('program', 'Program', 80);
  const title = str('title', 'Title', 100);
  const date = typeof b.date === 'string' ? b.date : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) errors.push('Date must look like 2027-01-14');
  const time = typeof b.time === 'string' ? b.time : '';
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) errors.push('Time must look like 18:00');
  const goal = Number(b.goal);
  if (!Number.isInteger(goal) || goal < 1 || goal > 100000) errors.push('Registration goal must be a whole number from 1 to 100,000');
  const budget = Number(b.budget);
  if (!Number.isInteger(budget) || budget < 0 || budget > 1000000) errors.push('Paid budget must be a whole dollar amount from 0 to 1,000,000');
  if (errors.length) throw new HttpError(400, errors[0], { errors });
  return { eventType, audience, program, title, date, time, goal, budget };
}

// ---------- presenting ----------
export const presentAsset = (a) => ({
  ...a,
  label: assetLabel(a.type, a.channel),
  limits: fieldSpecs(a.type, a.channel),
  issues: checkAsset(a),
});

function launchBlockers(store, plan) {
  if (plan.status === 'launched') return ['This plan is already launched'];
  const out = [];
  const assets = planAssets(store, plan.id);
  if (plan.status !== 'approved') out.push('Approve the plan first');
  for (const o of plan.options.filter((x) => x.selected)) {
    if (!assets.some((a) => a.type === 'ad_copy' && a.optionId === o.id)) out.push(`Missing ad copy for ${CHANNELS[o.channel].label}`);
  }
  if (!assets.some((a) => a.type === 'landing_page')) out.push('Missing landing page');
  if (!assets.some((a) => a.type === 'form')) out.push('Missing registration form');
  for (const a of assets) {
    const label = assetLabel(a.type, a.channel);
    if (a.status !== 'approved') out.push(`${label} is not approved`);
    else if (checkAsset(a).length) out.push(`${label} fails its checks`);
  }
  return out;
}

export function getPlan(ctx, id) {
  const { store } = ctx;
  const plan = findPlan(store, id);
  const selected = plan.options.filter((o) => o.selected);
  const selectedBudget = money(selected.reduce((s, o) => s + o.budget, 0));
  return {
    ...plan,
    totals: {
      selectedBudget,
      budget: plan.brief.budget,
      overBudget: selectedBudget > plan.brief.budget,
      estimatedRegistrations: selected.reduce((s, o) => s + o.estRegistrations, 0),
      goal: plan.brief.goal,
    },
    assets: planAssets(store, id).map(presentAsset),
    launchBlockers: plan.status === 'launched' ? [] : launchBlockers(store, plan),
  };
}

export const listPlans = ({ store }) =>
  store.data.plans
    .map((p) => ({ id: p.id, status: p.status, brief: p.brief, createdAt: p.createdAt }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

export const listAudit = ({ store }, planId) =>
  store.data.audit.filter((e) => !planId || e.planId === planId).slice().reverse();

// ---------- plan ----------
export function createPlan(ctx, input) {
  const brief = validateBrief(input);
  const plan = { id: randomUUID(), status: 'draft', brief, options: recommend(brief), createdBy: ctx.user.id, createdAt: now(), updatedAt: now() };
  ctx.store.data.plans.push(plan);
  audit(ctx, 'plan_created', plan.id, { title: brief.title, budget: brief.budget, goal: brief.goal });
  ctx.store.save();
  return plan.id;
}

export function updateOption(ctx, planId, optionId, patch = {}) {
  const plan = findPlan(ctx.store, planId);
  if (plan.status !== 'draft') throw new HttpError(409, 'The plan is approved. Budgets and selections are locked');
  const option = plan.options.find((o) => o.id === optionId);
  if (!option) throw new HttpError(404, 'Campaign option not found');
  const before = { budget: option.budget, selected: option.selected };
  if (patch.budget !== undefined) {
    const budget = Number(patch.budget);
    if (!Number.isFinite(budget) || budget < 0 || budget > 1000000) throw new HttpError(400, 'Budget must be a number from 0 to 1,000,000');
    option.budget = money(budget);
    option.estRegistrations = estimate(option.budget, option.cpr);
  }
  if (patch.selected !== undefined) option.selected = Boolean(patch.selected);
  plan.updatedAt = now();
  audit(ctx, 'option_edited', planId, { channel: option.channel, before, after: { budget: option.budget, selected: option.selected } });
  ctx.store.save();
  return planId;
}

export function approvePlan(ctx, planId) {
  const plan = findPlan(ctx.store, planId);
  if (plan.status !== 'draft') throw new HttpError(409, 'This plan is already approved');
  const selected = plan.options.filter((o) => o.selected);
  if (!selected.length) throw new HttpError(422, 'Select at least one campaign option before approving');
  const total = money(selected.reduce((s, o) => s + o.budget, 0));
  if (total > plan.brief.budget) {
    throw new HttpError(422, `Selected budget ($${total}) is over the paid budget ($${plan.brief.budget})`);
  }
  plan.status = 'approved';
  plan.approvedBy = ctx.user.id;
  plan.approvedAt = now();
  audit(ctx, 'plan_approved', planId, { channels: selected.map((o) => o.channel), total });
  ctx.store.save();
  return planId;
}

// ---------- assets ----------
async function build(ctx, plan, type, option, variant) {
  const { generator } = ctx;
  const out =
    type === 'ad_copy' ? await generator.adCopy(plan.brief, option, variant)
    : type === 'landing_page' ? await generator.landingPage(plan.brief, variant)
    : await generator.form(plan.brief);
  return { content: normalizeContent(type, option?.channel, out.content), source: out.source };
}

export async function generateDrafts(ctx, planId) {
  const { store } = ctx;
  const plan = findPlan(store, planId);
  if (plan.status === 'draft') throw new HttpError(409, 'Approve the plan before generating drafts');
  if (planAssets(store, planId).length) throw new HttpError(409, 'Drafts were already generated for this plan');
  const specs = [
    ...plan.options.filter((o) => o.selected).map((o) => ({ type: 'ad_copy', option: o })),
    { type: 'landing_page' },
    { type: 'form' },
  ];
  for (const { type, option } of specs) {
    const { content, source } = await build(ctx, plan, type, option, 0);
    store.data.assets.push({
      id: randomUUID(), planId, type, optionId: option?.id, channel: option?.channel, content,
      status: 'draft', version: 1, generator: source, createdAt: now(), updatedAt: now(),
    });
  }
  audit(ctx, 'drafts_generated', planId, { count: specs.length });
  store.save();
  return planId;
}

export function editAsset(ctx, assetId, content) {
  const asset = findAsset(ctx.store, assetId);
  notLaunched(findPlan(ctx.store, asset.planId));
  const wasApproved = asset.status === 'approved';
  asset.content = normalizeContent(asset.type, asset.channel, content);
  asset.status = 'draft'; // any edit sends the asset back to review
  delete asset.approvedBy;
  delete asset.approvedAt;
  asset.updatedAt = now();
  audit(ctx, 'asset_edited', asset.planId, { assetId, asset: assetLabel(asset.type, asset.channel), wasApproved });
  ctx.store.save();
  return asset.planId;
}

export async function regenerateAsset(ctx, assetId) {
  const { store } = ctx;
  const asset = findAsset(store, assetId);
  const plan = findPlan(store, asset.planId);
  notLaunched(plan);
  const option = plan.options.find((o) => o.id === asset.optionId);
  const { content, source } = await build(ctx, plan, asset.type, option, asset.version);
  Object.assign(asset, { content, generator: source, status: 'draft', version: asset.version + 1, updatedAt: now() });
  delete asset.approvedBy;
  delete asset.approvedAt;
  audit(ctx, 'asset_regenerated', asset.planId, { assetId, asset: assetLabel(asset.type, asset.channel), version: asset.version });
  store.save();
  return asset.planId;
}

export function approveAsset(ctx, assetId) {
  const { store } = ctx;
  const asset = findAsset(store, assetId);
  notLaunched(findPlan(store, asset.planId));
  const issues = checkAsset(asset);
  if (issues.length) {
    audit(ctx, 'approval_blocked', asset.planId, { assetId, asset: assetLabel(asset.type, asset.channel), codes: issues.map((i) => i.code) });
    store.save();
    throw new HttpError(422, 'Fix the highlighted problems before approving', { issues });
  }
  asset.status = 'approved';
  asset.approvedBy = ctx.user.id;
  asset.approvedAt = now();
  audit(ctx, 'asset_approved', asset.planId, { assetId, asset: assetLabel(asset.type, asset.channel), version: asset.version });
  store.save();
  return asset.planId;
}

// ---------- launch ----------
export function launch(ctx, planId, { confirm } = {}) {
  const { store } = ctx;
  const plan = findPlan(store, planId);
  if (confirm !== true) throw new HttpError(400, 'Launch needs explicit confirmation ({ "confirm": true })');
  const blockers = launchBlockers(store, plan);
  if (blockers.length) throw new HttpError(409, 'Not ready to launch', { blockers });

  const slug = plan.brief.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'event';
  const landingUrl = `https://connected.example.edu/events/${slug}`;
  plan.launch = {
    at: now(),
    by: ctx.user.id,
    landingUrl,
    formUrl: `${landingUrl}/register`,
    live: plan.options.filter((o) => o.selected).map((o) => ({
      channel: o.channel, label: o.label, budget: o.budget, estRegistrations: o.estRegistrations,
      url: `https://ads.example.edu/${o.channel}/${plan.id.slice(0, 8)}`, status: 'live',
    })),
  };
  plan.status = 'launched';
  audit(ctx, 'launched', planId, { channels: plan.launch.live.map((l) => l.channel), simulated: true });
  store.save();
  return planId;
}
