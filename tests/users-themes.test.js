import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp, login, as, cleanup } from './helpers.js';

let app, req;
before(async () => {
  app = await buildApp();
  req = as(app, await login(app));
});
after(async () => { await app.close(); cleanup(); });

// ---- users ----

test('renaming a user to a taken username returns 409, not 500', async () => {
  await req('POST', '/api/users', { username: 'alice', password: 'pw' });
  const bob = (await req('POST', '/api/users', { username: 'bob', password: 'pw' })).json();
  const res = await req('PUT', `/api/users/${bob.id}`, { username: 'alice' });
  assert.equal(res.statusCode, 409);
});

test('saving a user under their own username is not a conflict', async () => {
  const u = (await req('POST', '/api/users', { username: 'carol', password: 'pw' })).json();
  const res = await req('PUT', `/api/users/${u.id}`, { username: 'carol', role: 'viewer' });
  assert.equal(res.statusCode, 200);
});

test('usernames are trimmed on create, so the user can log in', async () => {
  const res = await req('POST', '/api/users', { username: '  dave  ', password: 'pw' });
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().username, 'dave');
  await login(app, 'dave', 'pw'); // throws if it fails
});

test('a padded duplicate username is still a duplicate', async () => {
  await req('POST', '/api/users', { username: 'erin', password: 'pw' });
  assert.equal((await req('POST', '/api/users', { username: ' erin ', password: 'pw' })).statusCode, 409);
  const f = (await req('POST', '/api/users', { username: 'frank', password: 'pw' })).json();
  assert.equal((await req('PUT', `/api/users/${f.id}`, { username: ' erin ' })).statusCode, 409);
});

test('usernames are trimmed on rename', async () => {
  const u = (await req('POST', '/api/users', { username: 'gina', password: 'pw' })).json();
  const res = await req('PUT', `/api/users/${u.id}`, { username: '  gina2 ' });
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().username, 'gina2');
});

test('renaming a user to a blank username is rejected', async () => {
  const u = (await req('POST', '/api/users', { username: 'hank', password: 'pw' })).json();
  for (const username of ['', '   ']) {
    assert.equal((await req('PUT', `/api/users/${u.id}`, { username })).statusCode, 400);
  }
  assert.equal((await req('POST', '/api/users', { username: '   ', password: 'pw' })).statusCode, 400);
});

// ---- themes ----

const tokens = { bg: '#000000', accent: '#3b82f6' };

test('renaming a theme to a taken name returns 409, not 500', async () => {
  const t = (await req('POST', '/api/themes', { name: 'Mine', is_dark: true, tokens })).json();
  const res = await req('PUT', `/api/themes/${t.id}`, { name: 'Dark' }); // built-in
  assert.equal(res.statusCode, 409);
});

test('saving a theme under its own name is not a conflict', async () => {
  const t = (await req('POST', '/api/themes', { name: 'Mine2', is_dark: true, tokens })).json();
  const res = await req('PUT', `/api/themes/${t.id}`, { name: 'Mine2', tokens });
  assert.equal(res.statusCode, 200);
});

test('renaming a theme to a blank name is rejected', async () => {
  const t = (await req('POST', '/api/themes', { name: 'Mine3', is_dark: true, tokens })).json();
  assert.equal((await req('PUT', `/api/themes/${t.id}`, { name: '' })).statusCode, 400);
});
