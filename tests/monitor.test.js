import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { buildApp, login, as, makeSection, db, cleanup } from './helpers.js';

const { getIntervalMs } = await import('../src/monitor.js');

let app, req, target, hits = 0;
before(async () => {
  app = await buildApp();
  req = as(app, await login(app));
  // A slow local service: answers each health check after 300ms.
  target = http.createServer((_, res) => { hits++; setTimeout(() => res.end('ok'), 300); });
  await new Promise(r => target.listen(0, '127.0.0.1', r));
});
after(async () => {
  await req('PUT', '/api/settings', { check_interval: 0 }); // stop the timer
  await new Promise(r => target.close(r));
  await app.close();
  cleanup();
});

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

test('a new check round does not start while one is still running', async () => {
  const section = await makeSection(req);
  await req('POST', '/api/items', { section_id: section.id, name: 'Slow', url: `http://127.0.0.1:${target.address().port}/` });
  hits = 0;
  // Each settings save triggers an immediate check; two quick saves must not overlap.
  await req('PUT', '/api/settings', { check_interval: 3600 });
  await req('PUT', '/api/settings', { check_interval: 3600 });
  await sleep(600);
  assert.equal(hits, 1);
  // Once the round has finished, the next trigger checks again.
  await req('PUT', '/api/settings', { check_interval: 3600 });
  await sleep(600);
  assert.equal(hits, 2);
});

test('CHECK_INTERVAL_MS env is floored at 5s like the settings UI', () => {
  db.prepare("DELETE FROM settings WHERE key='check_interval'").run();
  const prev = process.env.CHECK_INTERVAL_MS;
  try {
    process.env.CHECK_INTERVAL_MS = '1';
    assert.equal(getIntervalMs(), 5000);
    process.env.CHECK_INTERVAL_MS = '10000';
    assert.equal(getIntervalMs(), 10000);
    process.env.CHECK_INTERVAL_MS = '0'; // 0 still means "monitoring off"
    assert.equal(getIntervalMs(), 0);
  } finally {
    if (prev === undefined) delete process.env.CHECK_INTERVAL_MS; else process.env.CHECK_INTERVAL_MS = prev;
  }
});
