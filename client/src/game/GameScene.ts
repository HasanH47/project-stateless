/**
 * GameScene.ts
 *
 * Main Phaser Scene for Project Stateless.
 *
 * Sprint 5: Pixel-art sprites, polished HUD, respawn system,
 *           environment grass/flower decorations, resource respawn support.
 */

import Phaser from "phaser";
import { EntityManager } from "./EntityManager";
import { HostStateController } from "./state/HostStateController";
import { PeerReconciliation } from "./state/PeerReconciliation";
import { createGameTextures } from "./SpriteFactory";
import type { ChunkState } from "./state/GameState";
import type { P2PClient, DataMessage } from "../network/P2PClient";

// --- Constants ---
const CHUNK_SIZE = 800;
const GRID_CELL = 40;
const PLAYER_SPEED = 200;
const SYNC_INTERVAL_MS = 66;
const ATTACK_RANGE = 60;
const LOOT_RANGE = 50;

export class GameScene extends Phaser.Scene {
  // Injected
  public p2pClient!: P2PClient;
  public localPeerId!: string;

  // Player visuals
  private player!: Phaser.GameObjects.Image;
  private playerLabel!: Phaser.GameObjects.Text;
  private hostCrown!: Phaser.GameObjects.Text;
  private localHpBarBg!: Phaser.GameObjects.Rectangle;
  private localHpBar!: Phaser.GameObjects.Rectangle;

  // Input
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd!: Record<"W" | "A" | "S" | "D", Phaser.Input.Keyboard.Key>;
  private keyAttack!: Phaser.Input.Keyboard.Key;
  private keyLoot!: Phaser.Input.Keyboard.Key;
  private keyRespawn!: Phaser.Input.Keyboard.Key;

  // Managers
  private entityManager!: EntityManager;
  private hostController: HostStateController | null = null;
  private peerReconciliation!: PeerReconciliation;

  // State tracking
  private lastSyncTime = 0;
  private lastSentX = 0;
  private lastSentY = 0;
  private _isHost = false;
  private localHp = 100;
  private localMaxHp = 100;
  private alive = true;

  // HUD
  private hudBg!: Phaser.GameObjects.Rectangle;
  private peerCountText!: Phaser.GameObjects.Text;
  private roleText!: Phaser.GameObjects.Text;
  private hpText!: Phaser.GameObjects.Text;
  private hpBarHudBg!: Phaser.GameObjects.Rectangle;
  private hpBarHud!: Phaser.GameObjects.Rectangle;
  private inventoryText!: Phaser.GameObjects.Text;

  // Death / Respawn UI
  private deathOverlay: Phaser.GameObjects.Rectangle | null = null;
  private deathText: Phaser.GameObjects.Text | null = null;
  private respawnHint: Phaser.GameObjects.Text | null = null;

  constructor() {
    super({ key: "GameScene" });
  }

