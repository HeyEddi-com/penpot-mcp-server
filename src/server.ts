import { createRequire } from 'node:module';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  ListToolsRequestSchema,
  CallToolRequestSchema,
  ErrorCode,
  McpError,
} from '@modelcontextprotocol/sdk/types.js';

import { discoveryTools, listedTools, type ToolMode, type ToolSet } from './tool-search.js';

const { version } = createRequire(import.meta.url)('../package.json') as { version: string };

const INSTRUCTIONS =
  'Only common and delete tools are listed. For anything else, find it with search_tools, ' +
  'read its inputs with describe_tool, then run it with call_read_tool or call_write_tool.';

export function createMcpServer(tools: ToolSet, mode: ToolMode): Server {
  const server = new Server(
    { name: 'penpot-mcp-server', version },
    {
      capabilities: { tools: {} },
      ...(mode === 'search' && { instructions: INSTRUCTIONS }),
    }
  );
  const discovery = mode === 'search' ? discoveryTools(tools) : {};
  const callable: ToolSet = { ...tools, ...discovery };

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: listedTools(tools, discovery, mode),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const toolName = request.params.name;
    if (!Object.hasOwn(callable, toolName)) {
      throw new McpError(ErrorCode.MethodNotFound, `Tool not found: ${toolName}`);
    }
    try {
      return await callable[toolName].handler(request.params.arguments);
    } catch (error) {
      if (error instanceof Error) {
        throw new McpError(ErrorCode.InternalError, `Tool execution failed: ${error.message}`);
      }
      throw error;
    }
  });

  server.onerror = (error) => {
    console.error('[MCP Error]', error);
  };

  return server;
}
