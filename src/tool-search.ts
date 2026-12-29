/**
 * Tool search: list a few tools and let the client discover the rest.
 *
 * Every tool definition a client loads costs tokens on each turn. In `search`
 * mode (the default) the server lists the common tools, the destructive tools
 * and four discovery tools. `PENPOT_TOOL_MODE=all` lists every tool.
 */

export interface ToolDefinition {
  description: string;
  inputSchema: Record<string, unknown>;
  // Each tool declares its own argument type.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  handler: (args: any) => Promise<any>;
}

export type ToolSet = Record<string, ToolDefinition>;
export type ToolMode = 'search' | 'all';
export type ToolKind = 'read' | 'write' | 'destructive';

/** Common tools a design session needs without searching. */
export const DIRECT_TOOLS = [
  'list_teams',
  'list_font_variants',
  'add_color',
  'add_typography',
  'set_frame_layout',
  'set_layout_item',
  'export_shape',
  'audit_board',
];

/** Listed directly, so a client can allow or deny each one by name. */
const DESTRUCTIVE = /^(delete_|restore_|leave_)/;
const READ = /^(list_|get_|query_|search_|has_|export_|audit_)/;

const MAX_HITS = 10;

export function toolModeFrom(value: string | undefined): ToolMode {
  const mode = (value || 'search').toLowerCase();
  if (mode === 'search' || mode === 'all') {
    return mode;
  }
  throw new Error(`PENPOT_TOOL_MODE must be "search" or "all", not "${value}"`);
}

export function kindOf(name: string): ToolKind {
  if (DESTRUCTIVE.test(name)) {
    return 'destructive';
  }
  return READ.test(name) ? 'read' : 'write';
}

function words(value: string): string[] {
  return (value.toLowerCase().match(/[a-z0-9]+/g) ?? []).map((word) =>
    word.length > 3 ? word.replace(/s$/, '') : word
  );
}

function runWith(name: string): string {
  const kind = kindOf(name);
  return kind === 'destructive' ? name : `call_${kind}_tool`;
}

/** Tools whose name or description matches the query, best first. */
export function searchTools(tools: ToolSet, query: string) {
  const wanted = words(query);
  return Object.entries(tools)
    .map(([name, tool]) => {
      const inName = words(name);
      const inDescription = words(tool.description);
      const score = wanted.reduce(
        (sum, word) =>
          sum + (inName.includes(word) ? 3 : 0) + (inDescription.includes(word) ? 1 : 0),
        0
      );
      return { name, description: tool.description, runWith: runWith(name), score };
    })
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score || a.name.length - b.name.length)
    .slice(0, MAX_HITS)
    .map(({ name, description, runWith }) => ({ name, description, runWith }));
}

interface Schema {
  type?: string;
  enum?: unknown[];
  required?: string[];
  properties?: Record<string, Schema>;
  items?: Schema;
}

function typeOf(value: unknown): string {
  if (Array.isArray(value)) {
    return 'array';
  }
  return value === null ? 'null' : typeof value;
}

/** The client only sees the wrapper's schema, so check the real one here. */
function problems(schema: Schema, value: unknown, path: string): string[] {
  const actual = typeOf(value);
  const expected = schema.type === 'integer' ? 'number' : schema.type;
  if (expected && actual !== expected) {
    const article = /^[aeio]/.test(expected) ? 'an' : 'a';
    return [`${path || 'arguments'} must be ${article} ${expected}`];
  }
  if (schema.enum && !schema.enum.includes(value)) {
    return [`${path} must be one of ${schema.enum.join(', ')}`];
  }
  const at = (key: string) => (path ? `${path}.${key}` : key);
  if (actual === 'array' && schema.items) {
    return (value as unknown[]).flatMap((item, index) =>
      problems(schema.items as Schema, item, `${path}[${index}]`)
    );
  }
  if (actual !== 'object') {
    return [];
  }
  const object = value as Record<string, unknown>;
  const missing = (schema.required ?? [])
    .filter((key) => object[key] === undefined)
    .map((key) => `${at(key)} is required`);
  const invalid = Object.entries(schema.properties ?? {})
    .filter(([key]) => object[key] !== undefined)
    .flatMap(([key, child]) => problems(child, object[key], at(key)));
  return [...missing, ...invalid];
}

