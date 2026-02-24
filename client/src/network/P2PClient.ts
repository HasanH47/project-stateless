/**
 * P2PClient.ts
 *
 * Manages all WebRTC peer connections for the local player.
 *
 * Uses NON-TRICKLE ICE: waits for ICE gathering to complete before sending
 * offer/answer, so all candidates are embedded in the SDP itself.
 * This avoids needing separate ice-candidate signaling messages.
 */

import { SignalingClient } from "./SignalingClient";

export interface DataMessage {
  type: string;
  [key: string]: unknown;
}

export type DataMessageHandler = (fromPeerId: string, msg: DataMessage) => void;
export type PeerEventHandler = (peerId: string) => void;

// On localhost, STUN servers are unnecessary and slow down ICE gathering (especially Firefox).
// Use STUN only when connecting to a remote signaling server.
const IS_LOCALHOST = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";

const RTC_CONFIG: RTCConfiguration = {
  iceServers: IS_LOCALHOST
    ? [] // Localhost: no STUN needed, ICE gathers instantly
    : [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:stun1.l.google.com:19302" },
      ],
};

export class P2PClient {
  private readonly localPeerId: string;
  private readonly chunkId: string;
  private readonly signaling: SignalingClient;

  private connections = new Map<string, RTCPeerConnection>();
  private channels = new Map<string, RTCDataChannel>();
  private hostPeerId: string | null = null;

  // Callbacks
  onData: DataMessageHandler | null = null;
  onPeerConnected: PeerEventHandler | null = null;
  onPeerDisconnected: PeerEventHandler | null = null;
  onHostChanged: PeerEventHandler | null = null;

  constructor(localPeerId: string, chunkId: string, signaling: SignalingClient) {
    this.localPeerId = localPeerId;
    this.chunkId = chunkId;
    this.signaling = signaling;
  }

