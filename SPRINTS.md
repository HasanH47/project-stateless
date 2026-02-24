# Agile Sprint Plan: Project Stateless

Berikut adalah pembagian _Epic_ dan _Tasks_ untuk memandu proses development dari awal hingga MVP (Minimum Viable Product).

## Sprint 1: Infrastruktur WebRTC & Signaling Cloudflare Worker

**Fokus:** Membangun jembatan komunikasi antar pemain agar bisa saling terhubung secara _peer-to-peer_ (P2P).

- [x] **Setup Cloudflare Worker & Wrangler**: Inisialisasi proyek CF Worker menggunakan Wrangler untuk backend _Signaling_, setup environment TypeScript.
- [x] **Implement WebSocket Server**: Buat handler koneksi WebSocket di CF Worker (opsional menggunakan _Durable Objects_ untuk state room) untuk menerima _join request_ klien.
- [x] **Room/Chunk Matchmaking**: Buat logika pengelompokan klien berdasarkan `Chunk_ID` koordinat map. CF Worker bertugas menyimpan daftar koneksi pemain per _Chunk_ aktif.
- [x] **WebRTC Signaling Relay**: Implementasi mekanisme _parsing_ dan _forward_ pesan negosiasi WebRTC (`offer`, `answer`, dan `ice-candidate`) antar klien di _Chunk_ yang sama.
- [x] **WebRTC Client Wrapper**: Buat _class_ TypeScript di sisi klien untuk meng-handle siklus WebRTC (`RTCPeerConnection`, `RTCDataChannel`) dan interaksi WebSocket dengan CF Worker.

## Sprint 2: Frontend Setup & Integrasi Phaser 3

**Fokus:** Menyiapkan _engine_ game, merender pemain, dan mengirim input pergerakan melalui jaringan P2P.

- [x] **Setup Vite + TypeScript**: Inisialisasi kerangka proyek frontend menggunakan Vite (bundler) dan instalasi dependensi Phaser 3.
- [x] **Phaser 3 Initialization**: Konfigurasi dasar Phaser (setup _Scene_, resolusi kanvas, inisiasi _arcade physics_ sederhana, loader asset/sprite).
- [x] **Chunk/Grid Map System**: Buat sistem _rendering_ layar/Tilemap sederhana yang mewakili batasan visual dari area satu "Chunk".
- [x] **Player Controller & Rendering**: Buat representasi karakter (sprite), implementasi kontrol pergerakan lokal (WASD/panah), dan kamera yang dinamis mengikuti pemain.
- [x] **P2P Movement Sync**: Integrasikan pergerakan pemain Phaser dengan WebRTC DataChannel (klien mengirim input koordinat `x, y` secara _real-time_ ke _peers_ yang terkoneksi).

## Sprint 3: P2P State Management & Host Migration Logic

**Fokus:** Menghindari desinkronisasi (_desync_) posisi dan mengatasi klien curang (_cheat_) dengan sistem Otoritas _Host_, serta pencegahan _crash_ jika _Host_ keluar.

- [x] **Authoritative Host Selection**: Implementasi algoritma penentuan _Host_ (klien pertama/terlama di sebuah _Chunk_). Tambahkan flag state `isHost` pada klien.
- [x] **Host State Broadcast**: _Host_ bertugas mengumpulkan _state master_ (posisi pasti seluruh _peer_, NPC, item) dan melakukan _broadcast state_ secara periodik (misal 20 tick per detik) melalui DataChannel ke semua _peers_.
- [x] **Peer State Reconciliation**: Klien biasa (_peers_) tidak memproses fisika karakter lain, melainkan menerima paket _broadcast_ dari _Host_ lalu memperbarui posisi entitas di game menggunakan interpolasi linier (_lerp_) agar mulus.
- [x] **Host Migration Logic**: Deteksi _timeout_ jika koneksi _Host_ tiba-tiba terputus. Klien terlama kedua akan otomatis mengeksekusi fungsi _takeover_, mengubah dirinya menjadi _Host_, dan meminta _peers_ lain sinkronisasi kepadanya.
- [x] **Chunk Transition Handling**: Logika berpindah layar/Chunk: Pemain _request peers_ untuk _Chunk_ baru ke Cloudflare, membuka koneksi WebRTC baru, dan secara perlahan memutus koneksi WebRTC dari anggota _Chunk_ lama (_graceful disconnect_).

## Sprint 4: Gameplay Mechanics (Farming, Combat, Disconnect Drop)

**Fokus:** Mengimplementasikan _gameplay loop_ dasar untuk pengumpulan _resource_, sistem pertempuran, dan membuktikan konsep _Stateless Permadeath_.

