# Product Requirements Document (PRD): Project Stateless

## 1. Executive Summary

**Project Stateless** adalah sebuah game web open-world inovatif yang sepenuhnya berbasis arsitektur _peer-to-peer_ (P2P) tanpa menggunakan database terpusat (_stateless_). Game ini berfokus pada interaksi pemain di sebuah dunia yang dibagi menjadi beberapa zona (Chunk). Seluruh _state_ dunia game (darah, posisi item, NPC) tidak disimpan di server, melainkan dipertahankan oleh pemain (klien) yang berada di area tersebut. Dengan konsep _Authoritative Peer_, pemain dengan durasi koneksi terlama di suatu area otomatis bertindak sebagai _Host_ atau server sementara untuk _Chunk_ tersebut.

Pendekatan ini sangat menekan biaya infrastruktur karena server hanya digunakan sebatas _Signaling_ (matchmaking) awal saja. Visi dari game ini adalah menciptakan dunia ephemeral yang eksistensinya sangat bergantung pada ekosistem pemainnya itu sendiri.

## 2. Tech Stack

Sesuai dengan visi _Stateless P2P_, teknologi yang digunakan sangat difokuskan pada web dan _peer-to-peer networking_:

- **Frontend / Game Engine:** Phaser 3 (HTML5 Game Engine untuk rendering Canvas/WebGL).
- **P2P Networking & Data Channel:** WebRTC (Untuk komunikasi _real-time_, posisi pemain, dan sinkronisasi _state_ antar klien tanpa lag server).
- **Signaling Server:** Cloudflare Workers dengan WebSockets (Hanya bertugas untuk membantu klien saling menemukan dan menukar SDP/ICE Candidates. Tidak menyimpan _game state_).
- **Language:** TypeScript/JavaScript (Untuk konsistensi antara engine game dan logika _networking_ klien).

## 3. System Architecture Diagram

Berikut adalah arsitektur _Stateless P2P_ yang menunjukkan alur koneksi _Signaling_ dan P2P Mesh antar pemain dalam satu _Chunk_.

```mermaid
sequenceDiagram
    participant P1 as Player 1 (New)
    participant CW as Signaling Server (Cloudflare)
    participant TURN as STUN/TURN Server (coturn)
    participant P2 as Player 2 (Host)
    participant P3 as Player 3 (Peer)

    Note over P1, CW: 1. Matchmaking & Signaling Phase
    P1->>CW: WebSocket Connect (Join "Chunk A")
    CW-->>P1: Return List of Peers (P2, P3) & TURN Credentials

    P1->>CW: Send WebRTC Offer to P2 & P3
    CW->>P2: Forward Offer
    CW->>P3: Forward Offer
    P2->>CW: Send WebRTC Answer to P1
    P3->>CW: Send WebRTC Answer to P1
    CW-->>P1: Forward Answers

    Note over P1, P3: 2. Connection Phase (ICE Candidate Gathering)
    P1->>TURN: Request STUN/TURN Relay binding
    P2->>TURN: Request STUN/TURN Relay binding
    P3->>TURN: Request STUN/TURN Relay binding

    TURN-->>P1: Return ICE Candidates (Relay IPs)
    TURN-->>P2: Return ICE Candidates
    TURN-->>P3: Return ICE Candidates

    Note over P1, P3: 3. P2P Mesh Network Established
    P1->>P2: WebRTC DataChannel (Direct or TURN Relayed)
    P1->>P3: WebRTC DataChannel (Direct or TURN Relayed)

    Note over P2: P2 is the CHUNK HOST
    P2->>P1: Sync Current Chunk State (Items, Health, NPCs)

    loop Real-time Updates
        P1->>P2: Send Action (Move/Attack)
        P2->>P1: Validate & Broadcast State Update
        P2->>P3: Validate & Broadcast State Update
    end
```

## 4. Core Features

1. **P2P Chunk-Based World System:**
   - Dunia dibagi dalam format _grid/chunk_ (misal: koordinat [0,0], [0,1]).
   - Pemain hanya melakukan koneksi WebRTC ke pemain lain yang berada di _Chunk_ yang sama (atau _Chunk_ tetangga yang bersinggungan langsung).
