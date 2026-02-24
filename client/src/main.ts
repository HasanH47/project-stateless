/**
 * main.ts - Client Entry Point
 *
 * Initializes Phaser 3 game and wires P2P networking events into GameScene.
 *
 * Sprint 3: Routes all data messages through GameScene.handleDataMessage()
 * which internally delegates to HostStateController or PeerReconciliation
 * depending on whether this client is the Host.
 */

import Phaser from "phaser";
import { SignalingClient } from "./network/SignalingClient";
import { P2PClient } from "./network/P2PClient";
import { GameScene } from "./game/GameScene";
import type { SignalingMessage } from "./network/SignalingClient";
import type { DataMessage } from "./network/P2PClient";

// --- Config ---
const SIGNALING_URL =
  (import.meta.env.VITE_SIGNALING_URL as string) ??
  "ws://localhost:8787/signal";
const CHUNK_ID = "0_0";

const LOCAL_PEER_ID = `peer-${Math.random().toString(36).slice(2, 9)}`;

console.log(`[Main] Local Peer ID: ${LOCAL_PEER_ID}`);
console.log(`[Main] Joining Chunk: ${CHUNK_ID}`);

// --- Create Phaser Game ---
const gameScene = new GameScene();
gameScene.localPeerId = LOCAL_PEER_ID;

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game-container",
  width: 800,
  height: 600,
  backgroundColor: "#0f0f1a",
  scene: gameScene,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
});

// --- Instantiate network clients ---
const signaling = new SignalingClient(SIGNALING_URL, CHUNK_ID, LOCAL_PEER_ID);
const p2p = new P2PClient(LOCAL_PEER_ID, CHUNK_ID, signaling);

gameScene.p2pClient = p2p;

// --- Wire up P2P event callbacks ---
p2p.onPeerConnected = (peerId) => {
  console.log(`[Main] ✅ Peer connected: ${peerId}`);
  gameScene.handlePeerConnected(peerId);
};

p2p.onPeerDisconnected = (peerId) => {
  console.log(`[Main] ❌ Peer disconnected: ${peerId}`);
  gameScene.handlePeerDisconnected(peerId);
};

p2p.onHostChanged = (newHostId) => {
  console.log(
    `[Main] 👑 HOST CHANGED: ${newHostId} (isLocal: ${newHostId === LOCAL_PEER_ID})`
  );

  // Host Migration: if the new host is us, promote self
  if (newHostId === LOCAL_PEER_ID && !gameScene.isHost) {
    gameScene.becomeHost(CHUNK_ID);
  }
};

p2p.onData = (fromPeerId: string, msg: DataMessage) => {
  // Route ALL data messages through GameScene's unified handler
  gameScene.handleDataMessage(fromPeerId, msg);
};

// --- Connect to the signaling server ---
signaling.connect(async (msg: SignalingMessage) => {
  if (msg.type === "room-joined") {
    const existingPeers = msg.existingPeers as string[];
    if (existingPeers.length === 0) {
      // First player in the chunk → become Host
      p2p.setHost(LOCAL_PEER_ID);
      gameScene.becomeHost(CHUNK_ID);
      console.log(`[Main] 👑 I am the initial HOST of chunk ${CHUNK_ID}`);
    } else {
      p2p.setHost(existingPeers[0]);
    }
  }

  await p2p.handleSignalingMessage(msg as unknown as Record<string, unknown>);
});

// @ts-expect-error -- intentional global exposure for dev
window.__debug = { LOCAL_PEER_ID, CHUNK_ID, p2p, signaling, game, gameScene };
console.log("[Main] Debug globals available at window.__debug");
