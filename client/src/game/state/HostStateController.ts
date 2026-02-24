/**
 * HostStateController.ts
 *
 * Runs ONLY when the local client is the authoritative Host of the Chunk.
 *
 * Sprint 4 additions:
 *   - Resource spawning (trees/rocks with HP)
 *   - Combat validation (attack_request): range check + damage
 *   - Death handling: player dies → loot bag spawns
 *   - Disconnect drop: removePlayer() → loot bag spawns
 *   - Loot pickup validation (loot_request): range check + transfer items
 */

import type { ChunkState, PlayerState, ResourceState, DroppedLootState } from "./GameState";
import { createDefaultChunkState, createPlayerState } from "./GameState";
import type { P2PClient, DataMessage } from "../../network/P2PClient";

const MAX_SPEED = 250;
const TICK_RATE_MS = 100;
const ATTACK_RANGE = 60;       // Max distance in pixels to hit a target
const ATTACK_DAMAGE = 15;      // Damage per attack
const ATTACK_COOLDOWN_MS = 400; // Minimum time between attacks
const LOOT_RANGE = 50;         // Max distance to pick up loot
const RESOURCE_COUNT = 6;      // Number of resources to spawn per chunk
const CHUNK_SIZE = 800;
const RESOURCE_RESPAWN_MS = 30_000; // 30 seconds to respawn a resource

export class HostStateController {
  private state: ChunkState;
  private p2p: P2PClient;
  private tickInterval: ReturnType<typeof setInterval> | null = null;
  private lastMoveTimestamps = new Map<string, number>();
  private lastAttackTimestamps = new Map<string, number>();
  private resourceRespawnTimers = new Map<string, number>(); // resourceId → respawnAt timestamp
  private nextEntityId = 1;

  constructor(chunkId: string, localPeerId: string, p2p: P2PClient) {
    this.state = createDefaultChunkState(chunkId, localPeerId);
    this.p2p = p2p;
  }

  start(existingState?: ChunkState): void {
    if (existingState) {
      this.state = { ...existingState, hostId: this.state.hostId };
    }
    this.state.tick = existingState?.tick ?? 0;

    // Spawn resources if this is a fresh chunk (no existing resources)
    if (Object.keys(this.state.resources).length === 0) {
      this.spawnResources();
    }

    this.tickInterval = setInterval(() => this.broadcastState(), TICK_RATE_MS);
    console.log(`[HostController] Started as Host. Tick rate: ${TICK_RATE_MS}ms`);
  }

  stop(): void {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
    console.log("[HostController] Stopped.");
  }

  getState(): ChunkState {
    return this.state;
  }

  updateLocalPlayer(peerId: string, x: number, y: number): void {
    if (!this.state.players[peerId]) {
      this.state.players[peerId] = createPlayerState(peerId, x, y);
    } else {
      this.state.players[peerId].x = x;
      this.state.players[peerId].y = y;
    }
  }

  handlePeerMessage(fromPeerId: string, msg: DataMessage): void {
    switch (msg.type) {
      case "move_request":
        this.handleMoveRequest(fromPeerId, msg.x as number, msg.y as number);
        break;
      case "attack_request":
        this.handleAttackRequest(fromPeerId, msg.targetId as string);
        break;
      case "loot_request":
        this.handleLootRequest(fromPeerId, msg.lootId as string);
        break;
      case "respawn_request":
        this.handleRespawnRequest(fromPeerId);
        break;
    }
  }

  addPlayer(peerId: string, x: number, y: number): void {
    this.state.players[peerId] = createPlayerState(peerId, x, y);
    this.lastMoveTimestamps.set(peerId, Date.now());
    console.log(`[HostController] Player added: ${peerId}`);
  }

  /**
   * Remove a player (disconnect). Drops their inventory as a loot bag.
   */
  removePlayer(peerId: string): PlayerState | null {
    const player = this.state.players[peerId] ?? null;
    if (player && player.inventory.length > 0) {
      this.spawnLootBag(player.x, player.y, player.inventory);
      console.log(`[HostController] 💀 DISCONNECT DROP for ${peerId} (${player.inventory.length} item stacks)`);
    }
    delete this.state.players[peerId];
    this.lastMoveTimestamps.delete(peerId);
    this.lastAttackTimestamps.delete(peerId);
    console.log(`[HostController] Player removed: ${peerId}`);
    return player;
  }