- [x] **Resource Gathering (Farming)**: Tambahkan sistem _spawn_ objek/sumber daya (pohon/batu) di dunia oleh _Host_. Pemain bisa berinteraksi, dan _Host_ memvalidasi hasil interaksi.
- [x] **Inventory & Item Pickup**: Logika interaksi mengambil objek. Klien mengirim _request_ ambil item ke _Host_, lalu _Host_ memvalidasi apakah item masih ada (mencegah duplikasi). Jika sah, _Host_ meng-_update_ _state_ dan mem-_broadcast_ hilangnya item dari atas tanah.
- [x] **Combat System (Host Validated)**: Implementasi input serangan (tombol serang/klik) dan _hitbox_. _Host_ memvalidasi benturan senjata ke tubuh musuh/pemain lain, menghitung kalkulasi _damage/HP_, lalu _broadcast_ perubahan status HP tersebut.
- [x] **Permadeath & Disconnect Drop**: Deteksi event WebRTC `onclose` klien. Jika ada _peer_ putus/mati, _Host_ mengeksekusi logika _Death_: Menghapus entitas pemain tersebut dan memunculkan (_spawn_) konfigurasi _array_ barang _inventory_-nya terburai sebagai _loot drop_ di _Chunk_ tersebut.

## Sprint 5: UI/Graphics Polish & Respawn Mechanics

**Fokus:** Mempercantik tampilan visual game agar tidak sekadar "kotak-kotak", menambahkan detail dunia, dan mengimplementasikan sistem respawn yang lebih baik setelah entitas mati/hancur.

- [x] **Sprite/Asset Integration & Real UI**: Ganti semua placeholder kotak warna-warni menjadi grafik game sungguhan (sprite 2D/pixel art). Karakter harus berupa sprite karakter, pohon berupa gambar pohon, batu berupa gambar batu, dll. Pastikan UI game (HUD, tombol) terlihat layaknya game sungguhan dan bukan prototipe.
- [x] **Environment & World Detailing**: Percantik tampilan grid/_map_, tambahkan variasi _terrain_ sederhana (rumput, tanah kotor), dan perbaiki _HUD_ (indikator HP, status Host/Peer, layout Inventory) agar lebih modern dan imersif.
- [x] **Resource Respawn System**: Pohon dan batu yang sudah di-mine (habis HP-nya) atau di-loot tidak akan hilang selamanya. Atur timer di sisi _Host_ agar _resource_ tersebut tumbuh/muncul kembali setelah jeda waktu tertentu (misal 30-60 detik).
- [x] **Death & Player Respawn**: Tambahkan layar "You Died" dengan tombol untuk _Respawn_. Pemain yang terbunuh tidak terputus koneksinya (tidak hancur total), melainkan _inventory_-nya drop dan mereka respawn dengan HP penuh di lokasi acak di dalam _Chunk_.
- [x] **Host Death Handling**: Pastikan bahwa saat _Host_ terbunuh, peran _Host_ tetap dipegang oleh koneksi tersebut (karena WebRTC tidak putus), hanya entitas fisiknya saja yang _respawn_ dan menjatuhkan _loot_.

## Sprint 6: Production WebRTC Migration (STUN/TURN)

**Fokus:** Menuntaskan limitasi koneksi _peer-to-peer_ murni (kegagalan NAT traversal, _firewall_ ketat di environment produksi) dengan mengimplementasikan peladen STUN dan TURN terdedikasi menggunakan `coturn` di perangkat _Set-Top Box (STB)_ atau _home lab_.

- [ ] **STUN/TURN Server Setup**: Menginstal dan mengonfigurasi `coturn` (https://github.com/coturn/coturn) di perangkat mandiri (STB) untuk membantu pertukaran ICE Candidate.
- [ ] **Signaling Integration**: Memperbarui server _Signaling_ (Cloudflare Worker) agar bisa mengirimkan kredensial TURN (_username/credentials_) secara persisten dan aman kepada partisipan _Room_.
- [ ] **Client Connection Upgrade**: Memodifikasi inisialisasi RTCPeerConnection di `P2PClient.ts` untuk menggunakan kredensial TURN (bukan lagi _empty iceServers_ untuk localhost/STUN publik saja) sebagai _fallback_ mutlak jika P2P langsung gagal.
- [ ] **Cross-Browser Verification**: Memastikan koneksi WebRTC bisa stabil menembus level NAT Symmetric di browser Firefox, Chrome, dan Safari pada beda jaringan (e.g. Mobile Data vs Wi-Fi).
