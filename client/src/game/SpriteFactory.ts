/**
 * SpriteFactory.ts
 *
 * Generates pixel-art textures at runtime using Phaser Graphics.
 * No external asset files needed — everything is drawn procedurally.
 *
 * Sprint 5: Replaces colored rectangles with proper game sprites.
 */

import Phaser from "phaser";

// Pixel scale: each "pixel" in our art is this many screen pixels
const PX = 2;

/**
 * Call once during Scene.create() to register all textures.
 */
export function createGameTextures(scene: Phaser.Scene): void {
  createPlayerTexture(scene, "player_local", 0x7c3aed, 0x6d28d9);
  createPlayerTexture(scene, "player_remote_0", 0x3b82f6, 0x2563eb);
  createPlayerTexture(scene, "player_remote_1", 0xef4444, 0xdc2626);
  createPlayerTexture(scene, "player_remote_2", 0x22c55e, 0x16a34a);
  createPlayerTexture(scene, "player_remote_3", 0xf59e0b, 0xd97706);
  createPlayerTexture(scene, "player_remote_4", 0xa855f7, 0x9333ea);
  createPlayerTexture(scene, "player_remote_5", 0xec4899, 0xdb2777);
  createTreeTexture(scene);
  createRockTexture(scene);
  createLootBagTexture(scene);
  createTreeStumpTexture(scene);
  createGrassTextures(scene);
  createDeadPlayerTexture(scene);
}

/** 16×16 pixel character with body, head, eyes, arms, legs */
function createPlayerTexture(scene: Phaser.Scene, key: string, bodyColor: number, darkColor: number): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  const W = 16 * PX;
  const H = 16 * PX;

  // Body (torso) — 6x5 centered
  g.fillStyle(bodyColor);
  g.fillRect(5 * PX, 5 * PX, 6 * PX, 5 * PX);

  // Head — 6x4 centered on top
  g.fillStyle(0xfbbf24); // skin
  g.fillRect(5 * PX, 1 * PX, 6 * PX, 4 * PX);

  // Eyes
  g.fillStyle(0x1e1b4b);
  g.fillRect(6 * PX, 2 * PX, 1 * PX, 1 * PX);
  g.fillRect(9 * PX, 2 * PX, 1 * PX, 1 * PX);

  // Mouth
  g.fillStyle(0xdc2626);
  g.fillRect(7 * PX, 4 * PX, 2 * PX, 1 * PX);

  // Arms
  g.fillStyle(darkColor);
  g.fillRect(3 * PX, 5 * PX, 2 * PX, 4 * PX);
  g.fillRect(11 * PX, 5 * PX, 2 * PX, 4 * PX);

  // Legs
  g.fillStyle(0x1e3a5f);
  g.fillRect(5 * PX, 10 * PX, 2 * PX, 4 * PX);
  g.fillRect(9 * PX, 10 * PX, 2 * PX, 4 * PX);

  // Shoes
  g.fillStyle(0x78350f);
  g.fillRect(5 * PX, 14 * PX, 2 * PX, 1 * PX);
  g.fillRect(9 * PX, 14 * PX, 2 * PX, 1 * PX);

  g.generateTexture(key, W, H);
  g.destroy();
}

/** 20×24 pine tree */
function createTreeTexture(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  const W = 20 * PX;
  const H = 24 * PX;

  // Trunk
  g.fillStyle(0x78350f);
  g.fillRect(8 * PX, 16 * PX, 4 * PX, 8 * PX);

  // Leaves layers (triangle-ish)
  g.fillStyle(0x15803d);
  g.fillRect(3 * PX, 12 * PX, 14 * PX, 4 * PX);

  g.fillStyle(0x16a34a);
  g.fillRect(4 * PX, 8 * PX, 12 * PX, 4 * PX);

  g.fillStyle(0x22c55e);
  g.fillRect(5 * PX, 4 * PX, 10 * PX, 4 * PX);

  g.fillStyle(0x4ade80);
  g.fillRect(7 * PX, 1 * PX, 6 * PX, 3 * PX);

  // Top cap
  g.fillStyle(0x86efac);
  g.fillRect(9 * PX, 0, 2 * PX, 1 * PX);

  g.generateTexture("tree", W, H);
  g.destroy();
}

/** Tree stump (dead tree waiting to respawn) */
function createTreeStumpTexture(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  const W = 12 * PX;
  const H = 10 * PX;

  // Stump base
  g.fillStyle(0x78350f);
  g.fillRect(2 * PX, 4 * PX, 8 * PX, 6 * PX);

  // Rings
  g.fillStyle(0xa16207);
  g.fillRect(4 * PX, 4 * PX, 4 * PX, 2 * PX);

  // Top (cut)
  g.fillStyle(0xd4a574);
  g.fillRect(2 * PX, 3 * PX, 8 * PX, 1 * PX);

  g.generateTexture("tree_stump", W, H);
  g.destroy();
}

