// Test harness: a Fastify instance with the real API plugin over a throwaway SQLite DB.
// DATA_DIR must be set before db.js is imported (it opens the DB at import time), so
// every import of app code here is dynamic. `node --test` runs each file in its own
// process, so each test file gets its own fresh database.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smashdash-test-'));
process.env.DATA_DIR = dataDir;
delete process.env.CHECK_INTERVAL_MS;
delete process.env.ADMIN_USERNAME;
delete process.env.ADMIN_PASSWORD;

const { default: Fastify } = await import('fastify');
const { default: cookie } = await import('@fastify/cookie');
const { default: api } = await import('../src/api.js');
export const { default: db } = await import('../src/db.js');

// Drop the seeded sample layout: its items point at LAN/internet hosts the monitor would ping.
db.prepare('DELETE FROM pages').run();

export async function buildApp() {
  const app = Fastify();
  await app.register(cookie);
  await app.register(api, { prefix: '/api' });
  await app.ready();
  return app;
}

export async function login(app, username = 'admin', password = 'admin') {
  const res = await app.inject({ method: 'POST', url: '/api/login', payload: { username, password } });
  if (res.statusCode !== 200) throw new Error(`login failed: ${res.statusCode} ${res.body}`);
  const c = res.cookies.find(c => c.name === 'sd_session');
  return { cookie: `sd_session=${c.value}` };
}

// Inject with the session cookie attached.
export function as(app, auth) {
  return (method, url, payload) => app.inject({ method, url, payload, headers: { cookie: auth.cookie } });
}

// A page + section to hang items off.
export async function makeSection(req) {
  const page = (await req('POST', '/api/pages', { name: 'Test page' })).json();
  return (await req('POST', '/api/sections', { page_id: page.id, title: 'Test section' })).json();
}

export function cleanup() {
  try { db.close(); } catch {}
  try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
}
