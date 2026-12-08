/**
 * @module services/bridge/mcpBridge
 * Antigravity MCP Live Bridge: action dispatcher behind `window.EllipsisProseBridge` and the
 * WebSocket client relaying the same actions from the local MCP server (`mcp-server/`, port 3002).
 */

export * from './mcpBridgeTypes';
export * from './mcpBridgeActions';
export * from './mcpBridgeSocket';
