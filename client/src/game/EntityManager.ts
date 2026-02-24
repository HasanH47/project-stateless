/**
 * EntityManager.ts
 *
 * Manages rendering of:
 *   - Remote peer sprites (pixel art characters + labels + HP bars)
 *   - Resource nodes (trees/rocks with proper sprites)
 *   - Dropped loot bags (bag sprite with glow animation)
 *
 * Sprint 5: Replaced colored rectangles with proper pixel-art sprites.
 */

import Phaser from "phaser";
import { getRemotePlayerTextureKey } from "./SpriteFactory";
import type { ResourceState, DroppedLootState, PlayerState } from "./state/GameState";

// --- Peer Entity ---
interface PeerEntity {
  sprite: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
  hpBar: Phaser.GameObjects.Rectangle;
  hpBarBg: Phaser.GameObjects.Rectangle;
  crown?: Phaser.GameObjects.Text;
  targetX: number;
  targetY: number;
  hp: number;
  maxHp: number;
  alive: boolean;
}

// --- Resource Entity ---
interface ResourceEntity {
  sprite: Phaser.GameObjects.Image;
  hpBar: Phaser.GameObjects.Rectangle;
  hpBarBg: Phaser.GameObjects.Rectangle;
  type: "tree" | "rock";
}

// --- Loot Entity ---
interface LootEntity {
  sprite: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
  glow: Phaser.Tweens.Tween;
}

const HP_BAR_WIDTH = 30;
const HP_BAR_HEIGHT = 4;

export class EntityManager {
  private scene: Phaser.Scene;
  private peers = new Map<string, PeerEntity>();
  private resources = new Map<string, ResourceEntity>();
  private lootBags = new Map<string, LootEntity>();
  private colorIndex = 0;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  // ===================== PEERS =====================

  updatePeerPosition(peerId: string, x: number, y: number, hp?: number, maxHp?: number): void {
    let entity = this.peers.get(peerId);

    if (!entity) {
      const textureKey = getRemotePlayerTextureKey(this.colorIndex);
      this.colorIndex++;

      const sprite = this.scene.add.image(x, y, textureKey);
      sprite.setDepth(5);

      const label = this.scene.add.text(x, y - 24, peerId.slice(0, 8), {
        fontSize: "10px",
        color: "#ffffff",
        fontFamily: "'Press Start 2P', monospace",
        backgroundColor: "#00000088",
        padding: { x: 2, y: 1 },
      });
      label.setOrigin(0.5, 1);
      label.setDepth(6);

      // HP bar background
      const hpBarBg = this.scene.add.rectangle(x, y + 20, HP_BAR_WIDTH, HP_BAR_HEIGHT, 0x1f2937);
      hpBarBg.setDepth(6);

      // HP bar fill
      const hpBar = this.scene.add.rectangle(x, y + 20, HP_BAR_WIDTH, HP_BAR_HEIGHT, 0x22c55e);
      hpBar.setDepth(7);

      entity = {
        sprite, label, hpBar, hpBarBg,
        targetX: x, targetY: y,
        hp: hp ?? 100, maxHp: maxHp ?? 100,
        alive: true,
      };
      this.peers.set(peerId, entity);
      return;
    }

    entity.targetX = x;
    entity.targetY = y;
    if (hp !== undefined) entity.hp = hp;
    if (maxHp !== undefined) entity.maxHp = maxHp;
  }

  interpolate(lerpFactor: number = 0.2): void {
    for (const entity of this.peers.values()) {
      entity.sprite.x += (entity.targetX - entity.sprite.x) * lerpFactor;
      entity.sprite.y += (entity.targetY - entity.sprite.y) * lerpFactor;

      entity.label.x = entity.sprite.x;
      entity.label.y = entity.sprite.y - 24;

      // HP bar follows sprite
      const hpRatio = entity.maxHp > 0 ? entity.hp / entity.maxHp : 0;
      entity.hpBarBg.x = entity.sprite.x;
      entity.hpBarBg.y = entity.sprite.y + 20;
      entity.hpBar.x = entity.sprite.x - (HP_BAR_WIDTH * (1 - hpRatio)) / 2;
      entity.hpBar.y = entity.sprite.y + 20;
      entity.hpBar.width = HP_BAR_WIDTH * hpRatio;
      entity.hpBar.setFillStyle(hpRatio > 0.5 ? 0x22c55e : hpRatio > 0.25 ? 0xf59e0b : 0xef4444);

      // Crown follows
      if (entity.crown) {
        entity.crown.x = entity.sprite.x;
        entity.crown.y = entity.sprite.y - 36;
      }
    }
  }

