/**
 * GameState.ts
 *
 * Pure data structures representing the authoritative state of a single Chunk.
 * The Host maintains the master copy; Peers receive snapshots via state_sync.
 *
 * Sprint 4: Added HP, inventory, ResourceState, and DroppedLootState.
 */

// --- Item Definition ---
export interface InventoryItem {
  type: string;   // e.g. "wood", "stone"
  amount: number;
}

// --- Player ---
export interface PlayerState {
  id: string;
  x: number;
  y: number;
  hp: number;          // 0-100
  maxHp: number;
  alive: boolean;
  inventory: InventoryItem[];
  /** Timestamp of when this player joined the chunk (used for Host selection) */
  joinedAt: number;
}

// --- Resource Node (Farmable objects: trees, rocks) ---
export interface ResourceState {
  id: string;
  type: "tree" | "rock";
  x: number;
  y: number;
  hp: number;
  maxHp: number;
}

// --- Dropped Loot Bag (appears on player death or disconnect) ---
export interface DroppedLootState {
  id: string;
  x: number;
  y: number;
  items: InventoryItem[];
}

// --- Legacy alias (kept for backward compat) ---
export interface ItemState {
  id: string;
  type: string;
  x: number;
  y: number;
}

// --- Master Chunk State ---
export interface ChunkState {
  chunkId: string;
  hostId: string;
  players: Record<string, PlayerState>;
  resources: Record<string, ResourceState>;
  loot: Record<string, DroppedLootState>;
  items: Record<string, ItemState>;
  tick: number;
}

/**
 * Creates a fresh default ChunkState.
 */
export function createDefaultChunkState(
  chunkId: string,
  hostId: string
): ChunkState {
  return {
    chunkId,
    hostId,
    players: {},
    resources: {},
    loot: {},
    items: {},
    tick: 0,
  };
}

/** Helper: create a new PlayerState with full HP */
export function createPlayerState(id: string, x: number, y: number): PlayerState {
  return {
    id,
    x,
    y,
    hp: 100,
    maxHp: 100,
    alive: true,
    inventory: [],
    joinedAt: Date.now(),
  };
}
