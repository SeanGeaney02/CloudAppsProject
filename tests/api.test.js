const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cad-test-'));

process.env.DATA_DIR = dir;
process.env.SESSION_SECRET = 'test-only-secret-with-at-least-32-characters';

const app = require('../src/server');

let server, base;
let cookie;

test.before(async () => {
  server = app.listen(0, '127.0.0.1');

  await new Promise(resolve => server.once('listening', resolve));

  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await new Promise(resolve => server.close(resolve));
  require('../src/db').close();
});

async function request(route, method = 'GET', body, sendCookie = true) {
  const headers = { 'Content-Type': 'application/json' };

  if (sendCookie && cookie) {
    headers.Cookie = cookie;
  }

  const response = await fetch(base + route, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });

  const text = await response.text();
  const data = text ? JSON.parse(text) : null;

  return {
    status: response.status,
    data,
    headers: response.headers
  };
}

test('health endpoint responds', async () =>
  assert.equal((await request('/api/health')).status, 200)
);

test('unauthenticated tasks rejected', async () =>
  assert.equal(
    (await request('/api/tasks', 'GET', undefined, false)).status,
    401
  )
);

test('register and create/read/update/delete task', async () => {
  const reg = await request('/api/auth/register', 'POST', {
    username: 'Test User',
    email: 'test@example.com',
    password: 'testing123'
  });

  assert.equal(reg.status, 201);

  cookie = reg.headers.get('set-cookie').split(';')[0];

  const created = await request('/api/tasks', 'POST', {
    title: 'Coursework',
    description: 'Finish report',
    checklist: 'Code\nTest'
  });

  assert.equal(created.status, 201);

  const id = created.data.task.id;

  assert.equal(created.data.task.checklist.length, 2);

  assert.equal(
    (await request('/api/tasks')).data.tasks.length,
    1
  );

  assert.equal(
    (await request(`/api/tasks/${id}`, 'PUT', {
      title: 'CAD Coursework',
      description: 'Done',
      checklist: 'Test'
    })).status,
    200
  );

  assert.equal(
    (await request(`/api/tasks/${id}/status`, 'PATCH', {
      status: 'completed'
    })).data.task.status,
    'completed'
  );

  assert.equal(
    (await request('/api/tasks/stats')).data.completed,
    1
  );

  assert.equal(
    (await request(`/api/tasks/${id}`, 'DELETE')).status,
    204
  );

  assert.equal(
    (await request('/api/tasks')).data.tasks.length,
    0
  );
});

test('invalid task title rejected', async () =>
  assert.equal(
    (await request('/api/tasks', 'POST', { title: '' })).status,
    400
  )
);

test('another user cannot access first user task', async () => {
  const created = await request('/api/tasks', 'POST', {
    title: 'Private task'
  });

  const id = created.data.task.id;

  const reg = await request('/api/auth/register', 'POST', {
    username: 'Other User',
    email: 'other@example.com',
    password: 'testing123'
  });

  cookie = reg.headers.get('set-cookie').split(';')[0];

  assert.equal(
    (await request(`/api/tasks/${id}`)).status,
    404
  );

  assert.equal(
    (await request(`/api/tasks/${id}`, 'DELETE')).status,
    404
  );
});