/** 14×14 rock with shading */
function createRockTexture(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  const W = 14 * PX;
  const H = 14 * PX;

  // Base shape
  g.fillStyle(0x78716c);
  g.fillRect(2 * PX, 4 * PX, 10 * PX, 8 * PX);
  g.fillRect(3 * PX, 3 * PX, 8 * PX, 1 * PX);
  g.fillRect(3 * PX, 12 * PX, 8 * PX, 1 * PX);

  // Highlight (top-left)
  g.fillStyle(0xa8a29e);
  g.fillRect(3 * PX, 4 * PX, 4 * PX, 3 * PX);

  // Shadow (bottom-right)
  g.fillStyle(0x57534e);
  g.fillRect(7 * PX, 9 * PX, 4 * PX, 3 * PX);

  // Cracks
  g.fillStyle(0x44403c);
  g.fillRect(5 * PX, 6 * PX, 1 * PX, 2 * PX);
  g.fillRect(8 * PX, 5 * PX, 1 * PX, 3 * PX);

  g.generateTexture("rock", W, H);
  g.destroy();
}

/** Loot bag with gold shimmer */
function createLootBagTexture(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  const W = 12 * PX;
  const H = 12 * PX;

  // Bag body
  g.fillStyle(0x92400e);
  g.fillRect(2 * PX, 4 * PX, 8 * PX, 7 * PX);

  // Bag top (tied part)
  g.fillStyle(0xb45309);
  g.fillRect(3 * PX, 2 * PX, 6 * PX, 2 * PX);

  // Tie knot
  g.fillStyle(0xfbbf24);
  g.fillRect(5 * PX, 1 * PX, 2 * PX, 1 * PX);

  // Gold coins peeking out
  g.fillStyle(0xfcd34d);
  g.fillRect(4 * PX, 4 * PX, 2 * PX, 2 * PX);
  g.fillRect(7 * PX, 5 * PX, 2 * PX, 2 * PX);

  g.generateTexture("loot_bag", W, H);
  g.destroy();
}

/** Small grass patches for terrain decoration */
function createGrassTextures(scene: Phaser.Scene): void {
  // Grass patch 1
  const g1 = scene.make.graphics({ x: 0, y: 0 }, false);
  g1.fillStyle(0x166534, 0.4);
  g1.fillRect(0, 2 * PX, 1 * PX, 3 * PX);
  g1.fillRect(2 * PX, 1 * PX, 1 * PX, 4 * PX);
  g1.fillRect(4 * PX, 0, 1 * PX, 5 * PX);
  g1.fillRect(6 * PX, 2 * PX, 1 * PX, 3 * PX);
  g1.generateTexture("grass_1", 8 * PX, 6 * PX);
  g1.destroy();

  // Grass patch 2
  const g2 = scene.make.graphics({ x: 0, y: 0 }, false);
  g2.fillStyle(0x15803d, 0.3);
  g2.fillRect(1 * PX, 1 * PX, 1 * PX, 3 * PX);
  g2.fillRect(3 * PX, 0, 1 * PX, 4 * PX);
  g2.fillRect(5 * PX, 2 * PX, 1 * PX, 2 * PX);
  g2.generateTexture("grass_2", 7 * PX, 5 * PX);
  g2.destroy();

  // Small flower
  const g3 = scene.make.graphics({ x: 0, y: 0 }, false);
  g3.fillStyle(0x166534, 0.4);
  g3.fillRect(1 * PX, 2 * PX, 1 * PX, 3 * PX);
  g3.fillStyle(0xfbbf24, 0.5);
  g3.fillRect(0, 1 * PX, 3 * PX, 1 * PX);
  g3.fillRect(1 * PX, 0, 1 * PX, 1 * PX);
  g3.generateTexture("flower_1", 4 * PX, 6 * PX);
  g3.destroy();
}

/** Dead player — grayed out, faded */
function createDeadPlayerTexture(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  const W = 16 * PX;
  const H = 16 * PX;

  // Ghostly body
  g.fillStyle(0x4b5563, 0.6);
  g.fillRect(5 * PX, 5 * PX, 6 * PX, 5 * PX);

  // Head
  g.fillStyle(0x6b7280, 0.6);
  g.fillRect(5 * PX, 1 * PX, 6 * PX, 4 * PX);

  // X eyes
  g.fillStyle(0xef4444, 0.8);
  g.fillRect(6 * PX, 2 * PX, 1 * PX, 1 * PX);
  g.fillRect(9 * PX, 2 * PX, 1 * PX, 1 * PX);

  // Arms
  g.fillStyle(0x374151, 0.6);
  g.fillRect(3 * PX, 5 * PX, 2 * PX, 4 * PX);
  g.fillRect(11 * PX, 5 * PX, 2 * PX, 4 * PX);

  // Legs
  g.fillStyle(0x1f2937, 0.6);
  g.fillRect(5 * PX, 10 * PX, 2 * PX, 4 * PX);
  g.fillRect(9 * PX, 10 * PX, 2 * PX, 4 * PX);

  g.generateTexture("player_dead", W, H);
  g.destroy();
}

/** Helper: get the remote player texture key by color index */
export function getRemotePlayerTextureKey(index: number): string {
  return `player_remote_${index % 6}`;
}