  // --- Private: Movement ---

  private handleMoveRequest(peerId: string, newX: number, newY: number): void {
    const player = this.state.players[peerId];
    if (!player || !player.alive) return;

    const now = Date.now();
    const lastTime = this.lastMoveTimestamps.get(peerId) ?? now;
    const dtSeconds = Math.max((now - lastTime) / 1000, 0.016);
    this.lastMoveTimestamps.set(peerId, now);

    const dx = newX - player.x;
    const dy = newY - player.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    const speed = distance / dtSeconds;

    if (speed > MAX_SPEED * 2) {
      console.warn(`[HostController] REJECTED move from ${peerId}: speed=${speed.toFixed(0)}`);
      this.p2p.send(peerId, { type: "position_correction", x: player.x, y: player.y });
      return;
    }

    player.x = Math.max(16, Math.min(CHUNK_SIZE - 16, newX));
    player.y = Math.max(16, Math.min(CHUNK_SIZE - 16, newY));
  }

  // --- Private: Combat ---

  private handleAttackRequest(attackerId: string, targetId: string): void {
    const attacker = this.state.players[attackerId];
    if (!attacker || !attacker.alive) return;

    // Cooldown check
    const now = Date.now();
    const lastAtk = this.lastAttackTimestamps.get(attackerId) ?? 0;
    if (now - lastAtk < ATTACK_COOLDOWN_MS) return;
    this.lastAttackTimestamps.set(attackerId, now);

    // Try attacking a player
    const targetPlayer = this.state.players[targetId];
    if (targetPlayer && targetPlayer.alive) {
      const dist = this.distance(attacker, targetPlayer);
      if (dist <= ATTACK_RANGE) {
        targetPlayer.hp = Math.max(0, targetPlayer.hp - ATTACK_DAMAGE);
        this.p2p.broadcast({
          type: "damage_event",
          targetId,
          damage: ATTACK_DAMAGE,
          remainingHp: targetPlayer.hp,
          attackerId,
        });
        console.log(`[HostController] ⚔️ ${attackerId.slice(0, 8)} hit ${targetId.slice(0, 8)} for ${ATTACK_DAMAGE} dmg (HP: ${targetPlayer.hp})`);

        if (targetPlayer.hp <= 0) {
          this.handlePlayerDeath(targetId);
        }
        return;
      }
    }

    // Try attacking a resource
    const resource = this.state.resources[targetId];
    if (resource) {
      const dist = this.distance(attacker, resource);
      if (dist <= ATTACK_RANGE) {
        resource.hp = Math.max(0, resource.hp - ATTACK_DAMAGE);
        this.p2p.broadcast({
          type: "damage_event",
          targetId,
          damage: ATTACK_DAMAGE,
          remainingHp: resource.hp,
          attackerId,
        });
        console.log(`[HostController] ⛏️ ${attackerId.slice(0, 8)} hit ${resource.type} (HP: ${resource.hp})`);

        if (resource.hp <= 0) {
          this.handleResourceDestroyed(attackerId, resource);
        }
      }
    }
  }

  private handlePlayerDeath(peerId: string): void {
    const player = this.state.players[peerId];
    if (!player) return;

    player.alive = false;
    console.log(`[HostController] 💀 Player DIED: ${peerId}`);

    // Drop loot bag with player's inventory
    if (player.inventory.length > 0) {
      this.spawnLootBag(player.x, player.y, [...player.inventory]);
      player.inventory = [];
    }

    // Notify all peers
    this.p2p.broadcast({ type: "player_died", peerId, x: player.x, y: player.y });
  }

