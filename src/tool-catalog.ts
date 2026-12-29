import type { PenpotClient } from './penpot-client.js';
import type { ToolSet } from './tool-search.js';
import { createFileTools } from './tools/file-tools.js';
import { createPageTools } from './tools/page-tools.js';
import { createPageAdvancedTools } from './tools/page-advanced-tools.js';
import { createShapeTools } from './tools/shape-tools.js';
import { createComponentTools } from './tools/component-tools.js';
import { createTeamTools } from './tools/team-tools.js';
import { createShareTools } from './tools/share-tools.js';
import { createCommentTools } from './tools/comment-tools.js';
import { createExportTools } from './tools/export-tools.js';
import { createMediaTools } from './tools/media-tools.js';
import { createFontTools } from './tools/font-tools.js';
import { createWebhookTools } from './tools/webhook-tools.js';
import { createSearchTools } from './tools/search-tools.js';
import { createProfileTools } from './tools/profile-tools.js';
import { createSnapshotTools } from './tools/snapshot-tools.js';
import { createLibraryTools } from './tools/library-tools.js';
import { createAlignmentTools } from './tools/alignment-tools.js';
import { createLayoutTools } from './tools/layout-tools.js';
import { createStructureTools } from './tools/structure-tools.js';
import { createAssetTools } from './tools/asset-tools.js';
import { createTokenTools } from './tools/token-tools.js';
import { createPrototypeTools } from './tools/prototype-tools.js';

export function createAllTools(penpotClient: PenpotClient): ToolSet {
  return {
    ...createFileTools(penpotClient),
    ...createPageTools(penpotClient),
    ...createPageAdvancedTools(penpotClient),
    ...createShapeTools(penpotClient),
    ...createComponentTools(penpotClient),
    ...createTeamTools(penpotClient),
    ...createShareTools(penpotClient),
    ...createCommentTools(penpotClient),
    ...createExportTools(penpotClient),
    ...createMediaTools(penpotClient),
    ...createFontTools(penpotClient),
    ...createWebhookTools(penpotClient),
    ...createSearchTools(penpotClient),
    ...createProfileTools(penpotClient),
    ...createSnapshotTools(penpotClient),
    ...createLibraryTools(penpotClient),
    ...createAlignmentTools(penpotClient),
    ...createLayoutTools(penpotClient),
    ...createStructureTools(penpotClient),
    ...createAssetTools(penpotClient),
    ...createTokenTools(penpotClient),
    ...createPrototypeTools(penpotClient),
  };
}
