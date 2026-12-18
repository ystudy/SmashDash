import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp, login, as, makeSection, cleanup } from './helpers.js';

let app, req, section;
before(async () => {
  app = await buildApp();
  req = as(app, await login(app));
  section = await makeSection(req);
});
after(async () => { await app.close(); cleanup(); });

const create = (fields) => req('POST', '/api/items', { section_id: section.id, name: 'Tile', ...fields });

test('item URLs: script-running schemes are rejected on create', async () => {
  for (const url of ['javascript:alert(1)', 'JavaScript:alert(1)', ' javascript:alert(1)', 'java\tscript:alert(1)',
                     'data:text/html,<script>alert(1)</script>', 'vbscript:msgbox(1)']) {
    const res = await create({ url });
    assert.equal(res.statusCode, 400, `expected 400 for ${JSON.stringify(url)}, got ${res.statusCode}`);
  }
});

test('item URLs: script-running schemes are rejected on update', async () => {
  const it = (await create({ url: 'https://example.com' })).json();
  const res = await req('PUT', `/api/items/${it.id}`, { url: 'javascript:alert(1)' });
  assert.equal(res.statusCode, 400);
  const after = (await req('GET', `/api/pages/${section.page_id}/full`)).json();
  const stored = after.sections[0].items.find(x => x.id === it.id);
  assert.equal(stored.url, 'https://example.com');
});

test('item URLs: normal links, including non-web homelab schemes and blank, are accepted', async () => {
  for (const url of ['', 'https://10.0.0.11:8006', 'http://pihole.lan/admin', 'ssh://root@10.0.0.5', 'rdp://desktop.lan', 'smb://nas/share']) {
    const res = await create({ url });
    assert.equal(res.statusCode, 200, `expected 200 for ${JSON.stringify(url)}, got ${res.statusCode} ${res.body}`);
  }
});

test('health URL must be blank or http(s)', async () => {
  assert.equal((await create({ health_url: 'javascript:alert(1)' })).statusCode, 400);
  assert.equal((await create({ health_url: 'ftp://nas.lan' })).statusCode, 400);
  assert.equal((await create({ health_url: '' })).statusCode, 200);
  assert.equal((await create({ health_url: 'https://10.0.0.11:8006' })).statusCode, 200);
});

test('appearance fields reject values that are not in the allowed set', async () => {
  const bad = [
    { width: 'md"><img src=x onerror=alert(1)>' },
    { height: 'huge' },
    { width: 'xl' },                // width/height are S/M/L only
    { icon_size: 'xxl' },
    { name_size: '"' },
    { sub_size: 'tiny' },
    { color: '#fff;background:url(x)' },
    { color: 'chartreuse' }
  ];
  for (const fields of bad) {
    assert.equal((await create(fields)).statusCode, 400, `expected 400 for ${JSON.stringify(fields)}`);
  }
  const it = (await create({})).json();
  assert.equal((await req('PUT', `/api/items/${it.id}`, { width: 'md" onmouseover="x' })).statusCode, 400);
});

test('appearance fields accept every value the UI can send', async () => {
  const good = [
    { width: 'sm', height: 'lg' }, { width: 'md', height: 'md' },
    { icon_size: 'xl', name_size: 'sm', sub_size: 'lg' },
    { color: 'default' }, { color: 'accent' }, { color: 'amber' }, { color: 'gray' },
    { color: '#a1b2c3' }, { color: '#ABC' },
    { width: null, color: null }
  ];
  for (const fields of good) {
    const res = await create(fields);
    assert.equal(res.statusCode, 200, `expected 200 for ${JSON.stringify(fields)}, got ${res.statusCode} ${res.body}`);
  }
});
