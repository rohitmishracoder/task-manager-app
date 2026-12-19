import { CHANNELS, LANDING_FIELDS } from './channels.js';
import { HttpError } from './errors.js';

export const FORM_FIELD_TYPES = ['text', 'email', 'tel', 'checkbox'];

export const assetLabel = (type, channel) =>
  type === 'ad_copy' ? `${CHANNELS[channel].label} ad copy` : type === 'landing_page' ? 'Landing page' : 'Registration form';

/** Per-field limits for text assets (null for the form, which has its own check). */
export const fieldSpecs = (type, channel) =>
  type === 'ad_copy' ? CHANNELS[channel].fields : type === 'landing_page' ? LANDING_FIELDS : null;

const text = (v, name, multiline = false) => {
  if (v == null) return '';
  if (typeof v !== 'string') throw new HttpError(400, `${name} must be text`);
  const s = v.replace(/\r\n/g, '\n');
  return (multiline ? s : s.replace(/\n+/g, ' ')).trim();
};
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'field';

/** Validates the *shape* of asset content (not the compliance checks) and drops unknown keys. */
export function normalizeContent(type, channel, c) {
  if (!c || typeof c !== 'object') throw new HttpError(400, 'content must be an object');

  if (type === 'ad_copy') {
    return Object.fromEntries(
      Object.entries(CHANNELS[channel].fields).map(([k, s]) => [k, text(c[k], s.label, s.multiline)]),
    );
  }
  if (type === 'landing_page') {
    const out = Object.fromEntries(Object.entries(LANDING_FIELDS).map(([k, s]) => [k, text(c[k], s.label, s.multiline)]));
    const bullets = Array.isArray(c.bullets) ? c.bullets : [];
    if (bullets.length > 8) throw new HttpError(400, 'A landing page can have at most 8 bullets');
    out.bullets = bullets.map((b) => text(b, 'Bullet')).filter(Boolean);
    return out;
  }
  if (type === 'form') {
    const raw = Array.isArray(c.fields) ? c.fields : [];
    if (raw.length > 15) throw new HttpError(400, 'A form can have at most 15 fields');
    const seen = new Set();
    const fields = raw.map((f) => {
      const label = text(f?.label, 'Field label');
      if (!label) throw new HttpError(400, 'Every form field needs a label');
      let name = /^[a-z][a-z0-9_]{0,40}$/.test(f.name || '') ? f.name : slug(label);
      const base = name;
      for (let i = 2; seen.has(name); i++) name = `${base}_${i}`;
      seen.add(name);
      return { name, label, type: FORM_FIELD_TYPES.includes(f.type) ? f.type : 'text', required: Boolean(f.required) };
    });
    return { fields, consentText: text(c.consentText, 'Consent text', true) };
  }
  throw new HttpError(400, 'Unknown asset type');
}