2. **Authoritative Peer / Host System:**
   - Pemain "Tertua" (yang paling lama berada) di sebuah _Chunk_ secara otomatis ditetapkan sebagai _Host_ sementara untuk memvalidasi _state_ (mencegah cheat sepihak dari _peer_ lain).
   - _Host_ bertanggung jawab mengelola fisika objek, _spawn_ item, AI sederhana (jika ada), dan memancarkan (_broadcast_) kondisi _Chunk_ saat ini ke semua pemain (_peers_) baru yang masuk area tersebut.
3. **No Database & Ephemeral State:**
   - Tidak ada login persistence yang menyimpan inventory ke _cloud_.
   - Segala bentuk data pemain hanya hidup selama pemain tersebut terkoneksi ke dalam jaringan atau _session browser_.
   - Saat pemain pertama masuk ke _Chunk_ kosong, ia menjadi _Host_ awal dan dapat menginisialisasi state _default_ dari _Chunk_ tersebut (seperti _loot_ awal).
4. **Permadeath & Loot Drop on Disconnect:**
   - Karena absennya _database_, tidak berlaku mekanisme sistem _save_/tunda.
   - Jika pemain terputus dari jaringan (disconnect) — baik secara sengaja maupun gangguan koneksi — pemain dinyatakan mati (_permadeath_).
   - Karakter akan hancur dan seluruh inventaris (_items_, _equipments_) akan dijatuhkan ke tanah (menjadi _game state_ baru di _Chunk_ tersebut) sehingga dapat diambil pemain lain.

## 5. Edge Cases & Handling

Karena mengandalkan koneksi ke klien yang rentan tidak stabil, sistem _Edge Cases_ difokuskan pada stabilitas _game state_:

| Kasus / Skenario                               | Mekanisme Penanganan (Handling)                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Host Disconnect Tiba-tiba**                  | **Host Migration:** Jika _Host_ utama di _Chunk_ terputus, algoritma seleksi _peer_ klien mendeteksi putusnya koneksi. Klien dengan "umur terlama" berikutnya (nomor 2 di antrean) di _Chunk_ itu secara instan mengambil alih peran _Host_. Semua pemain yang tersisa menyinkronkan _state_ terakhir yang mereka miliki ke _Host_ baru untuk mencapai konsensus. Karakter _Host_ yang lama hancur dan barangnya drop. |
| **Pemain Pindah Transisi antar Chunk**         | Pemain akan meminta Cloudflare Signaling untuk senarai _peer_ di _Chunk_ target (yang baru). Mereka akan membuka koneksi WebRTC ke pemain di _Chunk_ baru dan menyinkronkan kepemindahan karakternya sebelum menutup koneksi ke pemain di _Chunk_ lama.                                                                                                                                                                |
| **Chunk Kosong Tertinggal (Semua Disconnect)** | _State_ dari _Chunk_ tersebut akan hilang. Saat ada pemain baru yang memasuki _Chunk_ kosong itu kelak, _Chunk_ di-_reset_ ulang ke _state default_ (kondisi awal) dan pemain baru itu menjadi _Host_ pertama.                                                                                                                                                                                                         |
| **Network Partition / Split Brain**            | Jika koneksi internet terputus di tengah, sehingga ada 2 kelompok pemain dalam 1 _Chunk_, mereka akan terpisah menjadi dua sesi _Chunk_ independen (dengan 2 _Host_). Jika jaringan tergabung kembali, sistem preferensi akan memprioritaskan grup/Host yang memiliki pemain paling banyak, me-_revert_ _state_ pemain grup minoritas kembali ke _state_ grup mayoritas.                                               |
| **Klien Lemah / Latensi Tinggi sebagai Host**  | _Host_ bisa mengecek latensi rata-rata pings balasan dari _peers_. Jika _Host_ mendeteksi bahwa CPU-nya tidak mampu mengolah game state atau latensinya _spike_ (misal device mobile kentang), dia bisa menyerahkan peran _Host_ secara sukarela (_yield_) kepada kandidat pemain lain yang latensinya lebih baik di area tersebut.                                                                                    |
