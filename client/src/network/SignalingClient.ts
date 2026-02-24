/**
 * SignalingClient.ts
 *
 * Manages the WebSocket connection to the Cloudflare Signaling Worker.
 * Responsible for:
 *   - Sending join requests to a specific Chunk
 *   - Relaying WebRTC negotiation messages (offer, answer, ice-candidate)
 *     to a specific target peer via the server
 *   - Notifying the P2PClient of incoming signaling events
 */

export type SignalingMessageType =
  | "room-joined"
  | "peer-joined"
  | "peer-left"
  | "offer"
  | "answer"
  | "ice-candidate"
  | "error";

export interface SignalingMessage {
  type: SignalingMessageType;
  [key: string]: unknown;
}

export type SignalingEventHandler = (msg: SignalingMessage) => void;

export class SignalingClient {
  private ws: WebSocket | null = null;
  private readonly url: string;
  private readonly chunkId: string;
  private readonly peerId: string;
  private onMessage: SignalingEventHandler | null = null;
  private reconnectAttempts = 0;

  constructor(signalingUrl: string, chunkId: string, peerId: string) {
    this.url = signalingUrl;
    this.chunkId = chunkId;
    this.peerId = peerId;
  }

  /**
   * Establishes the WebSocket connection to the signaling server.
   * Reconnects automatically on unexpected close (up to 5 attempts).
   */
  connect(onMessage: SignalingEventHandler): void {
    this.onMessage = onMessage;

    const wsUrl = `${this.url}?chunkId=${this.chunkId}&peerId=${this.peerId}`;
    console.log(`[Signaling] Connecting to ${wsUrl}`);

    this.ws = new WebSocket(wsUrl);

    this.ws.onopen = () => {
      this.reconnectAttempts = 0;
      console.log(
        `[Signaling] Connected | Chunk: ${this.chunkId} | Peer: ${this.peerId}`
      );
    };

    this.ws.onmessage = (event: MessageEvent<string>) => {
      try {
        const msg = JSON.parse(event.data) as SignalingMessage;
        console.log(`[Signaling] ← Received: ${msg.type}`, msg);
        this.onMessage?.(msg);
      } catch {
        console.error("[Signaling] Failed to parse message:", event.data);
      }
    };

    this.ws.onerror = (err) => {
      console.error("[Signaling] WebSocket error", err);
    };

    this.ws.onclose = (event) => {
      console.warn(`[Signaling] Disconnected (code: ${event.code})`);
      if (!event.wasClean && this.reconnectAttempts < 5) {
        const delay = Math.min(1000 * 2 ** this.reconnectAttempts, 16000);
        this.reconnectAttempts++;
        console.log(
          `[Signaling] Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts}/5)...`
        );
        setTimeout(() => this.connect(this.onMessage!), delay);
      }
    };
  }

  /**
   * Sends a WebRTC offer SDP to a specific target peer via the signaling server.
   */
  sendOffer(targetPeerId: string, sdp: string): void {
    this.send({ type: "offer", targetPeerId, sdp });
  }

  /**
   * Sends a WebRTC answer SDP to a specific target peer via the signaling server.
   */
  sendAnswer(targetPeerId: string, sdp: string): void {
    this.send({ type: "answer", targetPeerId, sdp });
  }

  /**
   * Sends an ICE candidate to a specific target peer via the signaling server.
   */
  sendIceCandidate(targetPeerId: string, candidate: RTCIceCandidateInit): void {
    this.send({ type: "ice-candidate", targetPeerId, candidate });
  }

  private send(payload: Record<string, unknown>): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      const data = JSON.stringify(payload);
      console.log(`[Signaling] → Sending: ${payload.type as string}`, payload);
      this.ws.send(data);
    } else {
      console.warn("[Signaling] Cannot send: WebSocket is not open");
    }
  }

  disconnect(): void {
    this.ws?.close(1000, "Intentional disconnect");
    this.ws = null;
  }
}
