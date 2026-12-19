import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store } from '../src/store.js';
import { approveAll, boot, BRIEF, planWithDrafts } from './helpers.js';

test('recommendations: 4-6 options, estimate = floor(budget / CPR), budgets add up', async (t) => {
  const app = await boot(); t.after(app.close);
  const token = await app.marketing();
  const { status, body: plan } = await app.call(token, 'POST', '/plans', BRIEF);
  assert.equal(status, 201);
  assert.ok(plan.options.length >= 4 && plan.options.length <= 6);
  for (const o of plan.options) assert.equal(o.estRegistrations, Math.floor(o.budget / o.cpr));
  assert.equal(plan.totals.selectedBudget, BRIEF.budget);
  assert.equal(plan.totals.estimatedRegistrations, plan.options.reduce((s, o) => s + o.estRegistrations, 0));
});

test('role access: advisors get 403 on every planner route, anonymous users get 401', async (t) => {
  const app = await boot(); t.after(app.close);
  const marketing = await app.marketing();
  const advisor = await app.advisor();
  const { body: plan } = await app.call(marketing, 'POST', '/plans', BRIEF);
  const routes = [
    ['GET', '/plans'], ['POST', '/plans', BRIEF], ['GET', `/plans/${plan.id}`],
    ['PATCH', `/plans/${plan.id}/options/${plan.options[0].id}`, { budget: 1 }],
    ['POST', `/plans/${plan.id}/approve`], ['POST', `/plans/${plan.id}/drafts`],
    ['POST', `/plans/${plan.id}/launch`, { confirm: true }], ['PUT', '/assets/x', { content: {} }],
    ['POST', '/assets/x/approve'], ['POST', '/assets/x/regenerate'], ['GET', '/audit'], ['GET', '/meta'],
  ];
  for (const [method, path, body] of routes) {
    assert.equal((await app.call(advisor, method, path, body)).status, 403, `advisor ${method} ${path}`);
    assert.equal((await app.call(null, method, path, body)).status, 401, `anonymous ${method} ${path}`);
  }
  assert.equal((await app.call(advisor, 'GET', '/me')).body.user.role, 'admissions_advisor');
});

test('plan approval gate: needs a selection and must stay within the paid budget', async (t) => {
  const app = await boot(); t.after(app.close);
  const token = await app.marketing();
  const { body: plan } = await app.call(token, 'POST', '/plans', BRIEF);

  const over = await app.call(token, 'PATCH', `/plans/${plan.id}/options/${plan.options[0].id}`, { budget: 9000 });
  assert.equal(over.status, 200);
  assert.equal((await app.call(token, 'POST', `/plans/${plan.id}/approve`)).status, 422);

  await app.call(token, 'PATCH', `/plans/${plan.id}/options/${plan.options[0].id}`, { budget: 100 });
  for (const o of plan.options) await app.call(token, 'PATCH', `/plans/${plan.id}/options/${o.id}`, { selected: false });
  assert.equal((await app.call(token, 'POST', `/plans/${plan.id}/approve`)).status, 422);

  await app.call(token, 'PATCH', `/plans/${plan.id}/options/${plan.options[0].id}`, { selected: true });
  assert.equal((await app.call(token, 'POST', `/plans/${plan.id}/approve`)).body.status, 'approved');
});

test('drafts cannot be generated before the plan is approved, and budgets lock after approval', async (t) => {
  const app = await boot(); t.after(app.close);
  const token = await app.marketing();
  const { body: plan } = await app.call(token, 'POST', '/plans', BRIEF);
  assert.equal((await app.call(token, 'POST', `/plans/${plan.id}/drafts`)).status, 409);
  await app.call(token, 'POST', `/plans/${plan.id}/approve`);
  assert.equal((await app.call(token, 'PATCH', `/plans/${plan.id}/options/${plan.options[0].id}`, { budget: 1 })).status, 409);
});

test('server blocks approving an over-limit Google headline; fixing it allows approval', async (t) => {
  const app = await boot(); t.after(app.close);
  const token = await app.marketing();
  const plan = await planWithDrafts(app, token);
  const google = plan.assets.find((a) => a.channel === 'google_search');

  const edit = await app.call(token, 'PUT', `/assets/${google.id}`, { content: { headline: 'x'.repeat(31), description: 'Join our free webinar' } });
  assert.equal(edit.status, 200); // saving a draft is allowed
  const blocked = await app.call(token, 'POST', `/assets/${google.id}/approve`);
  assert.equal(blocked.status, 422);
  assert.equal(blocked.body.issues[0].code, 'LIMIT_EXCEEDED');

  await app.call(token, 'PUT', `/assets/${google.id}`, { content: { headline: 'Free MBA webinar', description: 'Join our free webinar' } });
  assert.equal((await app.call(token, 'POST', `/assets/${google.id}/approve`)).status, 200);
});