  private handleResourceDestroyed(farmerId: string, resource: ResourceState): void {
    const farmer = this.state.players[farmerId];
    if (!farmer) return;

    // Give the farmer items based on resource type
    const itemType = resource.type === "tree" ? "wood" : "stone";
    const amount = 2 + Math.floor(Math.random() * 3); // 2-4 items

    // Add to farmer's inventory (merge if same type exists)
    const existing = farmer.inventory.find((i) => i.type === itemType);
    if (existing) {
      existing.amount += amount;
    } else {
      farmer.inventory.push({ type: itemType, amount });
    }

    console.log(`[HostController] 🪵 ${farmerId.slice(0, 8)} gained ${amount}x ${itemType}`);

    // Mark resource as dead (hp=0) and schedule respawn
    resource.hp = 0;
    this.resourceRespawnTimers.set(resource.id, Date.now() + RESOURCE_RESPAWN_MS);
    console.log(`[HostController] 🕐 Resource ${resource.id} will respawn in ${RESOURCE_RESPAWN_MS / 1000}s`);

    // Notify all
    this.p2p.broadcast({
      type: "resource_destroyed",
      resourceId: resource.id,
      farmerId,
      itemType,
      amount,
    });
  }

  // --- Private: Looting ---

  private handleLootRequest(peerId: string, lootId: string): void {
    const player = this.state.players[peerId];
    if (!player || !player.alive) return;

    const lootBag = this.state.loot[lootId];
    if (!lootBag) return;

    const dist = this.distance(player, lootBag);
    if (dist > LOOT_RANGE) return;

    // Transfer all items to player's inventory
    for (const item of lootBag.items) {
      const existing = player.inventory.find((i) => i.type === item.type);
      if (existing) {
        existing.amount += item.amount;
      } else {
        player.inventory.push({ ...item });
      }
    }

    console.log(`[HostController] 💰 ${peerId.slice(0, 8)} looted bag ${lootId} (${lootBag.items.length} stacks)`);

    // Remove the loot bag
    delete this.state.loot[lootId];

    this.p2p.broadcast({ type: "loot_picked_up", lootId, peerId });
  }

  // --- Private: Spawning ---

  private spawnResources(): void {
    const types: Array<"tree" | "rock"> = ["tree", "rock"];
    for (let i = 0; i < RESOURCE_COUNT; i++) {
      const id = `res-${this.nextEntityId++}`;
      const type = types[Math.floor(Math.random() * types.length)];
      const resource: ResourceState = {
        id,
        type,
        x: 80 + Math.random() * (CHUNK_SIZE - 160),
        y: 80 + Math.random() * (CHUNK_SIZE - 160),
        hp: type === "tree" ? 40 : 60,
        maxHp: type === "tree" ? 40 : 60,
      };
      this.state.resources[id] = resource;
    }
    console.log(`[HostController] 🌲 Spawned ${RESOURCE_COUNT} resources`);
  }

  private spawnLootBag(x: number, y: number, items: Array<{ type: string; amount: number }>): void {
    const id = `loot-${this.nextEntityId++}`;
    const bag: DroppedLootState = { id, x, y, items };
    this.state.loot[id] = bag;
    console.log(`[HostController] 💰 Loot bag spawned at (${Math.round(x)}, ${Math.round(y)})`);
  }

  // --- Private: Helpers ---

  private distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  private broadcastState(): void {
    this.state.tick++;

    // Check resource respawn timers
    this.checkResourceRespawns();

    this.p2p.broadcast({ type: "state_sync", state: this.state });
  }

  private checkResourceRespawns(): void {
    const now = Date.now();
    for (const [resId, respawnAt] of this.resourceRespawnTimers) {
      if (now >= respawnAt) {
        const resource = this.state.resources[resId];
        if (resource) {
          resource.hp = resource.maxHp;
          console.log(`[HostController] 🌱 Resource ${resId} (${resource.type}) has respawned!`);
        }
        this.resourceRespawnTimers.delete(resId);
      }
    }
  }

  private handleRespawnRequest(peerId: string): void {
    const player = this.state.players[peerId];
    if (!player) return;
    if (player.alive) return; // Already alive, ignore

    // Respawn at random position in chunk
    player.alive = true;
    player.hp = player.maxHp;
    player.x = 80 + Math.random() * (CHUNK_SIZE - 160);
    player.y = 80 + Math.random() * (CHUNK_SIZE - 160);
    player.inventory = []; // Start fresh

    console.log(`[HostController] 🔄 Player ${peerId.slice(0, 8)} RESPAWNED at (${Math.round(player.x)}, ${Math.round(player.y)})`);

    this.p2p.broadcast({
      type: "player_respawned",
      peerId,
      x: player.x,
      y: player.y,
    });
  }
}
