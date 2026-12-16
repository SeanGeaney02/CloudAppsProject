const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateProgress, normaliseChecklist, taskSummary } = require('../src/services/taskService');
test('empty checklist has zero progress', () => assert.equal(calculateProgress([]),0));
test('completed checklist progress is rounded', () => assert.equal(calculateProgress([{is_completed:1},{is_completed:0},{is_completed:1}]),67));
test('checklist removes blank lines and trims', () => assert.deepEqual(normaliseChecklist(' first \n\n second '),['first','second']));
test('checklist limits to 20 items', () => assert.equal(normaliseChecklist(Array(30).fill('x').join('\n')).length,20));
test('summary counts completed and pending', () => assert.deepEqual(taskSummary([{status:'todo'},{status:'completed'}]),{total:2,completed:1,pending:1}));
