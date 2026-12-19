import { LANDING_BULLET_MAX } from './channels.js';
import { fieldSpecs } from './content.js';

/** Language that promises admission or outcomes. Deliberately conservative; reviewers can edit and re-approve. */
export const PROMISE_PATTERNS = [
  /\bguarantee[ds]?\b/i,
  /\b(admission|acceptance|placement|job|promotion|raise)\b[^.!?]{0,12}\b(is|are|will be)\s+(guaranteed|assured|certain)/i,
  /\byou(?:'ll| will) (?:be (?:admitted|accepted|hired|promoted)|get (?:in|admitted|accepted|hired|a (?:job|raise|promotion)))/i,
  /\b(?:get|gets|getting) (?:you )?(?:admitted|accepted|hired|promoted)\b/i,
  /\b100%\s*(?:admission|acceptance|placement|job|employment|success)/i,
  /\binstant(?:ly)? (?:admission|admit|acceptance)/i,
  /\b(?:land|secure) (?:your )?(?:dream )?(?:job|career)\b/i,
  /\b(?:double|triple) your (?:salary|income|pay)\b/i,
  /\bno (?:application|admission)s? (?:needed|required)\b/i,
];

function allText(asset) {
  const c = asset.content;
  if (asset.type === 'form') return [...c.fields.map((f) => [`fields.${f.name}`, f.label]), ['consentText', c.consentText]];
  const out = Object.entries(c).filter(([, v]) => typeof v === 'string');
  if (asset.type === 'landing_page') c.bullets.forEach((b, i) => out.push([`bullets.${i}`, b]));
  return out;
}

/** Returns [] when the asset may be approved. Same function runs on every approve and at launch. */
export function checkAsset(asset) {
  const issues = [];
  const add = (code, field, message) => issues.push({ code, field, message });
  const { type, channel, content } = asset;

  const specs = fieldSpecs(type, channel);
  if (specs) {
    for (const [key, spec] of Object.entries(specs)) {
      const value = content[key] ?? '';
      if (!value.trim()) add('EMPTY_FIELD', key, `${spec.label} is empty`);
      else if (value.length > spec.max) {
        add('LIMIT_EXCEEDED', key, `${spec.label} is ${value.length} characters; the limit is ${spec.max}`);
      }
    }
  }
  if (type === 'landing_page') {
    content.bullets.forEach((b, i) => {
      if (b.length > LANDING_BULLET_MAX) {
        add('LIMIT_EXCEEDED', `bullets.${i}`, `Bullet ${i + 1} is ${b.length} characters; the limit is ${LANDING_BULLET_MAX}`);
      }
    });
  }
  if (type === 'form') {
    const hasConsent = content.fields.some((f) => f.type === 'checkbox' && /consent/i.test(f.name));
    if (!hasConsent) add('NO_EMAIL_CONSENT', 'fields', 'Add an email-consent checkbox before approving this form');
    if (!content.consentText) add('EMPTY_FIELD', 'consentText', 'Consent text is empty');
  }
  for (const [field, value] of allText(asset)) {
    const hit = PROMISE_PATTERNS.map((p) => value.match(p)).find(Boolean);
    if (hit) add('PROMISE_LANGUAGE', field, `Promises an outcome ("${hit[0]}"). Remove claims about admission, jobs or results`);
  }
  return issues;
}