const nameProperty = { type: 'string', description: 'Tool name' };

function wrapperSchema(properties: Record<string, unknown>, required: string[]) {
  return { type: 'object', properties, required };
}

function reply(data: unknown) {
  return { content: [{ type: 'text', text: JSON.stringify(data) }] };
}

function findTool(tools: ToolSet, name: string): ToolDefinition {
  if (Object.hasOwn(tools, name)) {
    return tools[name];
  }
  const close = searchTools(tools, name)
    .slice(0, 3)
    .map((hit) => hit.name);
  throw new Error(`Unknown tool "${name}".${close.length ? ` Close: ${close.join(', ')}` : ''}`);
}

function check(tool: ToolDefinition, input: unknown): void {
  const found = problems(tool.inputSchema as Schema, input, '');
  if (found.length) {
    throw new Error(`Invalid arguments: ${found.join('; ')}`);
  }
}

/** A wrong name or input is for the model to read and correct. */
function reportErrors(tool: ToolDefinition): ToolDefinition {
  return {
    ...tool,
    handler: async (args) => {
      try {
        check(tool, args ?? {});
        return await tool.handler(args);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { content: [{ type: 'text', text: message }], isError: true };
      }
    },
  };
}

export function discoveryTools(tools: ToolSet): ToolSet {
  const call = (kind: 'read' | 'write', description: string): ToolDefinition => ({
    description,
    inputSchema: wrapperSchema(
      {
        name: nameProperty,
        arguments: { type: 'object', description: 'Inputs shown by describe_tool' },
      },
      ['name']
    ),
    handler: async (args: { name: string; arguments?: Record<string, unknown> }) => {
      const tool = findTool(tools, args.name);
      if (kindOf(args.name) !== kind) {
        throw new Error(`Run "${args.name}" with ${runWith(args.name)}.`);
      }
      const input = args.arguments ?? {};
      check(tool, input);
      return tool.handler(input);
    },
  });

  const discovery: ToolSet = {
    search_tools: {
      description: `Find Penpot tools by what you want to do. There are ${Object.keys(tools).length}: files, pages, shapes, paths, images, components, tokens, fonts, comments, teams, snapshots, webhooks, prototypes.`,
      inputSchema: wrapperSchema(
        { query: { type: 'string', description: 'Words such as "rounded rectangle"' } },
        ['query']
      ),
      handler: async (args: { query: string }) => reply(searchTools(tools, args.query ?? '')),
    },
    describe_tool: {
      description: 'Get the inputs of one tool before you call it.',
      inputSchema: wrapperSchema({ name: nameProperty }, ['name']),
      handler: async (args: { name: string }) => {
        const tool = findTool(tools, args.name);
        return reply({
          name: args.name,
          description: tool.description,
          inputSchema: tool.inputSchema,
          runWith: runWith(args.name),
        });
      },
    },
    call_read_tool: call('read', 'Run a tool that only reads, found with search_tools.'),
    call_write_tool: call(
      'write',
      'Run a tool that creates or changes, found with search_tools. Deletes are listed directly.'
    ),
  };
  return Object.fromEntries(
    Object.entries(discovery).map(([name, tool]) => [name, reportErrors(tool)])
  );
}

/** The tools a client is shown. Every tool stays callable by name. */
export function listedTools(tools: ToolSet, discovery: ToolSet, mode: ToolMode) {
  const shown =
    mode === 'all'
      ? Object.entries(tools)
      : [
          ...Object.entries(discovery),
          ...Object.entries(tools).filter(
            ([name]) => DIRECT_TOOLS.includes(name) || kindOf(name) === 'destructive'
          ),
        ];
  return shown.map(([name, tool]) => ({
    name,
    description: tool.description,
    inputSchema: tool.inputSchema,
    ...((name === 'call_read_tool' || name === 'describe_tool' || kindOf(name) === 'read') && {
      annotations: { readOnlyHint: true },
    }),
    ...(kindOf(name) === 'destructive' && { annotations: { destructiveHint: true } }),
  }));
}
