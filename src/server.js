require('dotenv').config();

const express = require('express');
const session = require('express-session');
const SQLiteStore = require('connect-sqlite3')(session);
const helmet = require('helmet');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcrypt');
const db = require('./db');
const {
  calculateProgress,
  normaliseChecklist,
  taskSummary
} = require('./services/taskService');

const app = express();

if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);

app.disable('x-powered-by');
app.use(helmet());
app.use(express.json({ limit: '20kb' }));

const dataDir = path.resolve(process.env.DATA_DIR || './data');
fs.mkdirSync(dataDir, { recursive: true });

const secret = process.env.SESSION_SECRET;

if (!secret || secret.length < 32 || secret === 'replace-with-a-random-64-character-secret') {
  throw new Error('Set SESSION_SECRET to a random string of at least 32 characters in .env');
}

app.use(session({
  name: 'cad.sid',
  secret,
  resave: false,
  saveUninitialized: false,
  store: new SQLiteStore({ db: 'sessions.sqlite', dir: dataDir }),
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 2 * 60 * 60 * 1000
  }
}));

// With same-origin hosting, reject cross-origin state-changing requests.
app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();

  const origin = req.get('origin');

  if (origin) {
    const expected = `${req.protocol}://${req.get('host')}`;

    if (origin !== expected) {
      return res.status(403).json({
        error: 'Cross-origin request rejected'
      });
    }
  }

  next();
});

const authenticated = (req, res, next) =>
  req.session.userId
    ? next()
    : res.status(401).json({ error: 'Please log in' });

const wrap = fn => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

const safeUser = row => ({
  id: row.id,
  username: row.username,
  email: row.email
});

const emailValid = value =>
  typeof value === 'string' &&
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) &&
  value.length <= 254;

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/auth/me', (req, res) => {
  if (!req.session.userId) {
    return res.status(401).json({ error: 'Please log in' });
  }

  const user = db.prepare(
    'SELECT id, username, email FROM users WHERE id=?'
  ).get(req.session.userId);

  if (!user) {
    return res.status(401).json({ error: 'Please log in' });
  }

  res.json({ user });
});

app.post('/api/auth/register', wrap(async (req, res) => {
  const username = typeof req.body.username === 'string'
    ? req.body.username.trim()
    : '';

  const email = typeof req.body.email === 'string'
    ? req.body.email.trim().toLowerCase()
    : '';

  const password = req.body.password;

  if (
    username.length < 2 ||
    username.length > 80 ||
    !emailValid(email) ||
    typeof password !== 'string' ||
    password.length < 8 ||
    password.length > 128
  ) {
    return res.status(400).json({
      error: 'Use a name (2-80 characters), valid email and password (8-128 characters).'
    });
  }

  const hash = await bcrypt.hash(password, 12);

  let result;

  try {
    result = db.prepare(
      'INSERT INTO users (username,email,password_hash) VALUES (?,?,?)'
    ).run(username, email, hash);
  } catch (err) {
    if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({
        error: 'Email already registered'
      });
    }

    throw err;
  }

  req.session.regenerate(err => {
    if (err) {
      return res.status(500).json({
        error: 'Could not start session'
      });
    }

    req.session.userId = Number(result.lastInsertRowid);

    req.session.save(err =>
      err
        ? res.status(500).json({ error: 'Could not save session' })
        : res.status(201).json({
            user: {
              id: req.session.userId,
              username,
              email
            }
          })
    );
  });
}));

app.post('/api/auth/login', wrap(async (req, res) => {
  const email = typeof req.body.email === 'string'
    ? req.body.email.trim().toLowerCase()
    : '';

  const password = typeof req.body.password === 'string'
    ? req.body.password
    : '';

  const user = db.prepare(
    'SELECT * FROM users WHERE email=?'
  ).get(email);

  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    return res.status(401).json({
      error: 'Invalid email or password'
    });
  }

  req.session.regenerate(err => {
    if (err) {
      return res.status(500).json({
        error: 'Could not start session'
      });
    }

    req.session.userId = user.id;

    req.session.save(err =>
      err
        ? res.status(500).json({ error: 'Could not save session' })
        : res.json({ user: safeUser(user) })
    );
  });
}));

app.post('/api/auth/logout', (req, res) =>
  req.session.destroy(err => {
    if (err) {
      return res.status(500).json({
        error: 'Could not log out'
      });
    }

    res.clearCookie('cad.sid');

    res.json({ message: 'Logged out' });
  })
);

function getTask(id, userId) {
  return db.prepare(
    'SELECT * FROM tasks WHERE id=? AND user_id=?'
  ).get(id, userId);
}

function decorate(task) {
  const checklist = db.prepare(
    'SELECT id,item_text,is_completed,position FROM checklist_items WHERE task_id=? ORDER BY position,id'
  ).all(task.id);

  return {
    ...task,
    checklist,
    progress: calculateProgress(checklist)
  };
}

function validTask(body) {
  const title = typeof body.title === 'string'
    ? body.title.trim()
    : '';

  const description = typeof body.description === 'string'
    ? body.description.trim()
    : '';

  if (!title || title.length > 120 || description.length > 2000) {
    return null;
  }

  if (body.checklist !== undefined && typeof body.checklist !== 'string') {
    return null;
  }

  return {
    title,
    description,
    items: normaliseChecklist(body.checklist || '')
  };
}

