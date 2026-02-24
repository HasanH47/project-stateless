/**
 * PeerReconciliation.ts
 *
 * Runs on NON-HOST clients.
 * Receives authoritative "state_sync" from the Host and reconciles the
 * local predicted state with the server-of-record state.
 *
 * If the local position deviates too far from the Host's version,
 * the player is "rubberbanded" back (snapped / lerped aggressively).
 */

import type { ChunkState } from "./GameState";

const DESYNC_THRESHOLD = 60; // Pixels: if local differs by more than this, snap back

export class PeerReconciliation {
  private lastHostState: ChunkState | null = null;
  private localPeerId: string;

  /** Callback to correct the local player position (set by GameScene) */
  onCorrection: ((x: number, y: number) => void) | null = null;

  /** Callback to update remote peer positions (set by GameScene) */
  onPeerUpdate: ((peerId: string, x: number, y: number) => void) | null = null;

  /** Callback to remove a peer not present in the host state */
  onPeerRemoved: ((peerId: string) => void) | null = null;

  /** Callback to notify when host identity changes */
  onHostChanged: ((hostId: string) => void) | null = null;

  constructor(localPeerId: string) {
    this.localPeerId = localPeerId;
  }

  /** Returns the last received host state (used for Host Migration handoff) */
  getLastHostState(): ChunkState | null {
    return this.lastHostState;
  }

  /**
   * Process an incoming state_sync message from the Host.
   * @param localX Current local prediction of local player X
   * @param localY Current local prediction of local player Y
   * @param knownPeerIds Set of peer IDs currently rendered locally
   */
  reconcile(
    hostState: ChunkState,
    localX: number,
    localY: number,
    knownPeerIds: Set<string>
  ): void {
    // Only accept newer states
    if (this.lastHostState && hostState.tick <= this.lastHostState.tick) {
      return;
    }
    this.lastHostState = hostState;

    // --- Reconcile local player ---
    const myHostRecord = hostState.players[this.localPeerId];
    if (myHostRecord) {
      const dx = localX - myHostRecord.x;
      const dy = localY - myHostRecord.y;
      const distance = Math.sqrt(dx * dx + dy * dy);

      if (distance > DESYNC_THRESHOLD) {
        console.warn(
          `[Reconciliation] DESYNC detected (${distance.toFixed(0)}px) — rubberbanding`
        );
        this.onCorrection?.(myHostRecord.x, myHostRecord.y);
      }
    }

    // --- Update remote peers ---
    for (const [peerId, playerState] of Object.entries(hostState.players)) {
      if (peerId === this.localPeerId) continue;
      this.onPeerUpdate?.(peerId, playerState.x, playerState.y);
    }

    // --- Remove peers that left (present locally but absent in host state) ---
    for (const peerId of knownPeerIds) {
      if (peerId === this.localPeerId) continue;
      if (!hostState.players[peerId]) {
        this.onPeerRemoved?.(peerId);
      }
    }

    // --- Host identity update ---
    if (hostState.hostId) {
      this.onHostChanged?.(hostState.hostId);
    }
  }

  /**
   * Handle a direct position_correction from the Host (anti-cheat rubberband).
   */
  handlePositionCorrection(x: number, y: number): void {
    console.warn("[Reconciliation] FORCED position correction from Host");
    this.onCorrection?.(x, y);
  }
}
