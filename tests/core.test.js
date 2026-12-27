const assert = require('node:assert/strict');
const core = require('../core.js');

(async () => {

const mappingFixture = {
  title: 'Mapping fixture',
  current_node: 'a3',
  mapping: {
    root: { id: 'root', parent: null, children: ['u1'], message: null },
    u1: { id: 'u1', parent: 'root', children: ['a1'], message: { id: 'u1', author: { role: 'user' }, content: { parts: ['Hello'] }, create_time: 1700000000 } },
    a1: { id: 'a1', parent: 'u1', children: ['a2', 'a3'], message: { id: 'a1', author: { role: 'assistant' }, content: { parts: ['Old answer'] }, create_time: 1700000001 } },
    a2: { id: 'a2', parent: 'a1', children: [], message: { id: 'a2', author: { role: 'assistant' }, content: { parts: ['Abandoned branch'] } } },
    a3: { id: 'a3', parent: 'a1', children: [], message: { id: 'a3', author: { role: 'assistant' }, content: { parts: ['Current answer'] }, create_time: 1700000002 } }
  }
};

const branch = core.resolveMappingBranch(mappingFixture);
assert.deepEqual(branch.map(message => message.id), ['u1', 'a1', 'a3']);
assert.equal(branch.some(message => message.id === 'a2'), false, 'abandoned branch must not be included');

const normalised = [
  { id: 'u', author: { role: 'user' }, content: { parts: ['Question'] } },
  { id: 'a-analysis', author: { role: 'assistant' }, metadata: { channel: 'analysis' }, content: { parts: ['private reasoning'] } },
  { id: 'a-tool-call', author: { role: 'assistant' }, recipient: 'to=browser', content: { parts: ['search query'] } },
  { id: 'a-final', author: { role: 'assistant' }, metadata: { channel: 'final' }, content: { parts: ['Answer'] } },
  { id: 'browser', author: { role: 'browser', name: 'browser' }, content: { parts: ['Search result'] } },
  { id: 'hidden', author: { role: 'assistant' }, metadata: { is_visually_hidden_from_conversation: true }, content: { parts: ['hidden'] } },
  { id: 'editable-context', author: { role: 'assistant' }, metadata: { message_type: 'model_editable_context' }, content: { parts: ['context payload'] } }
].map(core.normaliseMessage).filter(Boolean);
assert.deepEqual(normalised.map(message => message.role), ['user', 'assistant', 'tool']);
assert.equal(normalised[2].toolName, 'browser');

const deduped = core.dedupeMessages([{ id: 'x' }, { id: 'x' }, { id: 'y' }]);
assert.deepEqual(deduped.map(item => item.id), ['x', 'y']);

const capture = core.buildCapture(branch, {
  title: 'Test', url: 'https://chatgpt.com/c/12345678', conversationId: '12345678', pageCount: 2,
  captureMethod: 'fixture API test'
});
assert.equal(capture.captureCompleteness, 'complete');
assert.equal(capture.messageCount, 3);
assert.equal(capture.userCount, 1);
assert.equal(capture.assistantCount, 2);
assert.equal(capture.pageCount, 2);

assert.throws(() => core.resolveMappingBranch({ mapping: { a: { id: 'a', parent: 'missing' } }, current_node: 'a' }), /missing parent|does not reach its root/);
assert.throws(() => core.resolveMappingBranch({ mapping: { a: { id: 'a', parent: 'b' }, b: { id: 'b', parent: 'a' } }, current_node: 'a' }), /cycle/);

  const paginated = await core.collectPaginatedMessages({
    messages: [
      { id: 'm3', author: { role: 'assistant' }, content: { parts: ['Second answer'] } },
      { id: 'm4', author: { role: 'user' }, content: { parts: ['Second question'] } }
    ],
    page_info: { start_cursor: 'm3', has_previous_page: true }
  }, async cursor => {
    assert.equal(cursor, 'm3');
    return {
      messages: [
        { id: 'm1', author: { role: 'user' }, content: { parts: ['First question'] } },
        { id: 'm2', author: { role: 'assistant' }, content: { parts: ['First answer'] } }
      ],
      page_info: { start_cursor: 'm1', has_previous_page: false }
    };
  });
  assert.equal(paginated.pageCount, 2);
  assert.deepEqual(paginated.messages.map(message => message.id), ['m1', 'm2', 'm3', 'm4']);
  await assert.rejects(() => core.collectPaginatedMessages({
    messages: [{ id: 'm1' }], page_info: { start_cursor: 'same', has_previous_page: true }
  }, async () => ({ messages: [{ id: 'm1' }], page_info: { start_cursor: 'same', has_previous_page: true } })), /repeated a pagination cursor/);
  await assert.rejects(() => core.collectPaginatedMessages({ messages: [{ id: 'm1' }] }, async () => ({})), /verifiable pagination metadata/);

console.log('PASS: active branch reconstruction, abandoned-branch exclusion, visible role filtering, tool output, deduplication, capture metadata, root validation, paginated chronological ordering, and incomplete/repeated-cursor rejection.');
})().catch(error => { console.error(error); process.exitCode = 1; });
