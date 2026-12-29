/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as auth from "../auth.js";
import type * as chat from "../chat.js";
import type * as connections from "../connections.js";
import type * as crons from "../crons.js";
import type * as documents from "../documents.js";
import type * as edges from "../edges.js";
import type * as exports from "../exports.js";
import type * as files from "../files.js";
import type * as groups from "../groups.js";
import type * as http from "../http.js";
import type * as invitations from "../invitations.js";
import type * as lib_access from "../lib/access.js";
import type * as lib_attach from "../lib/attach.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_canvasOps from "../lib/canvasOps.js";
import type * as lib_chatTurns from "../lib/chatTurns.js";
import type * as lib_connections_crypto from "../lib/connections/crypto.js";
import type * as lib_connections_services from "../lib/connections/services.js";
import type * as lib_context from "../lib/context.js";
import type * as lib_demoSeed from "../lib/demoSeed.js";
import type * as lib_document from "../lib/document.js";
import type * as lib_documentRows from "../lib/documentRows.js";
import type * as lib_exportMarkdown from "../lib/exportMarkdown.js";
import type * as lib_files from "../lib/files.js";
import type * as lib_functions from "../lib/functions.js";
import type * as lib_graph from "../lib/graph.js";
import type * as lib_integrations_googleDocs from "../lib/integrations/googleDocs.js";
import type * as lib_integrations_googleDocsApi from "../lib/integrations/googleDocsApi.js";
import type * as lib_integrations_index from "../lib/integrations/index.js";
import type * as lib_integrations_types from "../lib/integrations/types.js";
import type * as lib_llm from "../lib/llm.js";
import type * as lib_models from "../lib/models.js";
import type * as lib_nodeSizes from "../lib/nodeSizes.js";
import type * as lib_placement from "../lib/placement.js";
import type * as lib_rateLimiter from "../lib/rateLimiter.js";
import type * as lib_replying from "../lib/replying.js";
import type * as lib_search from "../lib/search.js";
import type * as lib_suggestions from "../lib/suggestions.js";
import type * as lib_tabs from "../lib/tabs.js";
import type * as lib_tools from "../lib/tools.js";
import type * as lib_validation from "../lib/validation.js";
import type * as linkedDocs from "../linkedDocs.js";
import type * as memberships from "../memberships.js";
import type * as messages from "../messages.js";
import type * as nodeTypes_chat from "../nodeTypes/chat.js";
import type * as nodeTypes_document from "../nodeTypes/document.js";
import type * as nodeTypes_group from "../nodeTypes/group.js";
import type * as nodeTypes_image from "../nodeTypes/image.js";
import type * as nodeTypes_index from "../nodeTypes/index.js";
import type * as nodeTypes_linkedDoc from "../nodeTypes/linkedDoc.js";
import type * as nodeTypes_pdf from "../nodeTypes/pdf.js";
import type * as nodeTypes_types from "../nodeTypes/types.js";
import type * as nodes from "../nodes.js";
import type * as organizations from "../organizations.js";
import type * as projectViews from "../projectViews.js";
import type * as projects from "../projects.js";
import type * as purge from "../purge.js";
import type * as search from "../search.js";
import type * as searches from "../searches.js";
import type * as seed from "../seed.js";
import type * as suggestions from "../suggestions.js";
import type * as tabs from "../tabs.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  auth: typeof auth;
  chat: typeof chat;
  connections: typeof connections;
  crons: typeof crons;
  documents: typeof documents;
  edges: typeof edges;
  exports: typeof exports;
  files: typeof files;
  groups: typeof groups;
  http: typeof http;
  invitations: typeof invitations;
  "lib/access": typeof lib_access;
  "lib/attach": typeof lib_attach;
  "lib/auth": typeof lib_auth;
  "lib/canvasOps": typeof lib_canvasOps;
  "lib/chatTurns": typeof lib_chatTurns;
  "lib/connections/crypto": typeof lib_connections_crypto;
  "lib/connections/services": typeof lib_connections_services;
  "lib/context": typeof lib_context;
  "lib/demoSeed": typeof lib_demoSeed;
  "lib/document": typeof lib_document;
  "lib/documentRows": typeof lib_documentRows;
  "lib/exportMarkdown": typeof lib_exportMarkdown;
  "lib/files": typeof lib_files;
  "lib/functions": typeof lib_functions;
  "lib/graph": typeof lib_graph;
  "lib/integrations/googleDocs": typeof lib_integrations_googleDocs;
  "lib/integrations/googleDocsApi": typeof lib_integrations_googleDocsApi;
  "lib/integrations/index": typeof lib_integrations_index;
  "lib/integrations/types": typeof lib_integrations_types;
  "lib/llm": typeof lib_llm;
  "lib/models": typeof lib_models;
  "lib/nodeSizes": typeof lib_nodeSizes;
  "lib/placement": typeof lib_placement;
  "lib/rateLimiter": typeof lib_rateLimiter;
  "lib/replying": typeof lib_replying;
  "lib/search": typeof lib_search;
  "lib/suggestions": typeof lib_suggestions;
  "lib/tabs": typeof lib_tabs;
  "lib/tools": typeof lib_tools;
  "lib/validation": typeof lib_validation;
  linkedDocs: typeof linkedDocs;
  memberships: typeof memberships;
  messages: typeof messages;
  "nodeTypes/chat": typeof nodeTypes_chat;
  "nodeTypes/document": typeof nodeTypes_document;
  "nodeTypes/group": typeof nodeTypes_group;
  "nodeTypes/image": typeof nodeTypes_image;
  "nodeTypes/index": typeof nodeTypes_index;
  "nodeTypes/linkedDoc": typeof nodeTypes_linkedDoc;
  "nodeTypes/pdf": typeof nodeTypes_pdf;
  "nodeTypes/types": typeof nodeTypes_types;
  nodes: typeof nodes;
  organizations: typeof organizations;
  projectViews: typeof projectViews;
  projects: typeof projects;
  purge: typeof purge;
  search: typeof search;
  searches: typeof searches;
  seed: typeof seed;
  suggestions: typeof suggestions;
  tabs: typeof tabs;
  users: typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  betterAuth: import("@convex-dev/better-auth/_generated/component.js").ComponentApi<"betterAuth">;
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
};
