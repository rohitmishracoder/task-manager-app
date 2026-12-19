import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { HttpError } from './errors.js';

export const ROLES = { MARKETING: 'marketing', ADVISOR: 'admissions_advisor' };
const SESSION_MS = 12 * 60 * 60 * 1000;

const hash = (pw, salt = randomBytes(16).toString('hex')) =>
  `${salt}:${scryptSync(pw, salt, 32).toString('hex')}`;

function verify(pw, stored) {
  const [salt, h] = stored.split(':');
  const a = Buffer.from(h, 'hex');
  const b = scryptSync(pw, salt, 32);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Fictional demo users (example.edu only). */
export function seedUsers(store) {
  if (store.data.users.length) return;
  store.data.users.push(
    { id: 'u_maya', name: 'Maya Chen', email: 'maya.chen@example.edu', role: ROLES.MARKETING, passwordHash: hash('marketing123') },
    { id: 'u_sam', name: 'Sam Ortiz', email: 'sam.ortiz@example.edu', role: ROLES.ADVISOR, passwordHash: hash('advisor123') },
  );
  store.save();
}

const publicUser = ({ id, name, email, role }) => ({ id, name, email, role });

export function login(store, email, password) {
  const user = store.data.users.find((u) => u.email === String(email || '').toLowerCase());
  if (!user || !verify(String(password || ''), user.passwordHash)) {
    throw new HttpError(401, 'Wrong email or password');
  }
  const token = randomBytes(32).toString('hex');
  store.data.sessions.push({ token, userId: user.id, expiresAt: Date.now() + SESSION_MS });
  store.save();
  return { token, user: publicUser(user) };
}

export function logout(store, token) {
  store.data.sessions = store.data.sessions.filter((s) => s.token !== token);
  store.save();
}

/** Resolves the bearer token to req.user, or rejects with 401. */
export const authenticate = (store) => (req, _res, next) => {
  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  const session = store.data.sessions.find((s) => s.token === token && s.expiresAt > Date.now());
  const user = session && store.data.users.find((u) => u.id === session.userId);
  if (!user) return next(new HttpError(401, 'Sign in to continue'));
  req.user = publicUser(user);
  req.token = token;
  next();
};

export const requireRole = (...roles) => (req, _res, next) =>
  roles.includes(req.user.role)
    ? next()
    : next(new HttpError(403, 'Your role does not have access to the campaign planner'));
