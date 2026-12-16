const $ = id => document.getElementById(id)
let registerMode = false,
  editingId = null,
  loadedTasks = []
function message (text = '') {
  $('message').textContent = text
}
async function api (url, options = {}) {
  const response = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    ...options
  })
  if (response.status === 204) return null
  const data = await response.json().catch(() => ({}))
  if (!response.ok)
    throw new Error(data.error || `Request failed (${response.status})`)
  return data
}
function showApp (user) {
  $('authPanel').hidden = true
  $('appPanel').hidden = false
  $('greeting').textContent = `Welcome, ${user.username}`
  loadTasks()
}
function showLogin () {
  $('authPanel').hidden = false
  $('appPanel').hidden = true
}
function setMode () {
  $('authHeading').textContent = registerMode ? 'Register' : 'Log in'
  $('authSubmit').textContent = registerMode ? 'Create account' : 'Log in'
  $('switchMode').textContent = registerMode
    ? 'Already registered? Log in'
    : 'Create an account'
  $('usernameWrap').hidden = !registerMode
  $('username').required = registerMode
}
$('switchMode').addEventListener('click', () => {
  registerMode = !registerMode
  setMode()
  message()
})
$('authForm').addEventListener('submit', async event => {
  event.preventDefault()
  message()
  try {
    const body = { email: $('email').value, password: $('password').value }
    if (registerMode) body.username = $('username').value
    const result = await api(
      registerMode ? '/api/auth/register' : '/api/auth/login',
      { method: 'POST', body: JSON.stringify(body) }
    )
    $('password').value = ''
    showApp(result.user)
  } catch (err) {
    message(err.message)
  }
})
$('logout').addEventListener('click', async () => {
  try {
    await api('/api/auth/logout', { method: 'POST' })
    showLogin()
    message('Logged out')
  } catch (err) {
    message(err.message)
  }
})
async function loadTasks () {
  try {
    const params = new URLSearchParams({
      q: $('search').value,
      status: $('filter').value
    })
    const [list, stats] = await Promise.all([
      api(`/api/tasks?${params}`),
      api('/api/tasks/stats')
    ])
    loadedTasks = list.tasks
    $('stats').replaceChildren()
    for (const [label, value] of [
      ['Total', stats.total],
      ['Completed', stats.completed],
      ['Pending', stats.pending]
    ]) {
      const box = document.createElement('div')
      box.className = 'stat'
      const strong = document.createElement('strong')
      strong.textContent = value
      box.append(strong, document.createTextNode(label))
      $('stats').append(box)
    }
    renderTasks()
  } catch (err) {
    message(err.message)
    if (err.message === 'Please log in') showLogin()
  }
}
function element (tag, text, className) {
  const e = document.createElement(tag)
  if (text !== undefined) e.textContent = text
  if (className) e.className = className
  return e
}
function button (text, callback, cls = 'secondary') {
  const b = element('button', text, cls)
  b.type = 'button'
  b.addEventListener('click', callback)
  return b
}
function renderTasks () {
  const host = $('tasks')
  host.replaceChildren()
  if (!loadedTasks.length) {
    host.append(element('p', 'No tasks found.', 'muted'))
    return
  }
  for (const task of loadedTasks) {
    const article = element('article', undefined, 'task')
    const top = element('div', undefined, 'tasktop')
    top.append(
      element('h3', task.title),
      element(
        'span',
        task.status === 'completed' ? 'Completed' : 'To do',
        'muted'
      )
    )
    article.append(top)
    if (task.description) article.append(element('p', task.description))
    if (task.checklist.length) {
      article.append(
        element('p', `Checklist progress: ${task.progress}%`, 'muted')
      )
      for (const item of task.checklist) {
        const label = element('label', undefined, 'checkitem')
        const checkbox = document.createElement('input')
        checkbox.type = 'checkbox'
        checkbox.checked = !!item.is_completed
        checkbox.addEventListener('change', async () => {
          try {
            await api(`/api/tasks/${task.id}/checklist/${item.id}`, {
              method: 'PATCH'
            })
            await loadTasks()
          } catch (err) {
            message(err.message)
          }
        })
        label.append(checkbox, document.createTextNode(item.item_text))
        article.append(label)
      }
    }
    const actions = element('div', undefined, 'actions')
    actions.append(
      button('Edit', () => {
        editingId = task.id
        $('formHeading').textContent = 'Edit task'
        $('title').value = task.title
        $('description').value = task.description
        $('checklist').value = task.checklist.map(x => x.item_text).join('\n')
        $('cancelEdit').hidden = false
        $('title').focus()
      }),
      button(
        task.status === 'completed' ? 'Mark to do' : 'Complete',
        async () => {
          try {
            await api(`/api/tasks/${task.id}/status`, {
              method: 'PATCH',
              body: JSON.stringify({
                status: task.status === 'completed' ? 'todo' : 'completed'
              })
            })
            await loadTasks()
          } catch (err) {
            message(err.message)
          }
        }
      ),
      button('Delete', async () => {
        if (!confirm('Delete this task?')) return
        try {
          await api(`/api/tasks/${task.id}`, { method: 'DELETE' })
          await loadTasks()
        } catch (err) {
          message(err.message)
        }
      })
    )
    article.append(actions)
    host.append(article)
  }
}
function resetTaskForm () {
  editingId = null
  $('taskForm').reset()
  $('formHeading').textContent = 'New task'
  $('cancelEdit').hidden = true
}
$('cancelEdit').addEventListener('click', resetTaskForm)
$('taskForm').addEventListener('submit', async event => {
  event.preventDefault()
  message()
  try {
    const body = {
      title: $('title').value,
      description: $('description').value,
      checklist: $('checklist').value
    }
    await api(editingId ? `/api/tasks/${editingId}` : '/api/tasks', {
      method: editingId ? 'PUT' : 'POST',
      body: JSON.stringify(body)
    })
    resetTaskForm()
    await loadTasks()
  } catch (err) {
    message(err.message)
  }
})
let debounce
$('search').addEventListener('input', () => {
  clearTimeout(debounce)
  debounce = setTimeout(loadTasks, 250)
})
$('filter').addEventListener('change', loadTasks)
api('/api/auth/me')
  .then(({ user }) => showApp(user))
  .catch(() => showLogin())