  removePeer(peerId: string): void {
    const entity = this.peers.get(peerId);
    if (entity) {
      entity.sprite.destroy();
      entity.label.destroy();
      entity.hpBar.destroy();
      entity.hpBarBg.destroy();
      entity.crown?.destroy();
      this.peers.delete(peerId);
    }
  }

  get peerCount(): number {
    return this.peers.size;
  }

  getPeerIds(): Set<string> {
    return new Set(this.peers.keys());
  }

  setHostIndicator(hostPeerId: string): void {
    // Remove all existing crowns
    for (const entity of this.peers.values()) {
      if (entity.crown) {
        entity.crown.destroy();
        delete entity.crown;
      }
    }

    const hostEntity = this.peers.get(hostPeerId);
    if (hostEntity) {
      const crown = this.scene.add.text(hostEntity.sprite.x, hostEntity.sprite.y - 36, "👑", {
        fontSize: "12px",
      });
      crown.setOrigin(0.5, 1);
      crown.setDepth(8);
      hostEntity.crown = crown;
    }
  }

  // ===================== RESOURCES =====================

  syncResources(resources: Record<string, ResourceState>): void {
    const currentIds = new Set(Object.keys(resources));

    // Remove resources no longer in host state
    for (const [id, entity] of this.resources) {
      if (!currentIds.has(id)) {
        entity.sprite.destroy();
        entity.hpBar.destroy();
        entity.hpBarBg.destroy();
        this.resources.delete(id);
      }
    }

    // Add/update resources
    for (const [id, res] of Object.entries(resources)) {
      let entity = this.resources.get(id);

      if (!entity) {
        const textureKey = res.type === "tree" ? "tree" : "rock";
        const sprite = this.scene.add.image(res.x, res.y, textureKey);
        sprite.setDepth(3);

        const hpBarBg = this.scene.add.rectangle(res.x, res.y + 28, HP_BAR_WIDTH, HP_BAR_HEIGHT, 0x1f2937);
        hpBarBg.setDepth(4);

        const hpBar = this.scene.add.rectangle(res.x, res.y + 28, HP_BAR_WIDTH, HP_BAR_HEIGHT, 0x22c55e);
        hpBar.setDepth(5);

        entity = { sprite, hpBar, hpBarBg, type: res.type };
        this.resources.set(id, entity);
      }

      // Update HP bar
      const hpRatio = res.maxHp > 0 ? res.hp / res.maxHp : 0;
      entity.hpBar.width = HP_BAR_WIDTH * hpRatio;
      entity.hpBar.setFillStyle(hpRatio > 0.5 ? 0x22c55e : hpRatio > 0.25 ? 0xf59e0b : 0xef4444);

      // If dead resource, show stump/rubble
      if (res.hp <= 0) {
        entity.sprite.setAlpha(0.3);
        entity.hpBar.setVisible(false);
        entity.hpBarBg.setVisible(false);
      } else {
        entity.sprite.setAlpha(1);
        entity.hpBar.setVisible(true);
        entity.hpBarBg.setVisible(true);
      }
    }
  }

  /** Find the nearest resource or peer within attack range of (x, y) */
  findNearestTarget(x: number, y: number, range: number, localPeerId: string): string | null {
    let nearestId: string | null = null;
    let nearestDist = range;

    // Check peers
    for (const [peerId, entity] of this.peers) {
      if (peerId === localPeerId) continue;
      const dist = this.dist(x, y, entity.sprite.x, entity.sprite.y);
      if (dist < nearestDist) {
        nearestDist = dist;
        nearestId = peerId;
      }
    }

    // Check resources
    for (const [resId, entity] of this.resources) {
      const dist = this.dist(x, y, entity.sprite.x, entity.sprite.y);
      if (dist < nearestDist) {
        nearestDist = dist;
        nearestId = resId;
      }
    }

    return nearestId;
  }

