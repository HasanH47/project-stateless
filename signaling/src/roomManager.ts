/**
 * roomManager.ts
 *
 * Manages in-memory state for all active "Chunk Rooms".
 * Key: ChunkId (e.g., "0_0", "1_2")
 * Value: A Map of peerId -> WebSocket connection
 *
 * Each WebSocket in a room receives relayed signaling messages
 * (offer, answer, ice-candidate) from other peers in the same chunk.
 */

export interface PeerInfo {
  ws: WebSocket;
  joinedAt: number; // Timestamp to determine who is the "oldest peer" (Host candidate)
}

// Global in-memory room state for this Worker instance
const rooms = new Map<string, Map<string, PeerInfo>>();

/**
 * Adds a peer to a chunk room.
 * @returns The list of existing peers (to kick off signaling with them)
 */
export function joinRoom(
  chunkId: string,
  peerId: string,
  ws: WebSocket
): Map<string, PeerInfo> {
  if (!rooms.has(chunkId)) {
    rooms.set(chunkId, new Map());
  }

  const room = rooms.get(chunkId)!;
  const existingPeers = new Map(room); // Snapshot of peers already in the room

  room.set(peerId, { ws, joinedAt: Date.now() });

  return existingPeers;
}

/**
 * Removes a peer from a chunk room.
 * Cleans up the room if it becomes empty.
 * @returns The peerId of the new designated Host (oldest remaining peer), or null.
 */
export function leaveRoom(chunkId: string, peerId: string): string | null {
  const room = rooms.get(chunkId);
  if (!room) return null;

  room.delete(peerId);

  if (room.size === 0) {
    rooms.delete(chunkId);
    return null;
  }

  // Determine new host: the peer with the lowest joinedAt timestamp
  let newHostId: string | null = null;
  let oldestTime = Infinity;

  for (const [id, info] of room.entries()) {
    if (info.joinedAt < oldestTime) {
      oldestTime = info.joinedAt;
      newHostId = id;
    }
  }

  return newHostId;
}

/**
 * Retrieves a specific peer's WebSocket from a room.
 */
export function getPeer(chunkId: string, peerId: string): WebSocket | null {
  return rooms.get(chunkId)?.get(peerId)?.ws ?? null;
}

/**
 * Broadcasts a message to all peers in a chunk EXCEPT the sender.
 */
export function broadcastToRoom(
  chunkId: string,
  senderId: string,
  message: string
): void {
  const room = rooms.get(chunkId);
  if (!room) return;

  for (const [id, info] of room.entries()) {
    if (id !== senderId) {
      try {
        info.ws.send(message);
      } catch {
        // Peer may have disconnected; ignore send failures
      }
    }
  }
}
