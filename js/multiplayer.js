/**
 * multiplayer.js - Unified Global Realm, Automatic Neighbor Spawning & Full Customization Sync
 */

// Paylaşılan geçici euler (kare-başı tahsis yok)
const _MP_EULER = (typeof THREE !== 'undefined') ? new THREE.Euler() : null;

class MultiplayerManager {
    constructor(game) {
        this.game = game;
        this.localId = 'rider_' + Math.random().toString(36).substr(2, 6);
        this.localOnly = ['127.0.0.1','localhost','[::1]',''].includes(location.hostname);
        this.unifiedRoomCode = 'yelkiran-' + location.hostname.replace(/[^a-z0-9]/gi, '-');
        this.peer = null;
        this.connections = new Map(); // peerId -> DataConnection
        this.remotePlayers = new Map(); // id -> { dragon, rider, targetPos, targetQuat, ... }
        this.syncInterval = null;
        this.hasSpawnedNearOther = false;
        this.isHost = false;
        this.reconnectTimer = null;
        this.redialTimer = null;
        this.peerOpen = false;
        // HTTP fallback relay (WebRTC kurulamazsa bile yan yana spawn + senkron)
        this.httpUrl = 'api/state.php';
        this._httpTimer = null;
        this._httpBusy = false;

        // 1. Setup Local Multi-Tab Channel (Instant sync across tabs on same PC)
        this.initBroadcastChannel();
    }

