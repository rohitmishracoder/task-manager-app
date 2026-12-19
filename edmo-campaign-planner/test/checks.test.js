import test from 'node:test';
import assert from 'node:assert/strict';
import { checkAsset } from '../src/checks.js';
import { templateGenerator } from '../src/generators/template.js';
import { BRIEF } from './helpers.js';

const google = (content) => ({ type: 'ad_copy', channel: 'google_search', content });
const codes = (asset) => checkAsset(asset).map((i) => i.code);

test('Google headline: 30 characters pass, 31 are blocked', () => {
  assert.deepEqual(codes(google({ headline: 'a'.repeat(30), description: 'Join our free webinar' })), []);
  const issues = checkAsset(google({ headline: 'a'.repeat(31), description: 'Join our free webinar' }));
  assert.equal(issues[0].code, 'LIMIT_EXCEEDED');
  assert.equal(issues[0].field, 'headline');
});

test('Google description: 90 characters pass, 91 are blocked', () => {
  assert.deepEqual(codes(google({ headline: 'Free webinar', description: 'a'.repeat(90) })), []);
  assert.deepEqual(codes(google({ headline: 'Free webinar', description: 'a'.repeat(91) })), ['LIMIT_EXCEEDED']);
});

test('copy that promises admission or outcomes is blocked', () => {
  const promises = [
    'Guaranteed admission to our MBA',
    'You will be admitted if you attend',
    'Get hired within 90 days',
    '100% job placement',
    'Double your salary with this degree',
    'We guarantee results',
  ];
  for (const text of promises) {
    assert.ok(codes(google({ headline: 'Free webinar', description: text })).includes('PROMISE_LANGUAGE'), text);
  }
});

test('honest copy that mentions admissions is not flagged', () => {
  const ok = 'Learn about admission requirements and meet our admissions team.';
  assert.deepEqual(codes(google({ headline: 'Free webinar', description: ok })), []);
});

test('promise language is caught in landing page bullets and form text too', () => {
  const landing = { type: 'landing_page', content: { headline: 'Hi', subheadline: 'Sub', body: 'Body', cta: 'Go', bullets: ['A guaranteed job'] } };
  assert.ok(codes(landing).includes('PROMISE_LANGUAGE'));
  const form = { type: 'form', content: { fields: [{ name: 'email_consent', label: 'We guarantee admission', type: 'checkbox', required: false }], consentText: 'ok' } };
  assert.ok(codes(form).includes('PROMISE_LANGUAGE'));
});

test('form without an email-consent checkbox is blocked', async () => {
  const { content } = await templateGenerator.form(BRIEF);
  const noConsent = { type: 'form', content: { ...content, fields: content.fields.filter((f) => f.name !== 'email_consent') } };
  assert.deepEqual(codes({ type: 'form', content }), []);
  assert.deepEqual(codes(noConsent), ['NO_EMAIL_CONSENT']);
});

test('template copy passes every check for all channels, variants and very long titles', async () => {
  const long = { ...BRIEF, title: 'T'.repeat(95), program: 'Master of Science in Applied Data Analytics and Leadership' };
  for (const brief of [BRIEF, long]) {
    for (const channel of ['meta', 'linkedin', 'google_search', 'retargeting', 'email', 'organic']) {
      for (let variant = 0; variant < 6; variant++) {
        const { content } = await templateGenerator.adCopy(brief, { channel }, variant);
        assert.deepEqual(checkAsset({ type: 'ad_copy', channel, content }), [], `${channel} v${variant}`);
      }
    }
    for (let variant = 0; variant < 3; variant++) {
      const { content } = await templateGenerator.landingPage(brief, variant);
      assert.deepEqual(checkAsset({ type: 'landing_page', content }), []);
    }
  }
});