const insertChecklist = db.prepare(
  'INSERT INTO checklist_items(task_id,item_text,position) VALUES (?,?,?)'
);

app.get('/api/tasks', authenticated, (req, res) => {
  const q = typeof req.query.q === 'string'
    ? req.query.q.trim().slice(0, 100)
    : '';

  const status = ['todo', 'completed'].includes(req.query.status)
    ? req.query.status
    : 'all';

  let sql = 'SELECT * FROM tasks WHERE user_id=?';
  const args = [req.session.userId];

  if (q) {
    sql += ' AND (title LIKE ? OR description LIKE ?)';
    args.push(`%${q}%`, `%${q}%`);
  }

  if (status !== 'all') {
    sql += ' AND status=?';
    args.push(status);
  }

  sql += ' ORDER BY created_at DESC,id DESC';

  res.json({
    tasks: db.prepare(sql).all(...args).map(decorate)
  });
});

app.get('/api/tasks/stats', authenticated, (req, res) => {
  const tasks = db.prepare(
    'SELECT status FROM tasks WHERE user_id=?'
  ).all(req.session.userId);

  res.json(taskSummary(tasks));
});

app.get('/api/tasks/:id', authenticated, (req, res) => {
  const task = getTask(req.params.id, req.session.userId);

  return task
    ? res.json({ task: decorate(task) })
    : res.status(404).json({ error: 'Task not found' });
});

app.post('/api/tasks', authenticated, (req, res) => {
  const data = validTask(req.body);

  if (!data) {
    return res.status(400).json({
      error: 'Title required (max 120); description max 2000.'
    });
  }

  const task = db.transaction(() => {
    const result = db.prepare(
      'INSERT INTO tasks(user_id,title,description) VALUES (?,?,?)'
    ).run(req.session.userId, data.title, data.description);

    data.items.forEach((text, i) =>
      insertChecklist.run(result.lastInsertRowid, text, i)
    );

    return getTask(result.lastInsertRowid, req.session.userId);
  })();

  res.status(201).json({ task: decorate(task) });
});

app.put('/api/tasks/:id', authenticated, (req, res) => {
  const task = getTask(req.params.id, req.session.userId);

  if (!task) {
    return res.status(404).json({
      error: 'Task not found'
    });
  }

  const data = validTask(req.body);

  if (!data) {
    return res.status(400).json({
      error: 'Title required (max 120); description max 2000.'
    });
  }

  db.transaction(() => {
    db.prepare(
      'UPDATE tasks SET title=?,description=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=?'
    ).run(data.title, data.description, task.id, req.session.userId);

    db.prepare(
      'DELETE FROM checklist_items WHERE task_id=?'
    ).run(task.id);

    data.items.forEach((text, i) =>
      insertChecklist.run(task.id, text, i)
    );
  })();

  res.json({
    task: decorate(getTask(task.id, req.session.userId))
  });
});

app.patch('/api/tasks/:id/status', authenticated, (req, res) => {
  const task = getTask(req.params.id, req.session.userId);

  if (!task) {
    return res.status(404).json({
      error: 'Task not found'
    });
  }

  if (!['todo', 'completed'].includes(req.body.status)) {
    return res.status(400).json({
      error: 'Invalid status'
    });
  }

  db.prepare(
    'UPDATE tasks SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=?'
  ).run(req.body.status, task.id, req.session.userId);

  res.json({
    task: decorate(getTask(task.id, req.session.userId))
  });
});

app.patch('/api/tasks/:id/checklist/:itemId', authenticated, (req, res) => {
  const task = getTask(req.params.id, req.session.userId);

  if (!task) {
    return res.status(404).json({
      error: 'Task not found'
    });
  }

  const item = db.prepare(
    'SELECT * FROM checklist_items WHERE id=? AND task_id=?'
  ).get(req.params.itemId, task.id);

  if (!item) {
    return res.status(404).json({
      error: 'Checklist item not found'
    });
  }

  db.transaction(() => {
    db.prepare(
      'UPDATE checklist_items SET is_completed=? WHERE id=? AND task_id=?'
    ).run(item.is_completed ? 0 : 1, item.id, task.id);

    const full = decorate(task);

    const status = full.checklist.length && full.progress === 100
      ? 'completed'
      : 'todo';

    db.prepare(
      'UPDATE tasks SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=?'
    ).run(status, task.id, req.session.userId);
  })();

  res.json({
    task: decorate(getTask(task.id, req.session.userId))
  });
});

// Corrected DELETE endpoint
app.delete('/api/tasks/:id', authenticated, (req, res) => {
  const result = db.prepare(
    'DELETE FROM tasks WHERE id=? AND user_id=?'
  ).run(req.params.id, req.session.userId);

  if (!result.changes) {
    return res.status(404).json({
      error: 'Task not found'
    });
  }

  return res.status(204).end();
});

app.use(express.static(path.join(__dirname, '../frontend')));

app.get('/', (req, res) =>
  res.sendFile(path.join(__dirname, '../frontend/index.html'))
);

app.use('/api', (req, res) =>
  res.status(404).json({ error: 'Endpoint not found' })
);

app.use((err, req, res, next) => {
  console.error(err);

  res.status(500).json({
    error: 'Internal server error'
  });
});

if (require.main === module) {
  app.listen(
    Number(process.env.PORT) || 3000,
    '127.0.0.1',
    () => console.log('CAD Task Manager started')
  );
}

module.exports = app;