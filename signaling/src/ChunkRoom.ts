/**
 * ChunkRoom.ts - Durable Object
 *
 * Each ChunkRoom instance manages one Chunk's worth of WebSocket connections.
 * Durable Objects provide a single persistent execution context, so all
 * WebSocket I/O happens within the SAME request context — no cross-request errors.
 */

interface PeerInfo {
  ws: WebSocket;
  peerId: string;
  joinedAt: number;
}

export class ChunkRoom {
  private peers = new Map<string, PeerInfo>();
  private state: DurableObjectState;

  constructor(state: DurableObjectState) {
    this.state = state;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const peerId = url.searchParams.get("peerId");

    if (!peerId) {
      return new Response("Missing peerId", { status: 400 });
    }

    const upgradeHeader = request.headers.get("Upgrade");
    if (upgradeHeader !== "websocket") {
      return new Response("Expected WebSocket", { status: 426 });
    }

    const { 0: clientWs, 1: serverWs } = new WebSocketPair();
    this.handleSession(serverWs, peerId);

    return new Response(null, { status: 101, webSocket: clientWs });
  }

  private handleSession(ws: WebSocket, peerId: string): void {
    ws.accept();

    // Take a snapshot of existing peers BEFORE adding the new one
    const existingPeerIds = Array.from(this.peers.keys());

    // Register the new peer
    this.peers.set(peerId, { ws, peerId, joinedAt: Date.now() });

    // Tell the new peer who's already here
    this.safeSend(ws, {
      type: "room-joined",
      chunkId: "room",
      peerId,
      existingPeers: existingPeerIds,
    });

    // Tell existing peers about the newcomer
    this.broadcast(peerId, { type: "peer-joined", peerId });

    // Handle incoming messages
    ws.addEventListener("message", (event: MessageEvent) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(event.data as string) as Record<string, unknown>;
      } catch {
        this.safeSend(ws, { type: "error", message: "Invalid JSON" });
        return;
      }

      const { type, targetPeerId } = msg;
      console.log(`[ChunkRoom] Message from ${peerId}: type=${type}, target=${targetPeerId}, peers=${Array.from(this.peers.keys()).join(",")}`);

      if (type === "offer" || type === "answer" || type === "ice-candidate") {
        if (typeof targetPeerId !== "string") {
          this.safeSend(ws, { type: "error", message: "Missing targetPeerId" });
          return;
        }

        const target = this.peers.get(targetPeerId);
        if (target) {
          const relayMsg = { ...msg, fromPeerId: peerId };
          console.log(`[ChunkRoom] ✅ Relaying ${type} from ${peerId} → ${targetPeerId}`);
          this.safeSend(target.ws, relayMsg);
        } else {
          console.log(`[ChunkRoom] ❌ Target ${targetPeerId} NOT FOUND in peers map`);
          this.safeSend(ws, {
            type: "error",
            message: `Peer "${targetPeerId}" not found`,
          });
        }
        return;
      }

      this.safeSend(ws, { type: "error", message: `Unknown type: ${type}` });
    });

    ws.addEventListener("close", () => {
      this.peers.delete(peerId);

      // Determine new host (oldest remaining peer)
      let newHostId: string | null = null;
      let oldestTime = Infinity;
      for (const [id, info] of this.peers) {
        if (info.joinedAt < oldestTime) {
          oldestTime = info.joinedAt;
          newHostId = id;
        }
      }

      this.broadcast(peerId, { type: "peer-left", peerId, newHostId });
    });

    ws.addEventListener("error", () => {
      this.peers.delete(peerId);
    });
  }

  private broadcast(senderId: string, data: Record<string, unknown>): void {
    const msg = JSON.stringify(data);
    for (const [id, info] of this.peers) {
      if (id !== senderId) {
        this.safeSend(info.ws, msg);
      }
    }
  }

  private safeSend(ws: WebSocket, data: Record<string, unknown> | string): void {
    try {
      ws.send(typeof data === "string" ? data : JSON.stringify(data));
    } catch {
      // Peer may have disconnected; ignore
    }
  }
}
