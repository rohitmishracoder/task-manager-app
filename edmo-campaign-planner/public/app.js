(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const usd = (n) => '$' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const stamp = (iso) => new Date(iso).toLocaleString();
  const ROLE = { marketing: 'Marketing', admissions_advisor: 'Admissions advisor' };
  const FIELD_TYPES = ['text', 'email', 'tel', 'checkbox'];

  const state = { token: localStorage.getItem('edmo_token'), user: null, meta: null, plans: [], plan: null, view: 'brief', audit: [], confirmLaunch: false };
  const root = $('#app');

  // ---------- plumbing ----------
  async function api(path, { method = 'GET', body } = {}) {
    const res = await fetch('/api' + path, {
      method,
      headers: { 'content-type': 'application/json', ...(state.token ? { authorization: 'Bearer ' + state.token } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || res.statusText), { status: res.status, data });
    return data;
  }
  function toast(msg, kind = 'info') {
    const t = $('#toast');
    t.textContent = msg;
    t.className = 'toast show ' + kind;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => (t.className = 'toast'), 4500);
  }
  const run = (fn) => fn().catch((e) => { if (e.status === 401 && state.user) return signOut(); toast(e.message, 'error'); });

  // ---------- views ----------
  function loginView() {
    return `<div class="login"><div><h1>EDMO 360 Campaign Planner</h1><p class="muted">Connected University (fictional demo)</p></div>
      <form class="card" data-form="login">
        <label>Email<input name="email" type="email" required autocomplete="username"></label>
        <label>Password<input name="password" type="password" required autocomplete="current-password"></label>
        <button class="btn">Sign in</button>
        <p class="muted">Demo accounts: <button type="button" class="link" data-act="fill" data-email="maya.chen@example.edu" data-pw="marketing123">Marketing</button>
        · <button type="button" class="link" data-act="fill" data-email="sam.ortiz@example.edu" data-pw="advisor123">Admissions advisor</button></p>
      </form></div>`;
  }

  function shell(inner) {
    const p = state.plan;
    const steps = [['brief', 'Brief', true], ['plan', 'Plan', !!p], ['drafts', 'Drafts', !!p && p.status !== 'draft'], ['launch', 'Launch', !!p && p.status !== 'draft'], ['audit', 'Audit log', true]];
    return `<header class="top">
      <div class="brand"><span class="mark">E</span><div><b>EDMO 360</b><small>Campaign Planner · Connected University</small></div></div>
      <nav>${steps.map(([k, l, on]) => `<button class="step ${state.view === k ? 'active' : ''}" data-act="nav" data-view="${k}" ${on ? '' : 'disabled'}>${l}</button>`).join('')}</nav>
      <div class="user">${esc(state.user.name)} <span class="pill">${ROLE[state.user.role]}</span><button class="link" data-act="logout">Sign out</button></div>
    </header><main>${inner}</main>`;
  }

  const noAccessView = () => `<main><section class="card"><h2>The campaign planner is for the Marketing team</h2>
    <p class="muted" style="margin-top:8px">Your role (${ROLE[state.user.role]}) does not include planner access, and the server enforces this on every request.</p></section></main>`;

  function briefView() {
    const m = state.meta;
    const opts = (list) => list.map((x) => `<option>${esc(x)}</option>`).join('');
    return `<div class="cols">
      <form class="card" data-form="brief"><h2>New campaign brief</h2>
        <div class="form-grid">
          <label>Event type<select name="eventType">${opts(m.eventTypes)}</select></label>
          <label>Program<input name="program" value="Online MBA" required maxlength="80"></label>
          <label class="wide">Event title<input name="title" value="Online MBA Info Webinar" required maxlength="100"></label>
          <label>Date<input name="date" type="date" required></label>
          <label>Time<input name="time" type="time" value="18:00" required></label>
          <label class="wide">Audience<select name="audience">${opts(m.audiences)}</select></label>
          <label>Registration goal<input name="goal" type="number" min="1" step="1" value="200" required></label>
          <label>Paid budget (USD)<input name="budget" type="number" min="0" step="50" value="4000" required></label>
        </div>
        <div class="row" style="margin-top:16px"><button class="btn">Recommend campaigns</button></div>
      </form>
      <section class="card"><h2>Your campaign plans</h2>
        ${state.plans.length ? state.plans.map((p) => `<button class="plan-item" data-act="open" data-id="${p.id}"><b>${esc(p.brief.title)}</b>
          <small>${esc(p.brief.eventType)} · ${p.brief.date} · <span class="badge ${p.status}">${p.status}</span></small></button>`).join('')
          : '<p class="muted" style="margin-top:8px">No plans yet. Fill in the brief to get your first set of recommendations.</p>'}
      </section></div>`;
  }

  function planHead(p) {
    return `<section class="head"><h1>${esc(p.brief.title)}</h1>
      <p>${esc(p.brief.eventType)} for ${esc(p.brief.program)} · ${p.brief.date} at ${p.brief.time} · ${esc(p.brief.audience)} <span class="badge ${p.status}">${p.status}</span></p></section>`;
  }

  function optionCard(o, locked) {
    return `<article class="card opt ${o.selected ? '' : 'off'}">
      <input type="checkbox" data-opt="${o.id}" ${o.selected ? 'checked' : ''} ${locked ? 'disabled' : ''} aria-label="Include ${esc(o.label)}">
      <div><h3>${esc(o.label)}</h3><p>${esc(o.audience)}</p><p class="reason">${esc(o.reason)}</p>
        <p class="est">${usd(o.cpr)} per registration · about <b>${o.estRegistrations}</b> registrations</p></div>
      <label class="budget">Budget (USD)<input type="number" min="0" step="10" value="${o.budget}" data-opt-budget="${o.id}" ${locked ? 'disabled' : ''}></label></article>`;
  }

  function planView() {
    const p = state.plan, t = p.totals, locked = p.status !== 'draft';
    const pct = Math.min(100, Math.round((t.estimatedRegistrations / t.goal) * 100));
    const action = p.status === 'draft'
      ? `<button class="btn" data-act="approve-plan" ${t.overBudget || !p.options.some((o) => o.selected) ? 'disabled' : ''}>Approve plan</button>`
      : p.assets.length ? '<button class="btn" data-act="nav" data-view="drafts">Review drafts</button>'
      : '<button class="btn" data-act="gen-drafts">Generate drafts</button>';
    return `${planHead(p)}<div class="options">${p.options.map((o) => optionCard(o, locked)).join('')}</div>
      <section class="card"><div class="stats">
        <div><span class="muted">Selected budget</span><br><b class="${t.overBudget ? 'over' : ''}">${usd(t.selectedBudget)}</b> of ${usd(t.budget)}
          ${t.overBudget ? '<p class="over">Over the paid budget. Lower a budget to approve.</p>' : ''}</div>
        <div><span class="muted">Estimated registrations</span><br><b>${t.estimatedRegistrations}</b> of ${t.goal} goal (${Math.round((t.estimatedRegistrations / t.goal) * 100)}%)
          <div class="meter ${pct < 100 ? 'short' : ''}"><i style="width:${pct}%"></i></div></div></div>
        <div class="row spread" style="margin-top:12px"><span class="muted">${locked ? 'Plan approved. Budgets are locked.' : 'Choose options, adjust budgets, then approve.'}</span>${action}</div></section>`;
  }

  function assetCard(a) {
    const locked = state.plan.status === 'launched';
    let editor = '';
    if (a.type === 'form') {
      editor = `<div class="frows">${a.content.fields.map(fieldRow).join('')}</div>
        <div><button class="link" data-act="add-field" ${locked ? 'disabled' : ''}>Add a field</button></div>
        <label>Consent text<textarea data-field="consentText" rows="2" ${locked ? 'disabled' : ''}>${esc(a.content.consentText)}</textarea></label>`;
    } else {
      editor = Object.entries(a.limits).map(([k, s]) => textField(k, s, a.content[k], locked)).join('');
      if (a.type === 'landing_page') {
        editor += `<label>Bullets (one per line)<textarea data-field="bullets" rows="3" ${locked ? 'disabled' : ''}>${esc(a.content.bullets.join('\n'))}</textarea></label>`;
      }
    }
    return `<article class="card asset" data-asset="${a.id}">
      <header><h3>${esc(a.label)}</h3><span class="badge ${a.status}">${a.status}</span><small>${esc(a.generator)} · v${a.version}</small></header>
      ${editor}
      ${a.issues.length ? `<ul class="issues">${a.issues.map((i) => `<li>${esc(i.message)}</li>`).join('')}</ul>` : ''}
      <div class="row"><button class="btn secondary" data-act="save-asset" ${locked ? 'disabled' : ''}>Save edits</button>
        <button class="btn" data-act="approve-asset" ${locked || a.status === 'approved' ? 'disabled' : ''}>Approve</button>
        <button class="btn secondary" data-act="regen-asset" ${locked ? 'disabled' : ''}>Regenerate</button></div></article>`;
  }
  const textField = (key, spec, value, locked) => `<label>${esc(spec.label)}
    <${spec.multiline ? 'textarea rows="3"' : 'input'} data-field="${key}" data-max="${spec.max}" ${spec.multiline ? '' : `value="${esc(value)}"`} ${locked ? 'disabled' : ''}>${spec.multiline ? esc(value) + '</textarea>' : ''}
    <span class="count ${value.length > spec.max ? 'bad' : ''}">${value.length}/${spec.max}</span></label>`;
  const fieldRow = (f) => `<div class="frow" data-name="${esc(f.name)}"><input class="fl" value="${esc(f.label)}" aria-label="Field label">
    <select class="ft" aria-label="Field type">${FIELD_TYPES.map((t) => `<option ${t === f.type ? 'selected' : ''}>${t}</option>`).join('')}</select>
    <label class="chk"><input type="checkbox" class="fr" ${f.required ? 'checked' : ''}> required</label><button class="icon" data-act="del-field" title="Remove field" aria-label="Remove field">✕</button></div>`;

  function draftsView() {
    const p = state.plan, done = p.assets.filter((a) => a.status === 'approved').length;
    if (!p.assets.length) {
      return `${planHead(p)}<section class="card"><h2>No drafts yet</h2><p class="muted" style="margin:8px 0 14px">Generate ad copy for each approved campaign, plus one landing page and one registration form.</p>
        <button class="btn" data-act="gen-drafts">Generate drafts</button></section>`;
    }
    return `${planHead(p)}<section class="card row spread"><span id="progress"><b>${done}</b> of ${p.assets.length} assets approved</span>
      <button class="btn" data-act="nav" data-view="launch">Continue to launch</button></section>${p.assets.map(assetCard).join('')}`;
  }

  function launchView() {
    const p = state.plan;
    if (p.status === 'launched') {
      const l = p.launch;
      return `${planHead(p)}<section class="card"><h2>Launched (simulated) ${stamp(l.at)}</h2>
        <table style="margin-top:10px"><tr><th>Campaign</th><th>Budget</th><th>Est. registrations</th><th>Status</th></tr>
        ${l.live.map((x) => `<tr><td>${esc(x.label)}<br><small class="muted">${esc(x.url)}</small></td><td>${usd(x.budget)}</td><td>${x.estRegistrations}</td><td><span class="badge live">live</span></td></tr>`).join('')}
        <tr><td>Landing page<br><small class="muted">${esc(l.landingUrl)}</small></td><td></td><td></td><td><span class="badge live">live</span></td></tr>
        <tr><td>Registration form<br><small class="muted">${esc(l.formUrl)}</small></td><td></td><td></td><td><span class="badge live">live</span></td></tr></table></section>`;
    }
    const items = p.assets.map((a) => `<li class="${a.status === 'approved' && !a.issues.length ? 'done' : ''}">${esc(a.label)}: ${a.status}</li>`).join('');
    const ready = !p.launchBlockers.length;
    return `${planHead(p)}<section class="card"><h2>Ready to launch?</h2>
      <ul class="check-list">${items || '<li>No drafts generated yet</li>'}</ul>
      ${p.launchBlockers.length ? `<p class="muted" style="margin-top:12px">Still to do: ${esc(p.launchBlockers.join('; '))}.</p>` : ''}
      <div class="row" style="margin-top:14px"><button class="btn" data-act="ask-launch" ${ready ? '' : 'disabled'}>Launch campaigns</button></div></section>
      ${state.confirmLaunch && ready ? `<section class="card confirm"><h3>Confirm launch</h3>
        <p style="margin:8px 0 14px">This starts ${p.options.filter((o) => o.selected).length} campaigns with ${usd(p.totals.selectedBudget)} of paid budget (simulated). You cannot edit the plan afterwards.</p>
        <div class="row"><button class="btn danger" data-act="confirm-launch">Yes, launch now</button><button class="btn secondary" data-act="cancel-launch">Cancel</button></div></section>` : ''}`;
  }

  function auditView() {
    return `<section class="card"><h2>Audit log</h2>${state.audit.length ? `<table style="margin-top:10px"><tr><th>Time</th><th>User</th><th>Action</th><th>Details</th></tr>
      ${state.audit.map((e) => `<tr><td>${stamp(e.at)}</td><td>${esc(e.userEmail)}</td><td>${esc(e.action.replace(/_/g, ' '))}</td><td class="muted">${esc(e.detail.asset || e.detail.title || (e.detail.channel ? e.detail.channel : '') || (e.detail.channels || []).join(', '))}</td></tr>`).join('')}</table>` : '<p class="muted">Nothing logged yet.</p>'}</section>`;
  }

  function render() {
    if (!state.user) { root.innerHTML = loginView(); return; }
    if (state.user.role !== 'marketing') { root.innerHTML = `<header class="top"><div class="brand"><span class="mark">E</span><b>EDMO 360</b></div><div class="user" style="margin-left:auto">${esc(state.user.name)} <span class="pill">${ROLE[state.user.role]}</span><button class="link" data-act="logout">Sign out</button></div></header>${noAccessView()}`; return; }
    const views = { brief: briefView, plan: () => (state.plan ? planView() : briefView()), drafts: () => (state.plan ? draftsView() : briefView()), launch: () => (state.plan ? launchView() : briefView()), audit: auditView };
    root.innerHTML = shell(views[state.view]());
  }

  // ---------- actions ----------
  const setPlan = (plan, view) => { state.plan = plan; if (view) state.view = view; state.confirmLaunch = false; render(); };
  const refreshPlans = async () => { state.plans = (await api('/plans')).plans; };
  async function bootstrap() {
    if (!state.token) return render();
    try {
      state.user = (await api('/me')).user;
      if (state.user.role === 'marketing') { state.meta = await api('/meta'); await refreshPlans(); }
    } catch { state.token = null; state.user = null; localStorage.removeItem('edmo_token'); }
    render();
  }
  function signOut() {
    api('/auth/logout', { method: 'POST' }).catch(() => {});
    localStorage.removeItem('edmo_token');
    Object.assign(state, { token: null, user: null, plan: null, view: 'brief', plans: [] });
    render();
  }

  function collect(card, asset) {
    if (asset.type === 'form') {
      return {
        fields: $$('.frow', card).map((r) => ({ name: r.dataset.name || '', label: $('.fl', r).value, type: $('.ft', r).value, required: $('.fr', r).checked })),
        consentText: $('[data-field=consentText]', card).value,
      };
    }
    const out = {};
    $$('[data-field]', card).forEach((el) => { out[el.dataset.field] = el.value; });
    if (asset.type === 'landing_page') out.bullets = (out.bullets || '').split('\n');
    return out;
  }
  const assetOf = (card) => state.plan.assets.find((a) => a.id === card.dataset.asset);

  // Replace one card (keeps unsaved edits in other cards) and refresh the progress line.
  function replaceCard(id) {
    const a = state.plan.assets.find((x) => x.id === id);
    const old = $(`[data-asset="${id}"]`);
    if (a && old) old.outerHTML = assetCard(a);
    const prog = $('#progress');
    if (prog) prog.innerHTML = `<b>${state.plan.assets.filter((x) => x.status === 'approved').length}</b> of ${state.plan.assets.length} assets approved`;
  }

  async function saveCard(card) {
    const asset = assetOf(card);
    state.plan = await api(`/assets/${asset.id}`, { method: 'PUT', body: { content: collect(card, asset) } });
    return asset.id;
  }

  const actions = {
    fill: (b) => { const f = b.closest('form'); f.elements.email.value = b.dataset.email; f.elements.password.value = b.dataset.pw; },
    logout: () => signOut(),
    nav: (b) => run(async () => {
      state.view = b.dataset.view;
      state.confirmLaunch = false;
      if (state.view === 'audit') state.audit = (await api('/audit' + (state.plan ? `?planId=${state.plan.id}` : ''))).entries;
      if (state.view === 'brief') await refreshPlans();
      if (state.plan && ['plan', 'drafts', 'launch'].includes(state.view)) state.plan = await api(`/plans/${state.plan.id}`);
      render();
    }),
    open: (b) => run(async () => {
      const plan = await api(`/plans/${b.dataset.id}`);
      setPlan(plan, plan.status === 'launched' ? 'launch' : plan.status === 'approved' ? 'drafts' : 'plan');
    }),
    'approve-plan': () => run(async () => { setPlan(await api(`/plans/${state.plan.id}/approve`, { method: 'POST' })); toast('Plan approved'); }),
    'gen-drafts': () => run(async () => { setPlan(await api(`/plans/${state.plan.id}/drafts`, { method: 'POST' }), 'drafts'); toast('Drafts generated'); }),
    'save-asset': (b) => run(async () => { const id = await saveCard(b.closest('.asset')); replaceCard(id); toast('Saved. Approve it again to include it in the launch'); }),
    'approve-asset': (b) => run(async () => {
      const card = b.closest('.asset'), id = card.dataset.asset;
      try {
        if (card.dataset.dirty) await saveCard(card);
        state.plan = await api(`/assets/${id}/approve`, { method: 'POST' });
        toast('Approved');
      } catch (e) {
        if (e.status === 422) { state.plan = await api(`/plans/${state.plan.id}`); toast(e.message, 'error'); } else throw e;
      }
      replaceCard(id);
    }),
    'regen-asset': (b) => run(async () => {
      const id = b.closest('.asset').dataset.asset;
      state.plan = await api(`/assets/${id}/regenerate`, { method: 'POST' });
      replaceCard(id);
      toast('Regenerated. It needs approval again');
    }),
    'add-field': (b) => { $('.frows', b.closest('.asset')).insertAdjacentHTML('beforeend', fieldRow({ name: '', label: 'New field', type: 'text', required: false })); b.closest('.asset').dataset.dirty = '1'; },
    'del-field': (b) => { const card = b.closest('.asset'); b.closest('.frow').remove(); card.dataset.dirty = '1'; },
    'ask-launch': () => { state.confirmLaunch = true; render(); },
    'cancel-launch': () => { state.confirmLaunch = false; render(); },
    'confirm-launch': () => run(async () => { setPlan(await api(`/plans/${state.plan.id}/launch`, { method: 'POST', body: { confirm: true } })); toast('Campaigns launched (simulated)'); }),
  };

  root.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && actions[b.dataset.act]) actions[b.dataset.act](b, e); });

  root.addEventListener('input', (e) => {
    const card = e.target.closest('.asset');
    if (!card) return;
    card.dataset.dirty = '1';
    if (e.target.dataset.max) {
      const c = e.target.closest('label').querySelector('.count');
      c.textContent = `${e.target.value.length}/${e.target.dataset.max}`;
      c.classList.toggle('bad', e.target.value.length > Number(e.target.dataset.max));
    }
  });
  root.addEventListener('change', (e) => {
    const t = e.target;
    if (t.closest('.asset')) t.closest('.asset').dataset.dirty = '1';
    const patch = t.dataset.opt ? { id: t.dataset.opt, body: { selected: t.checked } } : t.dataset.optBudget ? { id: t.dataset.optBudget, body: { budget: Number(t.value) } } : null;
    if (patch) run(async () => setPlan(await api(`/plans/${state.plan.id}/options/${patch.id}`, { method: 'PATCH', body: patch.body })));
  });

  root.addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.target, data = Object.fromEntries(new FormData(form));
    if (form.dataset.form === 'login') {
      run(async () => {
        const res = await api('/auth/login', { method: 'POST', body: data });
        state.token = res.token; localStorage.setItem('edmo_token', res.token);
        await bootstrap();
      });
    }
    if (form.dataset.form === 'brief') {
      run(async () => { setPlan(await api('/plans', { method: 'POST', body: { ...data, goal: Number(data.goal), budget: Number(data.budget) } }), 'plan'); toast('Recommendations ready'); });
    }
  });

  bootstrap();
})();