    getRtcConfig() {
        return { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
    }

    getPeerOptions() {
        return {
            debug: 0,
            host: '0.peerjs.com',
            port: 443,
            path: '/',
            secure: true,
            // Varsayılan 5000ms ping sinyal yükünü artırıp ücretsiz cloud'da
            // socket düşmelerine yol açıyor; 15sn daha sakin.
            pingInterval: 15000,
            config: this.getRtcConfig()
        };
    }

    updateNetStatus() {
        // Metin değişmedikçe DOM'a dokunma (her kare yazımı jank yapar)
        const n = this.remotePlayers.size + 1;
        const txt = this.localOnly ? 'Yerel' : !this.peerOpen ? 'Bağlanıyor…' : (n > 1 ? `Çevrimiçi: ${n}` : 'Tek Ortak Evren');
        if (txt !== this._netTxt) {
            this._netTxt = txt;
            if (!this._badgeEl) this._badgeEl = document.querySelector('.room-badge');
            if (this._badgeEl) {
                this._badgeEl.textContent = txt;
                this._badgeEl.style.color = !this.peerOpen ? '#fbbf24' : '';
            }
        }
        const cnt = (this.game && this.game.isPlaying) ? String(n) : null;
        if (cnt !== this._cntTxt) {
            this._cntTxt = cnt;
            if (!this._countEl) this._countEl = document.getElementById('rider-count-val');
            if (this._countEl && cnt !== null) this._countEl.textContent = cnt;
        }
    }

    // Üstel geri çekilmeli yeniden bağlanma (sinyal fırtınasını önler)
    // KRİTİK: rol korunur — host hep host ID'sini, istemci hep kendi ID'sini geri alır.
    // Asla her kopuşta "host olmayı dene" yapılmaz (yoksa Host↔Client flip-flop olur).
    scheduleRejoin(baseDelayMs = 5000) {
        if (this.reconnectTimer) return;
        this.updateNetStatus();
        this._rejoinAttempts = (this._rejoinAttempts || 0) + 1;
        const backoff = Math.min(60000, baseDelayMs * Math.pow(1.6, this._rejoinAttempts - 1));
        const delay = backoff + Math.random() * 1500;
        const now = Date.now();
        // Log selini engelle: en fazla 30sn'de bir uyar
        if (!this._lastRejoinWarn || now - this._lastRejoinWarn > 30000) {
            this._lastRejoinWarn = now;
            console.warn('PeerJS cloud bağlantısı koptu, yeniden bağlanılıyor...');
        }
        this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            if (this.peer && !this.peer.destroyed) {
                try {
                    // ID korunarak sessiz reconnect — rol değişmez
                    if (this.peer.disconnected) this.peer.reconnect();
                    else this.rejoinWithSameRole();
                } catch (e) { this.rejoinWithSameRole(); }
            } else {
                this.rejoinWithSameRole();
            }
        }, delay);
    }

    rejoinWithSameRole() {
        // Bağlantı kurulum aşamasındaysak üst üste Peer yaratma
        if (this._connecting) return;
        if (this._role === 'client') this.connectAsClient();
        else this.connectToGlobalRealm();
    }

    noteRejoinSuccess() {
        // Her başarılı open'da log basma — sadece uzun kopuş sonrası bilgi ver
        const wasDown = (this._rejoinAttempts || 0) > 1;
        this._rejoinAttempts = 0;
        if (wasDown) console.log('PeerJS cloud bağlantısı geri geldi.');
    }

    // İstemci olarak odaya (host'a) yeniden çevir
    // Host uzun süre yoksa odayı devral (host göçü) → oda asla ölmez
    // Eşik yüksek tutulur (10 × ~8sn ≈ 80sn) ki sinyal dalgalanmasında Host↔Client gidip gelme olmasın.
    redialHost(delayMs = 8000) {
        if (this.isHost || this._role === 'host' || this.redialTimer || this._takingOver) return;
        this.redialTimer = setTimeout(() => {
            this.redialTimer = null;
            if (!this.peer || this.peer.destroyed || !this.peerOpen) return;
            if ([...this.connections.values()].some(c => c.open)) {
                this._hostRedials = 0;
                return; // zaten bağlıyız (mesh eşine de bağlı olabiliriz)
            }
            this._hostRedials = (this._hostRedials || 0) + 1;
            if (this._hostRedials >= 10) {
                this._hostRedials = 0;
                this._takingOver = true;
                // Rakipli devralmada çarpışmayı azaltmak için rastgele gecikme
                setTimeout(() => {
                    this._takingOver = false;
                    if ([...this.connections.values()].some(c => c.open)) return;
                    console.log('Host bulunamadı, oda devralınıyor...');
                    this.connectToGlobalRealm();
                }, 2000 + Math.random() * 4000);
                return;
            }
            try {
                const conn = this.peer.connect(this.unifiedRoomCode, { reliable: true });
                this.setupConnection(conn);
                this.monitorIce(conn);
            } catch (e) { this.redialHost(8000); }
        }, delayMs);
    }

    initBroadcastChannel() {
        if (typeof BroadcastChannel !== 'undefined') {
            this.broadcastChannel = new BroadcastChannel('dragon_riders_mp');
            this.broadcastChannel.onmessage = (event) => {
                const data = event.data;
                if (!data || data.senderId === this.localId) return;
                this.handleIncomingPacket(data);
            };
        }
    }

    // Connect automatically to the unified global realm
    connectToGlobalRealm() {
        if (this.localOnly) return;
        if (typeof Peer === 'undefined') {
            console.warn("PeerJS library not available, local multi-tab sync active.");
            return;
        }
        if (this._connecting) return;
        this._connecting = true;
        // Güvenlik: open/error hiç gelmezse kilitli kalma
        clearTimeout(this._connGuard);
        this._connGuard = setTimeout(() => { this._connecting = false; }, 15000);

        try {
            // First attempt to become the host anchor of the global realm (debug 0 prevents console spam)
            if (this.peer && !this.peer.destroyed) {
                try { this.peer.destroy(); } catch (e) {}
            }
            this.isHost = false;
            this.peerOpen = false;
            this._role = 'host';
            this._hostRedials = 0;

            this.peer = new Peer(this.unifiedRoomCode, this.getPeerOptions());

            this.peer.on('open', (id) => {
                this._connecting = false;
                console.log('Connected as Global Realm Host Anchor:', id);
                this.isHost = true;
                this.peerOpen = true;
                this.noteRejoinSuccess();
                this.updateNetStatus();
            });

            this.peer.on('connection', (conn) => {
                this.setupConnection(conn);
                this.monitorIce(conn);
            });

            this.peer.on('disconnected', () => {
                this._connecting = false;
                this.peerOpen = false;
                this.updateNetStatus();
                this.scheduleRejoin(5000);
            });

            this.peer.on('close', () => {
                this._connecting = false;
                this.peerOpen = false;
                this.isHost = false;
                this.updateNetStatus();
                this.scheduleRejoin(5000);
            });

            this.peer.on('error', (err) => {
                // If host ID is already taken, cleanly connect as a client peer!
                if (err.type === 'unavailable-id') {
                    this._connecting = false;
                    if (this.peer) {
                        try { this.peer.destroy(); } catch (e) {}
                    }
                    // Kısa rastgele bekleme: aynı anda devralmaya çalışanlarla çarpışmayı azaltır
                    setTimeout(() => this.connectAsClient(), 1000 + Math.random() * 2000);
                } else if (err.type === 'peer-unavailable' || err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error' || err.type === 'socket-closed') {
                    this._connecting = false;
                    this.scheduleRejoin(5000);
                } else {
                    console.warn('PeerJS notice:', err.type);
                }
            });

        } catch (e) {
            this._connecting = false;
            console.warn("Error creating Peer, falling back to client mode:", e);
            this.connectAsClient();
        }
    }

    connectAsClient() {
        if (this._connecting) return;
        this._connecting = true;
        clearTimeout(this._connGuard);
        this._connGuard = setTimeout(() => { this._connecting = false; }, 15000);
        try {
            if (this.peer && !this.peer.destroyed) {
                try { this.peer.destroy(); } catch (e) {}
            }
            this.isHost = false;
            this.peerOpen = false;
            this._role = 'client';
            this._hostRedials = 0;

            this.peer = new Peer(`rider-${this.localId}`, this.getPeerOptions());

            this.peer.on('open', () => {
                this._connecting = false;
                console.log('Connected as Client, joining host...');
                this.peerOpen = true;
                this.noteRejoinSuccess();
                this.updateNetStatus();
                const conn = this.peer.connect(this.unifiedRoomCode, { reliable: true });
                this.setupConnection(conn);
                this.monitorIce(conn);
            });

            this.peer.on('connection', (conn) => {
                // Mesh: diğer istemcilerden doğrudan bağlantı kabul et
                this.setupConnection(conn);
                this.monitorIce(conn);
            });

            this.peer.on('disconnected', () => {
                this._connecting = false;
                this.peerOpen = false;
                this.updateNetStatus();
                this.scheduleRejoin(5000);
            });

            this.peer.on('close', () => {
                this._connecting = false;
                this.peerOpen = false;
                this.updateNetStatus();
                this.scheduleRejoin(5000);
            });

            this.peer.on('error', (err) => {
                if (err.type === 'peer-unavailable') {
                    // Oda sahibi henüz oyunda değil; aralıklarla tekrar dene (sessiz)
                    // Devralma eşiği yüksek (10 deneme), o yüzden burada ek işlem yok
                    this._connecting = false;
                    this.redialHost(8000);
                } else if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error' || err.type === 'socket-closed') {
                    this._connecting = false;
                    this.scheduleRejoin(5000);
                } else {
                    console.warn('Peer client connection notice:', err);
                }
            });
        } catch (e) {
            this._connecting = false;
            console.warn("Client peer creation failed:", e);
        }
    }

    // ICE durumunu izle: failed → ICE restart + yeniden çevir (TURN retry)
    monitorIce(conn) {
        try {
            // PeerJS DataConnection peerConnection'ı geç oluşturur; birkaç kez dene
            let tries = 0;
            const attach = () => {
                const pc = conn && (conn.peerConnection || conn._pc || (conn.connection && conn.connection.peerConnection));
                if ((!pc || !pc.addEventListener) && tries < 10) {
                    tries++;
                    setTimeout(attach, 500);
                    return;
                }
                if (!pc || !pc.addEventListener || pc._mpMonitored) return;
                pc._mpMonitored = true;
                let failTimer = null;
                const onState = () => {
                    const st = pc.iceConnectionState || pc.connectionState || '';
                    if (st === 'failed') {
                        console.warn('WebRTC ICE failed (' + conn.peer + ') — TURN ile yeniden deneniyor...');
                        try { if (typeof pc.restartIce === 'function') pc.restartIce(); } catch (e) {}
                        clearTimeout(failTimer);
                        failTimer = setTimeout(() => {
                            try { conn.close(); } catch (e) {}
                            try { this.connections.delete(conn.peer); } catch (e) {}
                            this.updateNetStatus();
                            if (!this.isHost) this.redialHost(2000);
                        }, 2500);
                    } else if (st === 'disconnected') {
                        clearTimeout(failTimer);
                        failTimer = setTimeout(() => {
                            const cur = pc.iceConnectionState;
                            if (cur === 'disconnected' || cur === 'failed') {
                                try { conn.close(); } catch (e) {}
                            }
                        }, 6000);
                    } else if (st === 'connected' || st === 'completed' || st === 'connected ') {
                        clearTimeout(failTimer);
                        this._hostRedials = 0;
                    }
                };
                pc.addEventListener('iceconnectionstatechange', onState);
                pc.addEventListener('connectionstatechange', onState);
            };
            attach();
        } catch (e) { /* sessiz */ }
    }

    // Host: bağlı eş listesini herkese duyur → istemciler mesh kurar
    broadcastPeerList() {
        if (!this.isHost) return;
        const ids = [...this.connections.keys()];
        const pkt = { type: 'peer_list', peers: ids, senderId: this.localId };
        for (const c of this.connections.values()) {
            if (c && c.open) { try { c.send(pkt); } catch (e) {} }
        }
    }

    connectToMeshPeer(peerId) {
        if (!peerId || peerId === this.unifiedRoomCode) return;
        if (this.peer && peerId === this.peer.id) return;
        if (this.connections.has(peerId)) return;
        if (!this.peer || this.peer.destroyed || !this.peerOpen) return;
        try {
            const conn = this.peer.connect(peerId, { reliable: true });
            this.setupConnection(conn);
            this.monitorIce(conn);
        } catch (e) { /* sessiz */ }
    }

    setupConnection(conn) {
        // Aynı peer'e çift bağlantı açılmasını engelle (glare çözümü)
        if (this.connections.has(conn.peer)) {
            const existing = this.connections.get(conn.peer);
            if (existing && existing.open) return;
        }
        conn.on('open', () => {
            const isNew = !this.connections.has(conn.peer) || !this.connections.get(conn.peer).open;
            this.connections.set(conn.peer, conn);
            this._hostRedials = 0;
            console.log('Connection established with peer:', conn.peer);
            // Aynı eşe yeniden bağlanmalarda bildirim seli olmasın
            if (isNew) {
                this.game.showNotification("Gökyüzüne Yeni Bir Süvari Katıldı!", "#60a5fa");
            }
            this.updateNetStatus();

            // Host yeni katılan eşe mesh listesini gönder
            if (this.isHost) this.broadcastPeerList();

            // Request spawn anchor position if not spawned near someone yet
            if (!this.hasSpawnedNearOther && this.game.isPlaying) {
                try {
                    conn.send({
                        type: 'request_anchor',
                        senderId: this.localId
                    });
                } catch (e) {}
            }
        });

        conn.on('data', (data) => {
            if (!data || data.senderId === this.localId) return;
            this.handleIncomingPacket(data, conn);

            // Host relays messages to other connected peers (peer_list hariç)
            if (this.isHost && data.type !== 'peer_list') {
                for (const [otherPeer, otherConn] of this.connections.entries()) {
                    if (otherPeer !== conn.peer && otherConn.open) {
                        try { otherConn.send(data); } catch (e) {}
                    }
                }
            }
        });

        conn.on('close', () => {
            // Başka bir bağlantı aynı peer için açıksa silme
            if (this.connections.get(conn.peer) === conn) {
                this.connections.delete(conn.peer);
            }
            this.updateNetStatus();
            if (this.isHost) this.broadcastPeerList();
            // İstemciysen ve oda sahibine giden bağ koptuysa yeniden çevir
            // (mesh eşleri dururken host'a sessizce redial)
            if (!this.isHost && conn.peer === this.unifiedRoomCode) {
                this.redialHost(3000);
            }
        });

        conn.on('error', () => {
            if (this.connections.get(conn.peer) === conn) {
                this.connections.delete(conn.peer);
            }
            this.updateNetStatus();
            if (!this.isHost && conn.peer === this.unifiedRoomCode) {
                this.redialHost(4000);
            }
        });
    }

    startSync() {
        if (this.syncInterval) clearInterval(this.syncInterval);

        // Broadcast presence announcement on startup
        this.broadcastPacket({
            type: 'hello',
            senderId: this.localId
        });

        // Menüdeyken açılmış bağlantılar varsa onlardan konum çapası iste
        // (iki PC de menüde bekleyip sonra başlarsa diye)
        for (const conn of this.connections.values()) {
            if (conn.open) {
                try { conn.send({ type: 'request_anchor', senderId: this.localId }); } catch (e) {}
            }
        }

        // Broadcast local state at ~25 Hz
        this.syncInterval = setInterval(() => {
            if (!this.game.isPlaying) return;
            this.broadcastLocalState();
        }, 40);

        // HTTP fallback: WebRTC'siz de senkron + yan yana spawn (~1 Hz, ucuz)
        this.startHttpFallback();
    }

    startHttpFallback() {
        if (this._httpTimer) clearInterval(this._httpTimer);
        this._httpTimer = setInterval(() => this.httpTick(), 900);
        this.httpTick();
    }

    buildHttpPayload() {
        const dragon = this.game.dragon;
        if (!dragon) return null;
        return {
            id: this.localId,
            name: this.game.riderName || "Süvari",
            gender: this.game.riderGender || "male",
            colors: {
                type: this.game.dragonColors.type,
                ultimate: this.game.ultimate.active,
                elapsed: this.game.ultimate.elapsed,
                scale: this.game.dragonColors.scale,
                wing: this.game.dragonColors.wing,
                eye: this.game.dragonColors.eye,
                armor: this.game.riderColors.armor,
                cape: this.game.riderColors.cape
            },
            x: dragon.group.position.x,
            y: dragon.group.position.y,
            z: dragon.group.position.z,
            pitch: this.game.pitch,
            yaw: this.game.yaw,
            roll: this.game.roll,
            speed: this.game.speed,
            flapPhase: dragon.flapPhase,
            isBoosting: this.game.isBoosting,
            isFiring: this.game.isFiring,
            locomotionMode: this.game.locomotionMode || 'flying',
            walkSpeed: this.game.walkSpeed || 0,
            score: this.game.score || 0
        };
    }

    async httpTick() {
        if (this._httpBusy) return;
        if (!this.game || !this.game.isPlaying) return;
        const payload = this.buildHttpPayload();
        if (!payload) return;
        this._httpBusy = true;
        try {
            const ctrl = new AbortController();
            const to = setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, 6000);
            const res = await fetch(this.httpUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
                signal: ctrl.signal,
                cache: 'no-store'
            });
            clearTimeout(to);
            if (!res.ok) return;
            const json = await res.json();
            const peers = json && json.peers;
            if (!Array.isArray(peers)) return;
            const now = Date.now();
            for (const p of peers) {
                if (!p || p.id === this.localId) continue;
                if (typeof p.x !== 'number' || typeof p.y !== 'number' || typeof p.z !== 'number') continue;
                if (!isFinite(p.x) || !isFinite(p.y) || !isFinite(p.z)) continue;
                // WebRTC taze veri veriyorsa HTTP ile ezme (titremeyi önler)
                const existing = this.remotePlayers.get(p.id);
                if (existing && existing.lastRtc && (now - existing.lastRtc) < 3000) continue;
                this.handleIncomingPacket({
                    type: 'state',
                    senderId: p.id,
                    name: p.name,
                    gender: p.gender,
                    colors: p.colors,
                    x: p.x, y: p.y, z: p.z,
                    pitch: p.pitch || 0, yaw: p.yaw || 0, roll: p.roll || 0,
                    speed: p.speed || 50,
                    flapPhase: p.flapPhase || 0,
                    isBoosting: !!p.isBoosting,
                    isFiring: !!p.isFiring,
                    locomotionMode: p.locomotionMode || 'flying',
                    walkSpeed: p.walkSpeed || 0,
                    score: p.score || 0
                }, null, true);
            }
        } catch (e) { /* sunucu yoksa sessiz: oyun tek kişilik devam eder */ }
        finally { this._httpBusy = false; }
    }

    broadcastPacket(payload) {
        if (!payload) return;
        if (!payload.senderId) payload.senderId = this.localId;
        if (this.broadcastChannel) {
            try { this.broadcastChannel.postMessage(payload); } catch (e) {}
        }
        for (const conn of this.connections.values()) {
            if (conn && conn.open) {
                try { conn.send(payload); } catch (e) {}
            }
        }
    }

    broadcastLocalState() {
        const dragon = this.game.dragon;
        if (!dragon) return;

        const payload = {
            type: 'state',
            senderId: this.localId,
            name: this.game.riderName || "Süvari",
            gender: this.game.riderGender || "male",
            colors: {
                type: this.game.dragonColors.type,
                ultimate: this.game.ultimate.active,
                elapsed: this.game.ultimate.elapsed,
                scale: this.game.dragonColors.scale,
                wing: this.game.dragonColors.wing,
                eye: this.game.dragonColors.eye,
                armor: this.game.riderColors.armor,
                cape: this.game.riderColors.cape
            },
            x: dragon.group.position.x,
            y: dragon.group.position.y,
            z: dragon.group.position.z,
            pitch: this.game.pitch,
            yaw: this.game.yaw,
            roll: this.game.roll,
            speed: this.game.speed,
            flapPhase: dragon.flapPhase,
            isBoosting: this.game.isBoosting,
            isFiring: this.game.isFiring,
            locomotionMode: this.game.locomotionMode || 'flying',
            walkSpeed: this.game.walkSpeed || 0,
            score: this.game.score || 0
        };

        this.broadcastPacket(payload);
    }

    handleIncomingPacket(data, fromConn, viaHttp) {
        if(!data || data.senderId===this.localId) return;
        if(!this.game.isPlaying && data.type!=='peer_list') return;
        if (data.type === 'peer_list' && Array.isArray(data.peers)) {
            // Mesh: hostun bildirdiği diğer eşlere doğrudan bağlan
            // (host relay'e bağımlı kalmamak için)
            for (const pid of data.peers) {
                if (pid && pid !== this.unifiedRoomCode) this.connectToMeshPeer(pid);
            }
            return;
        }

        if (data.type === 'hello') {
            // Yeni katılan oyuncuya konumumuzu çapa olarak gönder (hızlı buluşma)
            if (this.game.isPlaying && this.game.dragon) {
                const p = this.game.dragon.group.position;
                this.broadcastPacket({
                    type: 'anchor_reply',
                    targetId: data.senderId,
                    x: p.x,
                    y: p.y,
                    z: p.z,
                    yaw: this.game.yaw
                });
            }
            return;
        }

        if (data.type === 'shoot_fireball') {
            if (this.game && this.game.shootFireball) {
                const origin = new THREE.Vector3(data.origin[0], data.origin[1], data.origin[2]);
                const dir = new THREE.Vector3(data.dir[0], data.dir[1], data.dir[2]);
                this.game.shootFireball(origin, dir, data.speed, data.senderId, data.shooterName, data.color, false, data.breed ?? 0, data.hand, !!data.ulti);
                if (window.soundSystem) window.soundSystem.playFireballLaunch();
            }
            return;
        }

        if (data.type === 'player_killed') {
            // Biri birini düşürdü — öldüren bensem skoruma +20 yaz
            if (data.killerId === this.localId && this.game && this.game.isPlaying) {
                this.game.addScore(this.game.KILL_POINTS || 20, `${data.victimName || 'Rakip'} düşürüldü!`, 'kill');
            }
            return;
        }

        if (data.type === 'request_anchor') {
            // Reply with our current position so new player can spawn near us!
            if (this.game.isPlaying && this.game.dragon) {
                const p = this.game.dragon.group.position;
                this.broadcastPacket({
                    type: 'anchor_reply',
                    targetId: data.senderId,
                    x: p.x,
                    y: p.y,
                    z: p.z,
                    yaw: this.game.yaw
                });
            }
            return;
        }

        if (data.type === 'anchor_reply' && data.targetId === this.localId) {
            this.spawnNearPosition(data.x, data.y, data.z, data.yaw);
            return;
        }

        if (data.type === 'state') {
            // If local player hasn't spawned near another player yet, spawn near this first incoming player!
            if (!this.hasSpawnedNearOther && this.game.isPlaying && !data.isAI) {
                this.spawnNearPosition(data.x, data.y, data.z, data.yaw);
            }

            let remote = this.remotePlayers.get(data.senderId);
            if (!remote) {
                remote = this.createRemotePlayer(data.senderId, data.name, data.gender, data.colors);
                this.remotePlayers.set(data.senderId, remote);
                this.game.showNotification(`${data.name} gökyüzüne katıldı!`, "#ffd700");
            }

            // Update custom colors if changed
            if (data.colors && remote.dragon && remote.rider) {
                remote.dragon.setCustomization({
                    type: data.colors.type,
                    scale: data.colors.scale,
                    wing: data.colors.wing,
                    eye: data.colors.eye
                });
                remote.rider.setCustomization({
                    armorColor: data.colors.armor,
                    capeColor: data.colors.cape
                });
            }

            const remaining=data.colors?.ultimate;
            if(Number.isFinite(remaining)&&remaining>0&&Number.isFinite(data.colors.elapsed)) {
                remote.effect ??= new AbilityEffect(remote.dragon.group);
                remote.remaining=Math.min(remaining,8);
                remote.elapsed=data.colors.elapsed;
            } else if(remote.effect) remote.remaining=0;

            // Update transform
            remote.targetPos.set(data.x, data.y, data.z);
            remote.targetEuler.set(data.pitch, data.yaw, data.roll, 'YXZ');
            remote.targetQuat.setFromEuler(remote.targetEuler);
            remote.speed = data.speed;
            remote.flapPhase = data.flapPhase;
            remote.isBoosting = data.isBoosting;
            remote.isFiring = data.isFiring;
            remote.locomotionMode = data.locomotionMode || 'flying';
            remote.walkSpeed = data.walkSpeed || 0;
            remote.score = (typeof data.score === 'number') ? data.score : (remote.score || 0);
            remote.lastSeen = Date.now();
            if (!viaHttp) remote.lastRtc = remote.lastSeen;
            this.updateNetStatus();

            if (remote.rider && remote.name !== data.name) {
                remote.name = data.name;
                remote.rider.setName(data.name, data.gender);
            }
        }
    }

    spawnNearPosition(x, y, z, yaw = 0) {
        if (this.hasSpawnedNearOther) return;
        if (!isFinite(x) || !isFinite(y) || !isFinite(z)) return;
        if (!isFinite(yaw)) yaw = 0;
        this.hasSpawnedNearOther = true;

        // Son oyuncunun ARKASINA doğ (içine değil): ileri vektörün tersi yönünde 65-90m
        const behindDist = 65 + Math.random() * 25;
        const sideJitter = (Math.random() - 0.5) * 30; // hafif yan payı (aynı hatta çakışmayı önler)
        const fwdX = -Math.sin(yaw);
        const fwdZ = -Math.cos(yaw);
        const spawnX = x - fwdX * behindDist - fwdZ * sideJitter;
        const spawnZ = z - fwdZ * behindDist + fwdX * sideJitter;

        // Havada bırak: hem diğer oyuncunun üstünde hem arazinin güvenli üstünde
        let groundH = 0;
        try { groundH = this.game.terrain.getHeight(spawnX, spawnZ); } catch (e) {}
        const seaFloor = (this.game.terrain && this.game.terrain.seaLevel) || 0;
        const floorY = Math.max(groundH, seaFloor);
        const spawnY = Math.max(y + 4 + Math.random() * 8, floorY + 35);

        this.game.dragon.group.position.set(spawnX, spawnY, spawnZ);
        this.game.yaw = yaw; // aynı yöne bak, birliği takip et
        this.game.pitch = 0;
        this.game.roll = 0;
        this.game.targetPitch = 0;
        this.game.targetRoll = 0;
        // Yerde başlama: havada doğuyorsan uçuş moduna geç
        if (this.game.locomotionMode === 'ground') {
            this.game.locomotionMode = 'flying';
            this.game.speed = Math.max(this.game.speed, this.game.cruiseSpeed || 58);
            this.game.verticalSpeed = 0;
            this.game.walkSpeed = 0;
        }
        this.game.showNotification("Süvari birliğinin arkasına katıldın!", "#10b981");
    }

    createRemotePlayer(id, name, gender, colors = null, isAI = false) {
        const dragon = new Dragon(colors?.type);
        if (this.game) dragon.terrain = this.game.terrain;
        const rider = new Rider({ name: name, gender: gender });

        // Apply custom colors or defaults
        if (colors) {
            dragon.setCustomization({
                scale: colors.scale,
                wing: colors.wing,
                eye: colors.eye
            });
            rider.setCustomization({
                armorColor: colors.armor,
                capeColor: colors.cape
            });
        }

        dragon.setRider(rider);
        this.game.scene.add(dragon.group);

        return {
            id: id,
            name: name,
            gender: gender,
            isAI: isAI,
            dragon: dragon,
            rider: rider,
            targetPos: new THREE.Vector3(0, 120, 0),
            targetEuler: new THREE.Euler(),
            targetQuat: new THREE.Quaternion(),
            speed: 50,
            flapPhase: 0,
            isBoosting: false,
            isFiring: false,
            score: 0,
            lastSeen: Date.now()
        };
    }

    update(delta) {
        const now = Date.now();
        const playerList = [];

        for (const [id, remote] of this.remotePlayers.entries()) {
            if (!remote.isAI && now - remote.lastSeen > 12000) {
                this.game.scene.remove(remote.dragon.group);
                Rig.dispose(remote.dragon.group);
                this.remotePlayers.delete(id);
                continue;
            }

            remote.dragon.group.position.lerp(remote.targetPos, delta * 7.0);
            remote.dragon.group.quaternion.slerp(remote.targetQuat, delta * 6.5);

            if(remote.effect) {
                remote.remaining=Math.max(0,remote.remaining-delta);
                remote.elapsed+=delta;
                remote.effect.show(remote.dragon.breed.id,remote.elapsed,remote.remaining);
            }
            const speedRatio = (remote.speed - 25) / 100;
            _MP_EULER.setFromQuaternion(remote.dragon.group.quaternion, 'YXZ');
            const euler = _MP_EULER;
            if(Number.isFinite(remote.flapPhase)) remote.dragon.flapPhase=remote.flapPhase;
            remote.dragon.update(delta, speedRatio, remote.isBoosting, euler.z, euler.x, false, 0, remote.locomotionMode || 'flying', remote.walkSpeed || 0, this.game ? this.game.terrain : null);

            // Trigger landing dust shockwave if remote player just landed
            if (remote.locomotionMode === 'ground' && remote.prevLocomotionMode === 'flying') {
                if (this.game && this.game.createLandingDustShockwave) {
                    this.game.createLandingDustShockwave(remote.dragon.group.position, remote.speed);
                }
            }
            remote.prevLocomotionMode = remote.locomotionMode;

            if (remote.isFiring && this.game && this.game.emitFireParticle) {
                const mouthPos = remote.dragon.getMouthWorldPosition();
                const fwd = remote.dragon.getHeadForwardDirection ? remote.dragon.getHeadForwardDirection() : remote.dragon.getForwardDirection();
                this.game.emitFireParticle(mouthPos, fwd, remote.speed);
            }

            const dist = this.game.dragon.group.position.distanceTo(remote.dragon.group.position);
            playerList.push({
                id: remote.id,
                name: remote.name,
                gender: remote.gender,
                isAI: remote.isAI,
                position: remote.dragon.group.position,
                score: remote.score || 0,
                dist: Math.round(dist)
            });
        }

        // Update HUD list and provide list for Compass Bar
        this.activePlayersList = playerList;
        this.updatePlayerListHUD(playerList);
        this.updateNetStatus();
    }

    updatePlayerListHUD(playerList) {
        const container = document.getElementById('riders-list');
        if (!container) return;

        // İmza değişmedikçe DOM'a dokunma (her kare innerHTML jank yapar);
        // yine de en geç 500ms'de bir tazele (mesafeler akar)
        const now = (typeof performance !== 'undefined') ? performance.now() : Date.now();
        const meScore = this.game ? (this.game.score || 0) : 0;
        const meName = this.game ? (this.game.riderName || 'Süvari') : 'Süvari';
        const sig = meName + '|' + meScore + '|' + playerList.map(p => p.id + ':' + (p.score || 0)).join(',');
        if (sig === this._ridersSig && now - (this._ridersTs || 0) < 500) return;
        this._ridersSig = sig;
        this._ridersTs = now;

        const esc = (s) => String(s == null ? '' : s).replace(/[<>&"]/g, '');
        // Kendini en üstte puanla göster
        const me = this.game ? { name: (this.game.riderName || 'Süvari') + ' (Sen)', gender: this.game.riderGender, score: this.game.score || 0, dist: 0, self: true } : null;

        let html = '';
        if (me) {
            html += `
                <div class="rider-item">
                    <div class="rider-info"><strong>${esc(me.name)}</strong><span class="rider-score">${me.score}</span></div>
                    <div class="rider-dist">—</div>
                </div>
            `;
        }

        if (playerList.length === 0) {
            if (!me) {
                container.innerHTML = '<div class="rider-item-empty">Gökyüzünde tek başınızasınız...</div>';
                return;
            }
            container.innerHTML = html + '<div class="rider-item-empty">Başka süvari yok — arkadaşın aynı siteyle oyuna girsin!</div>';
            const countEl = document.getElementById('rider-count-val');
            if (countEl) countEl.textContent = '1';
            return;
        }

        const sorted = [...playerList].sort((a, b) => (b.score || 0) - (a.score || 0));
        sorted.forEach(p => {
            const aiBadge = p.isAI ? '<span class="ai-badge">Yoldaş</span>' : '';
            html += `
                <div class="rider-item">
                    <div class="rider-info"><strong>${esc(p.name)}</strong> ${aiBadge}<span class="rider-score">${Number(p.score) || 0}</span></div>
                    <div class="rider-dist">${p.dist} m</div>
                </div>
            `;
        });
        container.innerHTML = html;

        const countEl = document.getElementById('rider-count-val');
        if (countEl) countEl.textContent = playerList.length + 1;
    }
}

window.MultiplayerManager = MultiplayerManager;