test('server blocks promise language and forms with no consent field', async (t) => {
  const app = await boot(); t.after(app.close);
  const token = await app.marketing();
  const plan = await planWithDrafts(app, token);
  const meta = plan.assets.find((a) => a.channel === 'meta');
  const form = plan.assets.find((a) => a.type === 'form');

  await app.call(token, 'PUT', `/assets/${meta.id}`, { content: { headline: 'Guaranteed admission', primaryText: 'Join us' } });
  assert.equal((await app.call(token, 'POST', `/assets/${meta.id}/approve`)).body.issues[0].code, 'PROMISE_LANGUAGE');

  const fields = form.content.fields.filter((f) => f.type !== 'checkbox');
  await app.call(token, 'PUT', `/assets/${form.id}`, { content: { fields, consentText: form.content.consentText } });
  const res = await app.call(token, 'POST', `/assets/${form.id}/approve`);
  assert.equal(res.status, 422);
  assert.equal(res.body.issues[0].code, 'NO_EMAIL_CONSENT');
});

test('launch gate: needs every asset approved and an explicit confirmation', async (t) => {
  const app = await boot(); t.after(app.close);
  const token = await app.marketing();
  const plan = await planWithDrafts(app, token);

  const early = await app.call(token, 'POST', `/plans/${plan.id}/launch`, { confirm: true });
  assert.equal(early.status, 409);
  assert.equal(early.body.blockers.length, plan.assets.length);

  const ready = await approveAll(app, token, plan);
  assert.deepEqual(ready.launchBlockers, []);
  assert.equal((await app.call(token, 'POST', `/plans/${plan.id}/launch`, {})).status, 400);

  const launched = await app.call(token, 'POST', `/plans/${plan.id}/launch`, { confirm: true });
  assert.equal(launched.status, 200);
  assert.equal(launched.body.status, 'launched');
  assert.equal(launched.body.launch.live.length, plan.options.length);
  assert.equal((await app.call(token, 'POST', `/plans/${plan.id}/launch`, { confirm: true })).status, 409);
});

test('editing or regenerating an approved asset sends it back to draft and blocks launch', async (t) => {
  const app = await boot(); t.after(app.close);
  const token = await app.marketing();
  const ready = await approveAll(app, token, await planWithDrafts(app, token));
  const landing = ready.assets.find((a) => a.type === 'landing_page');

  const edited = await app.call(token, 'PUT', `/assets/${landing.id}`, { content: { ...landing.content, cta: 'Join us' } });
  assert.equal(edited.body.assets.find((a) => a.id === landing.id).status, 'draft');
  assert.equal((await app.call(token, 'POST', `/plans/${ready.id}/launch`, { confirm: true })).status, 409);

  await app.call(token, 'POST', `/assets/${landing.id}/approve`);
  const regen = await app.call(token, 'POST', `/assets/${landing.id}/regenerate`);
  const after = regen.body.assets.find((a) => a.id === landing.id);
  assert.equal(after.status, 'draft');
  assert.equal(after.version, 2);
});

test('after launch the plan is frozen', async (t) => {
  const app = await boot(); t.after(app.close);
  const token = await app.marketing();
  const ready = await approveAll(app, token, await planWithDrafts(app, token));
  await app.call(token, 'POST', `/plans/${ready.id}/launch`, { confirm: true });
  assert.equal((await app.call(token, 'PUT', `/assets/${ready.assets[0].id}`, { content: ready.assets[0].content })).status, 409);
  assert.equal((await app.call(token, 'POST', `/assets/${ready.assets[0].id}/regenerate`)).status, 409);
});

test('audit log records approvals, edits and launch with user, time and action', async (t) => {
  const app = await boot(); t.after(app.close);
  const token = await app.marketing();
  const plan = await planWithDrafts(app, token);
  const ad = plan.assets.find((a) => a.type === 'ad_copy');
  await app.call(token, 'PUT', `/assets/${ad.id}`, { content: ad.content });
  const ready = await approveAll(app, token, plan);
  await app.call(token, 'POST', `/plans/${ready.id}/launch`, { confirm: true });

  const { entries } = (await app.call(token, 'GET', `/audit?planId=${plan.id}`)).body;
  const actions = new Set(entries.map((e) => e.action));
  for (const a of ['plan_approved', 'asset_edited', 'asset_approved', 'launched']) assert.ok(actions.has(a), a);
  for (const e of entries) {
    assert.equal(e.userEmail, 'maya.chen@example.edu');
    assert.ok(!Number.isNaN(Date.parse(e.at)));
  }
});

test('data survives a restart (file store)', async (t) => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'edmo-')), 'db.json');
  const app = await boot({ file });
  const token = await app.marketing();
  const { body: plan } = await app.call(token, 'POST', '/plans', BRIEF);
  app.close();

  const reloaded = new Store(file);
  assert.equal(reloaded.data.plans[0].id, plan.id);
  assert.ok(reloaded.data.audit.some((e) => e.action === 'plan_created'));
});

test('invalid briefs are rejected with a clear message', async (t) => {
  const app = await boot(); t.after(app.close);
  const token = await app.marketing();
  const bad = await app.call(token, 'POST', '/plans', { ...BRIEF, goal: -5 });
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /goal/i);
  assert.equal((await app.call(token, 'POST', '/plans', { ...BRIEF, date: 'tomorrow' })).status, 400);
});
