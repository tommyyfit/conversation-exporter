const assert = require('node:assert/strict');
const core = require('../core.js');

const conversation = {
  id: 'fixture', current_node: 'final',
  mapping: {
    root: { id: 'root', parent: null, message: { id: 'u1', author: { role: 'user' }, create_time: 1700000000, content: { parts: ['Hello archive'] } } },
    analysis: { id: 'analysis', parent: 'root', message: { id: 'a1', author: { role: 'assistant' }, metadata: { channel: 'analysis' }, content: { parts: ['hidden'] } } },
    tool: { id: 'tool', parent: 'analysis', message: { id: 't1', author: { role: 'python' }, content: { parts: ['2'] } } },
    final: { id: 'final', parent: 'tool', message: { id: 'a2', author: { role: 'assistant' }, metadata: { channel: 'final' }, content: { parts: ['Visible final answer'] } } },
    alternate: { id: 'alternate', parent: 'root', message: { id: 'alt', author: { role: 'assistant' }, content: { parts: ['Not part of active branch'] } } }
  }
};
const branch = core.resolveMappingBranch(conversation);
assert.deepEqual(branch.map(message => message.id), ['u1', 'a1', 't1', 'a2']);
const capture = core.buildCapture(branch, { conversationId: 'fixture', alternativeBranchNodeCount: 1 });
assert.equal(capture.messageCount, 3);
assert.equal(capture.userCount, 1);
assert.equal(capture.assistantCount, 1);
assert.equal(capture.toolCount, 1);
assert.equal(capture.alternativeBranchNodeCount, 1);
assert.ok(!JSON.stringify(capture).includes('hidden'));
assert.ok(!JSON.stringify(capture).includes('Not part of active branch'));
assert.equal(core.normaliseTimestamp(1700000000), '2023-11-14T22:13:20.000Z');
assert.equal(core.normaliseMessage({ author: { role: 'developer' }, content: { parts: ['hidden'] } }), null);
assert.equal(core.normaliseMessage({ author: { role: 'assistant' }, recipient: 'python', content: { parts: ['tool call'] } }), null);
assert.equal(core.dedupeMessages([{ id: 'x' }, { id: 'x' }, { id: 'y' }]).length, 2);
assert.throws(() => core.resolveMappingBranch({ mapping: { a: { id: 'a', parent: 'missing', message: {} } }, current_node: 'a' }), /missing parent/);
assert.throws(() => core.resolveMappingBranch({ mapping: { a: { id: 'a', parent: 'a', message: {} } }, current_node: 'a' }), /cycle/);
console.log('PASS: official export branch reconstruction, hidden-channel filtering, tool output, deduplication, timestamp normalization and malformed-branch rejection.');
