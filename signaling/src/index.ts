/**
 * index.ts - Cloudflare Worker Entry Point (Signaling Server)
 *
 * Routes WebSocket upgrade requests to a ChunkRoom Durable Object
 * based on the chunkId query parameter. Each chunk gets its own
 * Durable Object instance, which holds all WebSocket connections
 * in a single execution context (no cross-request I/O errors).
 */

export { ChunkRoom } from "./ChunkRoom";

interface Env {
  CHUNK_ROOM: DurableObjectNamespace;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname !== "/signal") {
      return new Response("Project Stateless - Signaling Server", {
        status: 200,
      });
    }

    const upgradeHeader = request.headers.get("Upgrade");
    if (upgradeHeader !== "websocket") {
      return new Response("Expected WebSocket upgrade", { status: 426 });
    }

    const chunkId = url.searchParams.get("chunkId");
    const peerId = url.searchParams.get("peerId");

    if (!chunkId || !peerId) {
      return new Response("Missing chunkId or peerId query params", {
        status: 400,
      });
    }

    // Route to a Durable Object keyed by chunkId
    const roomId = env.CHUNK_ROOM.idFromName(chunkId);
    const roomStub = env.CHUNK_ROOM.get(roomId);

    // Forward the WebSocket upgrade request to the Durable Object
    const doUrl = new URL(request.url);
    doUrl.pathname = "/ws";
    return roomStub.fetch(new Request(doUrl.toString(), request));
  },
};
