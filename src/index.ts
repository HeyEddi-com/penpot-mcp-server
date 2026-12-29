#!/usr/bin/env node

/**
 * Penpot MCP Server
 * A Model Context Protocol server for Penpot with full manipulation capabilities
 *
 * Usage:
 *   - stdio mode (default): penpot-mcp-server
 *   - HTTP mode: TRANSPORT=http penpot-mcp-server
 *   - HTTP mode with custom port: TRANSPORT=http HTTP_PORT=8080 penpot-mcp-server
 */

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

import { PenpotClient } from './penpot-client.js';
import { createMcpServer } from './server.js';
import { createAllTools } from './tool-catalog.js';
import { toolModeFrom } from './tool-search.js';

// Get configuration from environment variables
const PENPOT_API_URL = process.env.PENPOT_API_URL || 'https://design.penpot.app';
const PENPOT_ACCESS_TOKEN = process.env.PENPOT_ACCESS_TOKEN;
const TRANSPORT_MODE = process.env.TRANSPORT || 'stdio';
const toolMode = toolModeFrom(process.env.PENPOT_TOOL_MODE);

if (!PENPOT_ACCESS_TOKEN) {
  console.error('Error: PENPOT_ACCESS_TOKEN environment variable is required');
  process.exit(1);
}

// Check if we should run in HTTP mode
if (TRANSPORT_MODE === 'http') {
  // Import and run HTTP server
  import('./http-server.js').catch((error) => {
    console.error('Failed to start HTTP server:', error);
    process.exit(1);
  });
} else {
  // Run stdio mode (default)
  // Initialize Penpot client
  const penpotClient = new PenpotClient({
    apiUrl: PENPOT_API_URL,
    accessToken: PENPOT_ACCESS_TOKEN,
  });

  const server = createMcpServer(createAllTools(penpotClient), toolMode);

  // Start the server
  async function main() {
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error('Penpot MCP Server running on stdio');
  }

  main().catch((error) => {
    console.error('Fatal error:', error);
    process.exit(1);
  });
}
