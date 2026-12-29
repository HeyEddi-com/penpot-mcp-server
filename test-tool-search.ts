import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createMcpServer } from './src/server.js';
import { createAllTools } from './src/tool-catalog.js';
import { DIRECT_TOOLS, kindOf, searchTools, toolModeFrom } from './src/tool-search.js';
import type { PenpotClient } from './src/penpot-client.js';

const calls: string[] = [];
const tools = createAllTools({} as PenpotClient);
for (const [name, tool] of Object.entries(tools)) {
  tool.handler = async () => {
    calls.push(name);
    return { content: [{ type: 'text', text: '[]' }] };
  };
}

async function connect(mode: 'search' | 'all') {
  const server = createMcpServer(tools, mode);
  const client = new Client({ name: 'test', version: '1.0.0' }, { capabilities: {} });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(b), client.connect(a)]);
  return client;
}

async function text(client: Client, name: string, args: Record<string, unknown>) {
  const result = await client.callTool({ name, arguments: args });
  return {
    isError: Boolean(result.isError),
    body: (result.content as Array<{ text: string }>)[0].text,
  };
}

test('mode defaults to search and can list everything', () => {
  assert.equal(toolModeFrom(undefined), 'search');
  assert.equal(toolModeFrom('ALL'), 'all');
  assert.throws(() => toolModeFrom('some'), /PENPOT_TOOL_MODE/);
});

test('every direct tool exists', () => {
  for (const name of DIRECT_TOOLS) assert.ok(name in tools, name);
});

test('tools are classed by what they change', () => {
  assert.equal(kindOf('get_file'), 'read');
  assert.equal(kindOf('audit_board'), 'read');
  assert.equal(kindOf('create_rectangle'), 'write');
  assert.equal(kindOf('delete_project'), 'destructive');
  assert.equal(kindOf('restore_file_snapshot'), 'destructive');
  assert.equal(kindOf('leave_team'), 'destructive');
});

test('search finds a tool from plain words', () => {
  assert.equal(searchTools(tools, 'rounded rectangle')[0].name, 'create_rectangle');
  assert.ok(searchTools(tools, 'comments').some((hit) => hit.name === 'list_comment_threads'));
  assert.equal(searchTools(tools, 'zzzz').length, 0);
});

test('search mode lists few tools, deletes included', async () => {
  const client = await connect('search');
  const listed = (await client.listTools()).tools;
  const names = listed.map((tool) => tool.name);
  for (const name of ['search_tools', 'describe_tool', 'call_read_tool', 'call_write_tool']) {
    assert.ok(names.includes(name), name);
  }
  for (const name of Object.keys(tools)) {
    assert.equal(
      names.includes(name),
      DIRECT_TOOLS.includes(name) || kindOf(name) === 'destructive',
      name
    );
  }
  const searchSize = JSON.stringify(listed).length;
  const fullSize = JSON.stringify((await (await connect('all')).listTools()).tools).length;
  assert.ok(searchSize < fullSize / 3, `${searchSize} vs ${fullSize}`);
});

test('all mode lists every tool and no wrappers', async () => {
  const listed = (await (await connect('all')).listTools()).tools;
  assert.equal(listed.length, Object.keys(tools).length);
});

test('describe_tool returns the input schema', async () => {
  const client = await connect('search');
  const described = JSON.parse((await text(client, 'describe_tool', { name: 'get_file' })).body);
  assert.deepEqual(described.inputSchema, tools.get_file.inputSchema);
  assert.equal(described.runWith, 'call_read_tool');
  const unknown = await text(client, 'describe_tool', { name: 'get_fil' });
  assert.ok(unknown.isError);
  assert.match(unknown.body, /get_file/);
});

test('wrappers run tools of their own kind only', async () => {
  const client = await connect('search');
  calls.length = 0;
  const read = await text(client, 'call_read_tool', { name: 'list_teams', arguments: {} });
  assert.equal(read.isError, false);
  assert.equal(calls.length, 1);

  for (const [wrapper, name] of [
    ['call_read_tool', 'create_project'],
    ['call_write_tool', 'list_teams'],
    ['call_write_tool', 'delete_project'],
    ['call_read_tool', 'delete_project'],
  ]) {
    const refused = await text(client, wrapper, { name, arguments: {} });
    assert.ok(refused.isError, `${wrapper} ${name}`);
  }
  assert.equal(calls.length, 1);
});

test('wrappers check inputs before running', async () => {
  const client = await connect('search');
  calls.length = 0;
  const missing = await text(client, 'call_write_tool', { name: 'create_project', arguments: {} });
  assert.ok(missing.isError);
  assert.match(missing.body, /teamId is required/);
  const wrongType = await text(client, 'call_write_tool', {
    name: 'create_project',
    arguments: { teamId: 'a', name: 5 },
  });
  assert.ok(wrongType.isError);
  assert.match(wrongType.body, /name must be a string/);
  assert.equal(calls.length, 0);
});

test('a discovery tool without its own inputs says which are missing', async () => {
  const client = await connect('search');
  for (const [name, missing] of [
    ['describe_tool', 'name'],
    ['call_read_tool', 'name'],
    ['call_write_tool', 'name'],
    ['search_tools', 'query'],
  ]) {
    const refused = await text(client, name, {});
    assert.ok(refused.isError, name);
    assert.equal(refused.body, `Invalid arguments: ${missing} is required`);
  }
});
