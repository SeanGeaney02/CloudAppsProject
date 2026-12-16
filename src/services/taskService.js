function calculateProgress(items) {
  if (!items || items.length === 0) return 0;
  return Math.round(items.filter(item => Number(item.is_completed) === 1).length / items.length * 100);
}
function normaliseChecklist(raw = '') {
  if (typeof raw !== 'string') return [];
  return raw.split(/\r?\n/).map(s => s.trim()).filter(Boolean).slice(0, 20);
}
function taskSummary(tasks) {
  return { total: tasks.length, completed: tasks.filter(t => t.status === 'completed').length,
    pending: tasks.filter(t => t.status !== 'completed').length };
}
module.exports = { calculateProgress, normaliseChecklist, taskSummary };
