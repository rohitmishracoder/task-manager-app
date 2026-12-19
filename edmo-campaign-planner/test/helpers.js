import { createApp } from '../src/app.js';
import { templateGenerator } from '../src/generators/template.js';
import { Store } from '../src/store.js';

export const BRIEF = {
  eventType: 'Webinar', program: 'Online MBA', title: 'Online MBA Info Webinar',
  date: '2027-01-14', time: '18:00', audience: 'Working professionals', goal: 200, budget: 4000,
};

/** Boots the real Express app on a random port with an in-memory (or file) store. */
export async function boot({ file = null } = {}) {
  const store = new Store(file);
  const server = await new Promise((resolve) => { const s = createApp({ store, generator: templateGenerator }).listen(0, () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}/api`;

  const call = async (token, method, path, body) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  const login = async (email, password) => (await call(null, 'POST', '/auth/login', { email, password })).body.token;

  return {
    store, call,
    marketing: () => login('maya.chen@example.edu', 'marketing123'),
    advisor: () => login('sam.ortiz@example.edu', 'advisor123'),
    close: () => { server.closeAllConnections(); server.close(); },
  };
}

/** Creates a plan, approves it and generates drafts. Returns the plan JSON. */
export async function planWithDrafts(t, token, brief = BRIEF) {
  const { body: plan } = await t.call(token, 'POST', '/plans', brief);
  await t.call(token, 'POST', `/plans/${plan.id}/approve`);
  return (await t.call(token, 'POST', `/plans/${plan.id}/drafts`)).body;
}

export async function approveAll(t, token, plan) {
  for (const a of plan.assets) await t.call(token, 'POST', `/assets/${a.id}/approve`);
  return (await t.call(token, 'GET', `/plans/${plan.id}`)).body;
}