  async handleSignalingMessage(msg: Record<string, unknown>): Promise<void> {
    const type = msg.type as string;
    const fromPeerId = msg.fromPeerId as string | undefined;

    switch (type) {
      case "room-joined": {
        const existingPeers = msg.existingPeers as string[];
        console.log(`[P2P] In chunk. Existing peers: ${existingPeers.join(", ") || "none"}`);
        for (const peerId of existingPeers) {
          await this.initiateConnection(peerId);
        }
        break;
      }

      case "peer-joined": {
        const joinedId = msg.peerId as string;
        console.log(`[P2P] New peer joined: ${joinedId}. Waiting for their offer…`);
        break;
      }

      case "offer": {
        if (!fromPeerId) return;
        console.log(`[P2P] Received offer from: ${fromPeerId}`);
        await this.handleOffer(fromPeerId, msg.sdp as string);
        break;
      }

      case "answer": {
        if (!fromPeerId) return;
        console.log(`[P2P] Received answer from: ${fromPeerId}`);
        const pc = this.connections.get(fromPeerId);
        if (pc) {
          await pc.setRemoteDescription(
            new RTCSessionDescription({ type: "answer", sdp: msg.sdp as string })
          );
          console.log(`[P2P] Remote description set for ${fromPeerId}. ICE state: ${pc.iceConnectionState}`);
        }
        break;
      }

      case "ice-candidate": {
        // Legacy: handle trickle ICE candidates if any arrive
        if (!fromPeerId) return;
        const pc = this.connections.get(fromPeerId);
        if (pc && msg.candidate) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(msg.candidate as RTCIceCandidateInit));
          } catch (e) {
            console.warn(`[P2P] Failed to add ICE candidate:`, e);
          }
        }
        break;
      }

      case "peer-left": {
        const leftPeerId = msg.peerId as string;
        const newHostId = msg.newHostId as string | null;
        console.log(`[P2P] Peer left: ${leftPeerId}. New Host: ${newHostId ?? "none"}`);
        this.cleanupConnection(leftPeerId);
        this.onPeerDisconnected?.(leftPeerId);

        if (newHostId && newHostId !== this.hostPeerId) {
          this.hostPeerId = newHostId;
          this.onHostChanged?.(newHostId);
        }
        break;
      }
    }
  }

  /**
   * Per-peer ICE gathering resolvers. When onicecandidate fires with null,
   * we resolve the promise, signaling that all candidates are embedded in SDP.
   */
  private iceGatheringResolvers = new Map<string, () => void>();

  /**
   * Wait for ICE gathering to complete via the null-candidate signal.
   */
  private waitForIceGathering(remotePeerId: string): Promise<void> {
    return new Promise((resolve) => {
      // Store resolver — will be called from onicecandidate(null)
      this.iceGatheringResolvers.set(remotePeerId, resolve);

      // Timeout: 3s is generous for localhost STUN
      setTimeout(() => {
        if (this.iceGatheringResolvers.has(remotePeerId)) {
          this.iceGatheringResolvers.delete(remotePeerId);
          console.warn(`[P2P] ICE gathering timeout for ${remotePeerId}, sending with available candidates`);
          resolve();
        }
      }, 3000);
    });
  }

  /**
   * We are the newcomer — create a connection and send an offer with embedded ICE.
   */
  private async initiateConnection(remotePeerId: string): Promise<void> {
    const pc = this.createPeerConnection(remotePeerId);

    const channel = pc.createDataChannel("game");
    this.setupDataChannel(remotePeerId, channel);

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);

    console.log(`[P2P] Waiting for ICE candidates for offer to ${remotePeerId}…`);
    await this.waitForIceGathering(remotePeerId);

    const fullSdp = pc.localDescription!.sdp;
    console.log(`[P2P] Sending offer to ${remotePeerId} (SDP length: ${fullSdp.length})`);
    this.signaling.sendOffer(remotePeerId, fullSdp);
  }

  /**
   * Remote peer sent us an offer — reply with an answer with embedded ICE.
   */
  private async handleOffer(remotePeerId: string, sdp: string): Promise<void> {
    const pc = this.createPeerConnection(remotePeerId);

    pc.ondatachannel = (event) => {
      this.setupDataChannel(remotePeerId, event.channel);
    };

    await pc.setRemoteDescription(new RTCSessionDescription({ type: "offer", sdp }));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);

    console.log(`[P2P] Waiting for ICE candidates for answer to ${remotePeerId}…`);
    await this.waitForIceGathering(remotePeerId);

    const fullSdp = pc.localDescription!.sdp;
    console.log(`[P2P] Sending answer to ${remotePeerId} (SDP length: ${fullSdp.length})`);
    this.signaling.sendAnswer(remotePeerId, fullSdp);
  }

  private createPeerConnection(remotePeerId: string): RTCPeerConnection {
    const pc = new RTCPeerConnection(RTC_CONFIG);
    this.connections.set(remotePeerId, pc);

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        console.log(`[P2P] ICE candidate gathered for ${remotePeerId}: ${event.candidate.candidate.slice(0, 60)}`);
      } else {
        // NULL candidate = gathering complete → all candidates now in SDP
        console.log(`[P2P] ✅ ICE gathering DONE for ${remotePeerId} (null candidate received)`);
        const resolver = this.iceGatheringResolvers.get(remotePeerId);
        if (resolver) {
          this.iceGatheringResolvers.delete(remotePeerId);
          resolver();
        }
      }
    };

    pc.onconnectionstatechange = () => {
      console.log(`[P2P] Connection state with ${remotePeerId}: ${pc.connectionState}`);
      if (pc.connectionState === "connected") {
        this.onPeerConnected?.(remotePeerId);
      } else if (
        pc.connectionState === "failed" ||
        pc.connectionState === "disconnected"
      ) {
        this.cleanupConnection(remotePeerId);
        this.onPeerDisconnected?.(remotePeerId);
      }
    };

    pc.onicecandidateerror = (event) => {
      console.warn(`[P2P] ICE candidate error for ${remotePeerId}:`, event);
    };

    return pc;
  }

  private setupDataChannel(remotePeerId: string, channel: RTCDataChannel): void {
    this.channels.set(remotePeerId, channel);

    channel.onopen = () => {
      console.log(`[P2P] ✅ DataChannel OPEN with: ${remotePeerId}`);
    };

    channel.onmessage = (event: MessageEvent<string>) => {
      try {
        const msg = JSON.parse(event.data) as DataMessage;
        this.onData?.(remotePeerId, msg);
      } catch {
        console.warn(`[P2P] Failed to parse data from ${remotePeerId}:`, event.data);
      }
    };

    channel.onclose = () => {
      console.log(`[P2P] DataChannel CLOSED with: ${remotePeerId}`);
    };
  }

  send(targetPeerId: string, msg: DataMessage): void {
    const channel = this.channels.get(targetPeerId);
    if (channel?.readyState === "open") {
      channel.send(JSON.stringify(msg));
    }
  }

  broadcast(msg: DataMessage): void {
    for (const [peerId, channel] of this.channels.entries()) {
      if (channel.readyState === "open") {
        channel.send(JSON.stringify(msg));
      }
    }
  }

  get isHost(): boolean {
    return this.hostPeerId === this.localPeerId || this.hostPeerId === null;
  }

  get currentHostId(): string | null {
    return this.hostPeerId;
  }

  setHost(peerId: string): void {
    this.hostPeerId = peerId;
  }

  private cleanupConnection(peerId: string): void {
    this.connections.get(peerId)?.close();
    this.connections.delete(peerId);
    this.channels.delete(peerId);
  }

  disconnectAll(): void {
    for (const peerId of this.connections.keys()) {
      this.cleanupConnection(peerId);
    }
  }
}