  // ===================== LOOT BAGS =====================

  syncLoot(loot: Record<string, DroppedLootState>): void {
    const currentIds = new Set(Object.keys(loot));

    // Remove loot no longer present
    for (const [id, entity] of this.lootBags) {
      if (!currentIds.has(id)) {
        entity.glow.destroy();
        entity.sprite.destroy();
        entity.label.destroy();
        this.lootBags.delete(id);
      }
    }

    // Add new loot bags
    for (const [id, bag] of Object.entries(loot)) {
      if (this.lootBags.has(id)) continue;

      const sprite = this.scene.add.image(bag.x, bag.y, "loot_bag");
      sprite.setDepth(4);

      const itemCount = bag.items.reduce((sum, i) => sum + i.amount, 0);
      const label = this.scene.add.text(bag.x, bag.y - 16, `💰 ×${itemCount}`, {
        fontSize: "9px",
        color: "#fbbf24",
        fontFamily: "'Press Start 2P', monospace",
        backgroundColor: "#00000088",
        padding: { x: 2, y: 1 },
      });
      label.setOrigin(0.5, 1);
      label.setDepth(5);

      // Pulsing glow animation
      const glow = this.scene.tweens.add({
        targets: sprite,
        alpha: { from: 1, to: 0.5 },
        y: { from: bag.y, to: bag.y - 3 },
        duration: 800,
        yoyo: true,
        repeat: -1,
        ease: "Sine.easeInOut",
      });

      this.lootBags.set(id, { sprite, label, glow });
    }
  }

  /** Find the nearest loot bag within range */
  findNearestLoot(x: number, y: number, range: number): string | null {
    let nearestId: string | null = null;
    let nearestDist = range;

    for (const [lootId, entity] of this.lootBags) {
      const dist = this.dist(x, y, entity.sprite.x, entity.sprite.y);
      if (dist < nearestDist) {
        nearestDist = dist;
        nearestId = lootId;
      }
    }

    return nearestId;
  }

  // ===================== FULL STATE SYNC =====================

  /**
   * Called from GameScene on every state_sync to sync all remote players.
   * This ensures players who died or left are removed.
   */
  syncPlayers(players: Record<string, PlayerState>, localPeerId: string): void {
    const hostPlayerIds = new Set(
      Object.keys(players).filter((id) => id !== localPeerId)
    );

    // Remove peers not in host state at all
    for (const peerId of this.peers.keys()) {
      if (!hostPlayerIds.has(peerId)) {
        this.removePeer(peerId);
      }
    }

    // Update existing/add new
    for (const [peerId, ps] of Object.entries(players)) {
      if (peerId === localPeerId) continue;

      if (!ps.alive) {
        // Show dead player (ghost texture)
        const entity = this.peers.get(peerId);
        if (entity && entity.alive) {
          entity.alive = false;
          entity.sprite.setTexture("player_dead");
          entity.sprite.setAlpha(0.5);
          entity.hpBar.setVisible(false);
          entity.hpBarBg.setVisible(false);
        } else if (!entity) {
          // Create ghost placeholder for dead player
          this.updatePeerPosition(peerId, ps.x, ps.y, 0, ps.maxHp);
          const newEntity = this.peers.get(peerId);
          if (newEntity) {
            newEntity.alive = false;
            newEntity.sprite.setTexture("player_dead");
            newEntity.sprite.setAlpha(0.5);
            newEntity.hpBar.setVisible(false);
            newEntity.hpBarBg.setVisible(false);
          }
        }
        continue;
      }

      // Player is alive
      const entity = this.peers.get(peerId);
      if (entity && !entity.alive) {
        // Revive: restore texture
        entity.alive = true;
        entity.sprite.setTexture(getRemotePlayerTextureKey(this.colorIndex));
        entity.sprite.setAlpha(1);
        entity.hpBar.setVisible(true);
        entity.hpBarBg.setVisible(true);
      }

      this.updatePeerPosition(peerId, ps.x, ps.y, ps.hp, ps.maxHp);
    }
  }

  // ===================== Helpers =====================

  private dist(x1: number, y1: number, x2: number, y2: number): number {
    const dx = x1 - x2;
    const dy = y1 - y2;
    return Math.sqrt(dx * dx + dy * dy);
  }
}