  create(): void {
    // Generate all pixel art textures
    createGameTextures(this);

    // Draw world
    this.drawChunkGrid();
    this.scatterDecorations();

    const cx = CHUNK_SIZE / 2;
    const cy = CHUNK_SIZE / 2;

    // --- Local player (sprite!) ---
    this.player = this.add.image(cx, cy, "player_local");
    this.player.setDepth(10);

    this.playerLabel = this.add.text(cx, cy - 26, `YOU (${this.localPeerId.slice(0, 8)})`, {
      fontSize: "9px", color: "#e9d5ff",
      fontFamily: "'Press Start 2P', monospace",
      backgroundColor: "#1e1b4b99", padding: { x: 4, y: 2 },
    });
    this.playerLabel.setOrigin(0.5, 1).setDepth(11);

    this.hostCrown = this.add.text(cx, cy - 38, "👑", { fontSize: "14px" });
    this.hostCrown.setOrigin(0.5, 1).setDepth(12).setVisible(false);

    // Local HP bar (above world)
    this.localHpBarBg = this.add.rectangle(cx, cy + 22, 30, 4, 0x1f2937).setDepth(10);
    this.localHpBar = this.add.rectangle(cx, cy + 22, 30, 4, 0x22c55e).setDepth(11);

    // Camera
    this.cameras.main.setBounds(0, 0, CHUNK_SIZE, CHUNK_SIZE);
    this.cameras.main.startFollow(this.player, true, 0.1, 0.1);
    this.cameras.main.setBackgroundColor("#1a1a2e");

    // Input
    this.cursors = this.input.keyboard!.createCursorKeys();
    this.wasd = {
      W: this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      A: this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      S: this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      D: this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.D),
    };
    this.keyAttack = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
    this.keyLoot = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.E);
    this.keyRespawn = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.R);

    // Entity manager
    this.entityManager = new EntityManager(this);

    // Peer reconciliation
    this.peerReconciliation = new PeerReconciliation(this.localPeerId);
    this.peerReconciliation.onCorrection = (x, y) => {
      this.player.x = x;
      this.player.y = y;
    };
    this.peerReconciliation.onPeerUpdate = (peerId, x, y) => {
      this.entityManager.updatePeerPosition(peerId, x, y);
    };
    this.peerReconciliation.onPeerRemoved = (peerId) => {
      this.entityManager.removePeer(peerId);
    };
    this.peerReconciliation.onHostChanged = (hostId) => {
      this.entityManager.setHostIndicator(hostId);
    };

    // --- Polished HUD ---
    this.createHUD();

    console.log("[GameScene] Sprint 5 scene created.");
  }

  update(time: number, _delta: number): void {
    // Respawn check (works even when dead)
    if (!this.alive && Phaser.Input.Keyboard.JustDown(this.keyRespawn)) {
      this.requestRespawn();
    }

    if (!this.alive) return; // Dead players can't do anything else

    // --- Movement ---
    let vx = 0, vy = 0;

    if (this.cursors.left.isDown || this.wasd.A.isDown) vx = -PLAYER_SPEED;
    else if (this.cursors.right.isDown || this.wasd.D.isDown) vx = PLAYER_SPEED;
    if (this.cursors.up.isDown || this.wasd.W.isDown) vy = -PLAYER_SPEED;
    else if (this.cursors.down.isDown || this.wasd.S.isDown) vy = PLAYER_SPEED;

    if (vx !== 0 && vy !== 0) {
      const f = 1 / Math.SQRT2;
      vx *= f;
      vy *= f;
    }

    const dt = _delta / 1000;
    this.player.x = Phaser.Math.Clamp(this.player.x + vx * dt, 16, CHUNK_SIZE - 16);
    this.player.y = Phaser.Math.Clamp(this.player.y + vy * dt, 16, CHUNK_SIZE - 16);

    // Update player visuals position
    this.playerLabel.x = this.player.x;
    this.playerLabel.y = this.player.y - 26;
    this.hostCrown.x = this.player.x;
    this.hostCrown.y = this.player.y - 38;
    this.localHpBarBg.x = this.player.x;
    this.localHpBarBg.y = this.player.y + 22;
    this.localHpBar.y = this.player.y + 22;

    // Local HP bar
    const hpRatio = this.localMaxHp > 0 ? this.localHp / this.localMaxHp : 0;
    this.localHpBar.width = 30 * hpRatio;
    this.localHpBar.x = this.player.x - (30 * (1 - hpRatio)) / 2;
    this.localHpBar.setFillStyle(hpRatio > 0.5 ? 0x22c55e : hpRatio > 0.25 ? 0xf59e0b : 0xef4444);

    // --- Attack (SPACE) ---
    if (Phaser.Input.Keyboard.JustDown(this.keyAttack)) {
      const targetId = this.entityManager.findNearestTarget(
        this.player.x, this.player.y, ATTACK_RANGE, this.localPeerId
      );
      if (targetId) {
        this.showAttackFlash();
        if (this._isHost && this.hostController) {
          this.hostController.handlePeerMessage(this.localPeerId, {
            type: "attack_request",
            targetId,
          });
        } else {
          this.p2pClient.broadcast({ type: "attack_request", targetId });
        }
      }
    }

    // --- Loot (E) ---
    if (Phaser.Input.Keyboard.JustDown(this.keyLoot)) {
      const lootId = this.entityManager.findNearestLoot(this.player.x, this.player.y, LOOT_RANGE);
      if (lootId) {
        if (this._isHost && this.hostController) {
          this.hostController.handlePeerMessage(this.localPeerId, {
            type: "loot_request",
            lootId,
          });
        } else {
          this.p2pClient.broadcast({ type: "loot_request", lootId });
        }
      }
    }

    // --- Host vs Peer sync ---
    if (this._isHost && this.hostController) {
      this.hostController.updateLocalPlayer(
        this.localPeerId,
        Math.round(this.player.x),
        Math.round(this.player.y)
      );

      // HOST: render own state locally (Host doesn't receive state_sync from itself)
      const hostState = this.hostController.getState();
      this.entityManager.syncResources(hostState.resources);
      this.entityManager.syncLoot(hostState.loot);
      this.entityManager.syncPlayers(hostState.players, this.localPeerId);

      // Update local HP & inventory from own state
      const myState = hostState.players[this.localPeerId];
      if (myState) {
        this.localHp = myState.hp;
        this.localMaxHp = myState.maxHp;
        if (myState.inventory.length > 0) {
          const inv = myState.inventory.map((i) => `${i.type}×${i.amount}`).join(", ");
          this.inventoryText.setText(`🎒 ${inv}`);
        } else {
          this.inventoryText.setText("🎒 (empty)");
        }

        // Check if Host died
        if (!myState.alive && this.alive) {
          this.handleLocalDeath();
        }
      }
    } else if (time - this.lastSyncTime >= SYNC_INTERVAL_MS) {
      const x = Math.round(this.player.x);
      const y = Math.round(this.player.y);
      if (x !== this.lastSentX || y !== this.lastSentY) {
        this.p2pClient.broadcast({ type: "move_request", x, y });
        this.lastSentX = x;
        this.lastSentY = y;
      }
      this.lastSyncTime = time;
    }

    // Interpolate remote peers
    this.entityManager.interpolate(0.15);

    // Update HUD
    this.updateHUD();
  }

  // ===================== Public API =====================

  handleDataMessage(fromPeerId: string, msg: DataMessage): void {
    // Host handles peer messages
    if (this._isHost && this.hostController) {
      this.hostController.handlePeerMessage(fromPeerId, msg);
    }

    // Everyone processes these events:
    if (msg.type === "state_sync") {
      const state = msg.state as ChunkState;

      if (!this._isHost) {
        this.peerReconciliation.reconcile(
          state, this.player.x, this.player.y,
          this.entityManager.getPeerIds()
        );
      }

      // Sync resources & loot visuals from host state
      this.entityManager.syncResources(state.resources);
      this.entityManager.syncLoot(state.loot);
      this.entityManager.syncPlayers(state.players, this.localPeerId);

      // Update local HP from host state
      const myState = state.players[this.localPeerId];
      if (myState) {
        this.localHp = myState.hp;
        this.localMaxHp = myState.maxHp;

        if (!myState.alive && this.alive) {
          this.handleLocalDeath();
        }

        // Handle respawn from host
        if (myState.alive && !this.alive) {
          this.handleLocalRespawn(myState.x, myState.y);
        }

        // Update inventory HUD
        if (myState.inventory.length > 0) {
          const inv = myState.inventory.map((i) => `${i.type}×${i.amount}`).join(", ");
          this.inventoryText.setText(`🎒 ${inv}`);
        } else {
          this.inventoryText.setText("🎒 (empty)");
        }
      }
    }

    if (msg.type === "damage_event") {
      const targetId = msg.targetId as string;
      const damage = msg.damage as number;
      if (targetId === this.localPeerId) {
        this.localHp = msg.remainingHp as number;
        this.showDamageNumber(this.player.x, this.player.y, damage);
      }
    }

    if (msg.type === "position_correction" && !this._isHost) {
      this.peerReconciliation.handlePositionCorrection(
        msg.x as number, msg.y as number
      );
    }

    if (msg.type === "player_died") {
      const diedId = msg.peerId as string;
      if (diedId === this.localPeerId) {
        this.handleLocalDeath();
      }
    }
  }

  handlePeerConnected(peerId: string): void {
    if (this._isHost && this.hostController) {
      this.hostController.addPlayer(peerId, CHUNK_SIZE / 2, CHUNK_SIZE / 2);
    }
  }

  handlePeerDisconnected(peerId: string): void {
    if (this._isHost && this.hostController) {
      this.hostController.removePlayer(peerId);
    }
    this.entityManager.removePeer(peerId);
  }

  becomeHost(chunkId: string): void {
    if (this._isHost) return;
    this._isHost = true;
    this.hostCrown.setVisible(true);

    const lastState = this.peerReconciliation.getLastHostState() ?? undefined;
    this.hostController = new HostStateController(chunkId, this.localPeerId, this.p2pClient);
    this.hostController.start(lastState);
    this.hostController.updateLocalPlayer(
      this.localPeerId,
      Math.round(this.player.x),
      Math.round(this.player.y)
    );

    console.log("[GameScene] 👑 Promoted to HOST");
  }

  resignHost(): void {
    if (!this._isHost) return;
    this._isHost = false;
    this.hostCrown.setVisible(false);
    this.hostController?.stop();
    this.hostController = null;
  }

  get isHost(): boolean {
    return this._isHost;
  }

  // ===================== Private: HUD =====================

  private createHUD(): void {
    const HUD_X = 8;
    const HUD_Y = 8;
    const HUD_W = 200;
    const HUD_H = 110;

    // Semi-transparent background panel
    this.hudBg = this.add.rectangle(HUD_X + HUD_W / 2, HUD_Y + HUD_H / 2, HUD_W, HUD_H, 0x0f0f2e, 0.85);
    this.hudBg.setScrollFactor(0).setDepth(99);
    this.hudBg.setStrokeStyle(1, 0x3b82f6, 0.5);

    // Title
    this.add.text(HUD_X + 8, HUD_Y + 6, "⚔ Project Stateless", {
      fontSize: "9px", color: "#60a5fa",
      fontFamily: "'Press Start 2P', monospace",
    }).setScrollFactor(0).setDepth(100);

    // Peer count
    this.peerCountText = this.add.text(HUD_X + 8, HUD_Y + 24, "Peers: 0", {
      fontSize: "8px", color: "#a3a3a3",
      fontFamily: "'Press Start 2P', monospace",
    }).setScrollFactor(0).setDepth(100);

    // Role
    this.roleText = this.add.text(HUD_X + 100, HUD_Y + 24, "PEER", {
      fontSize: "8px", color: "#a3a3a3",
      fontFamily: "'Press Start 2P', monospace",
    }).setScrollFactor(0).setDepth(100);

    // HP text
    this.hpText = this.add.text(HUD_X + 8, HUD_Y + 42, "HP: 100/100", {
      fontSize: "8px", color: "#22c55e",
      fontFamily: "'Press Start 2P', monospace",
    }).setScrollFactor(0).setDepth(100);

    // HP bar in HUD
    this.hpBarHudBg = this.add.rectangle(HUD_X + 8 + 90, HUD_Y + 58, 100, 8, 0x1f2937);
    this.hpBarHudBg.setOrigin(0, 0.5).setScrollFactor(0).setDepth(100);
    this.hpBarHud = this.add.rectangle(HUD_X + 8 + 90, HUD_Y + 58, 100, 8, 0x22c55e);
    this.hpBarHud.setOrigin(0, 0.5).setScrollFactor(0).setDepth(101);

    // HP bar label
    this.add.text(HUD_X + 8, HUD_Y + 54, "❤️", {
      fontSize: "10px",
    }).setScrollFactor(0).setDepth(100);

    // Inventory
    this.inventoryText = this.add.text(HUD_X + 8, HUD_Y + 72, "🎒 (empty)", {
      fontSize: "8px", color: "#d4d4d4",
      fontFamily: "'Press Start 2P', monospace",
      wordWrap: { width: HUD_W - 16 },
    }).setScrollFactor(0).setDepth(100);

    // Controls hint (bottom-left panel)
    const ctrlBg = this.add.rectangle(108, 580, 210, 28, 0x0f0f2e, 0.7);
    ctrlBg.setScrollFactor(0).setDepth(99);
    ctrlBg.setStrokeStyle(1, 0x374151, 0.5);

    this.add.text(10, 572, "[WASD] Move [SPACE] Attack [E] Loot [R] Respawn", {
      fontSize: "7px", color: "#6b7280",
      fontFamily: "'Press Start 2P', monospace",
    }).setScrollFactor(0).setDepth(100);
  }

  private updateHUD(): void {
    this.peerCountText.setText(`Peers: ${this.entityManager.peerCount}`);
    this.roleText.setText(this._isHost ? "👑 HOST" : "PEER");

    const hpColor = this.localHp > 50 ? "#22c55e" : this.localHp > 25 ? "#f59e0b" : "#ef4444";
    this.hpText.setText(`HP: ${this.localHp}/${this.localMaxHp}`);
    this.hpText.setColor(hpColor);

    // HUD HP bar
    const hpRatio = this.localMaxHp > 0 ? this.localHp / this.localMaxHp : 0;
    this.hpBarHud.width = 100 * hpRatio;
    this.hpBarHud.setFillStyle(hpRatio > 0.5 ? 0x22c55e : hpRatio > 0.25 ? 0xf59e0b : 0xef4444);
  }

  // ===================== Private: Death / Respawn =====================

  private handleLocalDeath(): void {
    if (!this.alive) return;
    this.alive = false;
    console.log("[GameScene] 💀 YOU DIED");

    // Gray out player sprite
    this.player.setTexture("player_dead");
    this.player.setAlpha(0.5);

    // Death overlay
    const cam = this.cameras.main;
    this.deathOverlay = this.add.rectangle(
      cam.width / 2, cam.height / 2, cam.width, cam.height, 0x000000, 0.7
    );
    this.deathOverlay.setScrollFactor(0).setDepth(200);

    this.deathText = this.add.text(cam.width / 2, cam.height / 2 - 40, "💀 YOU DIED", {
      fontSize: "24px", color: "#ef4444",
      fontFamily: "'Press Start 2P', monospace",
      fontStyle: "bold",
    });
    this.deathText.setOrigin(0.5).setScrollFactor(0).setDepth(201);

    // Pulsing death text
    this.tweens.add({
      targets: this.deathText,
      alpha: { from: 1, to: 0.5 },
      duration: 1000,
      yoyo: true,
      repeat: -1,
    });

    this.add.text(cam.width / 2, cam.height / 2 + 10, "Your items have dropped as loot.", {
      fontSize: "10px", color: "#a3a3a3",
      fontFamily: "'Press Start 2P', monospace",
    }).setOrigin(0.5).setScrollFactor(0).setDepth(201);

    this.respawnHint = this.add.text(cam.width / 2, cam.height / 2 + 50, "Press [R] to Respawn", {
      fontSize: "12px", color: "#60a5fa",
      fontFamily: "'Press Start 2P', monospace",
      fontStyle: "bold",
    });
    this.respawnHint.setOrigin(0.5).setScrollFactor(0).setDepth(201);

    // Pulsing respawn hint
    this.tweens.add({
      targets: this.respawnHint,
      alpha: { from: 1, to: 0.3 },
      duration: 600,
      yoyo: true,
      repeat: -1,
    });
  }

  private requestRespawn(): void {
    console.log("[GameScene] 🔄 Requesting respawn...");
    if (this._isHost && this.hostController) {
      // Host handles its own respawn
      this.hostController.handlePeerMessage(this.localPeerId, {
        type: "respawn_request",
      });
      // Immediately process the respawn locally
      const myState = this.hostController.getState().players[this.localPeerId];
      if (myState && myState.alive) {
        this.handleLocalRespawn(myState.x, myState.y);
      }
    } else {
      this.p2pClient.broadcast({ type: "respawn_request" });
    }
  }

  private handleLocalRespawn(newX: number, newY: number): void {
    if (this.alive) return;
    this.alive = true;
    this.localHp = this.localMaxHp;
    console.log(`[GameScene] 🔄 RESPAWNED at (${Math.round(newX)}, ${Math.round(newY)})`);

    // Restore player visuals
    this.player.setTexture("player_local");
    this.player.setAlpha(1);
    this.player.x = newX;
    this.player.y = newY;

    // Clean up death UI
    if (this.deathOverlay) {
      this.deathOverlay.destroy();
      this.deathOverlay = null;
    }
    if (this.deathText) {
      this.deathText.destroy();
      this.deathText = null;
    }
    if (this.respawnHint) {
      this.respawnHint.destroy();
      this.respawnHint = null;
    }

    // Spawn flash effect
    const flash = this.add.circle(newX, newY, 40, 0x60a5fa, 0.6);
    flash.setDepth(15);
    this.tweens.add({
      targets: flash,
      alpha: 0,
      scaleX: 2.5,
      scaleY: 2.5,
      duration: 400,
      onComplete: () => flash.destroy(),
    });
  }

  // ===================== Private: Visual Effects =====================

  private showAttackFlash(): void {
    const flash = this.add.circle(this.player.x + 20, this.player.y, 8, 0xfbbf24, 0.8);
    flash.setDepth(15);
    this.tweens.add({
      targets: flash,
      alpha: 0,
      scaleX: 2,
      scaleY: 2,
      duration: 200,
      onComplete: () => flash.destroy(),
    });
  }

  private showDamageNumber(x: number, y: number, damage: number): void {
    const txt = this.add.text(x, y - 20, `-${damage}`, {
      fontSize: "14px", color: "#ef4444",
      fontFamily: "'Press Start 2P', monospace",
      fontStyle: "bold",
    });
    txt.setOrigin(0.5).setDepth(50);
    this.tweens.add({
      targets: txt,
      y: y - 50,
      alpha: 0,
      duration: 600,
      onComplete: () => txt.destroy(),
    });
  }

  // ===================== Private: World Drawing =====================

  private drawChunkGrid(): void {
    const graphics = this.add.graphics();
    // Subtle grid
    graphics.lineStyle(1, 0x1f2937, 0.2);
    for (let x = 0; x <= CHUNK_SIZE; x += GRID_CELL) {
      graphics.moveTo(x, 0);
      graphics.lineTo(x, CHUNK_SIZE);
    }
    for (let y = 0; y <= CHUNK_SIZE; y += GRID_CELL) {
      graphics.moveTo(0, y);
      graphics.lineTo(CHUNK_SIZE, y);
    }
    graphics.strokePath();

    // Chunk border (glowing edge)
    graphics.lineStyle(3, 0x3b82f6, 0.4);
    graphics.strokeRect(0, 0, CHUNK_SIZE, CHUNK_SIZE);
    graphics.lineStyle(1, 0x60a5fa, 0.15);
    graphics.strokeRect(2, 2, CHUNK_SIZE - 4, CHUNK_SIZE - 4);
  }

  /** Scatter grass & flowers to make the world feel alive */
  private scatterDecorations(): void {
    const textureKeys = ["grass_1", "grass_2", "flower_1"];
    const count = 60;
    for (let i = 0; i < count; i++) {
      const key = textureKeys[Math.floor(Math.random() * textureKeys.length)];
      const x = 20 + Math.random() * (CHUNK_SIZE - 40);
      const y = 20 + Math.random() * (CHUNK_SIZE - 40);
      const deco = this.add.image(x, y, key);
      deco.setDepth(1);
      deco.setAlpha(0.5 + Math.random() * 0.3);
    }
  }
}
