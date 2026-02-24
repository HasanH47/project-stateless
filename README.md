# Project Stateless

Proyek eksperimental game web berbasis arsitektur **Stateless P2P Open-World**.

Game ini dimainkan **tanpa mengandalkan database terpusat** maupun _game server_ konvensional. Semuanya berjalan langsung di klien (browser) untuk merender dunia, sementara komunikasi jaringan (_movement_, _combat_, _state sync_) dikelola melalui koneksi langsung **WebRTC (Peer-to-Peer)**.

Sebuah _Signaling Server_ (berbasis WebSockets menggunakan Cloudflare Workers & Durable Objects) hanya digunakan sementara untuk _matchmaking_ dan menemukan _peers_ di sebuah "Chunk" dunia awal, yang kemudian diserahkan langsung ke _host migration_ antar pemain.

## Arsitektur Utama

- **Frontend / Game Engine**: Phaser 3 (dengan Pixel Art runtime rendering), TypeScript, Vite.
- **Networking**: WebRTC (RTCPeerConnection, RTCDataChannel) _unreliable_/_reliable_ messages.
- **State Management**: Authoritative Peer/Host Migration. Pemain paling awal di dalam sebuah koordinat "_Chunk_" bertindak sebagai mesin fisika/state sementara (Host). Jika Host terputus (_disconnect_), pemain tertua selanjutnya mengambil alih peran Host.
- **Signaling**: Cloudflare Workers + Durable Objects.

## Persyaratan

- Node.js (v18+)
- Web browser modern dengan dukungan WebRTC dan Data Channels (Chrome, Edge, Firefox, Safari).
- (Khusus Production) Peladen STUN/TURN mandiri seperti `coturn` untuk mengatasi masalah _Symmetric NAT_ dan _Firewall_.

## Memulai Proyek (Local Development)

Proyek ini terdiri dari dua bagian utama: `client` (Game Phaser) dan `signaling` (Cloudflare Worker).

### 1. Menjalankan Signaling Server

Buka terminal dan masuk ke _folder_ `signaling`:

```bash
cd signaling
npm install
npm run start
```

Signaling server akan berjalan via Wrangler di `ws://localhost:8787/signal`.

### 2. Menjalankan Client Game

Buka terminal baru dan masuk ke _folder_ `client`:

```bash
cd client
npm install
npm run dev
```

Client akan bisa diakses via browser di `http://localhost:5173`. Buka 2 tab berbeda untuk mensimulasikan koneksi _multiplayer peer-to-peer_.

## Roadmap / Sprints

Game dibangun secara modular dan asinkronus (cek `SPRINTS.md` untuk rincian). Fitur yang telah dibangun meliputi:

- Grid sinkronisasi state per Chunk
- Peer Authentication Protocol
- Game Engine Integrasi (Phaser 3)
- Inventory, Combat System, Respawn, dan Loot Drop
- _Visual Overhaul_ (Pixel art procedural)
- _Coturn_ (STUN/TURN) WebRTC Migration (Sprint aktif!)

## Lisensi

Open-Source.
