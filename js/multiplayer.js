/**
 * multiplayer.js - Serverless Online Pool Mesh (Cloudflare Workers / Static Edge + Local Multi-Tab)
 * Uses a 6-slot deterministic PeerJS WebRTC beacon pool with full peer gossip, TTL-2 relay,
 * pre-warmed menu lobby presence, shot-hit deduplication, and optional PHP fallback where available.
 */

const _MP_EULER = typeof THREE !== 'undefined' ? new THREE.Euler() : null;

class MultiplayerManager {
    constructor(game) {
        this.game = game;
        this.localId = 'rider_' + Math.random().toString(36).slice(2, 8);
        const host = (location.hostname || '').toLowerCase();
        this.localOnly = ['127.0.0.1', 'localhost', '[::1]', ''].includes(host);
        this.staticEdgeHost = /\.(workers\.dev|pages\.dev|github\.io|netlify\.app|vercel\.app)$/i.test(host);

        const slug = (host || 'local').replace(/[^a-z0-9]/gi, '-');
        this.unifiedRoomCode = 'yelkiran-' + slug;
        this.poolPrefix = 'yelkiran-pool-' + slug + '-';
        this.poolSize = 6;
        this.slotIndex = -1;

        this.peer = null;
        this.myPeerId = null;
        this.connections = new Map(); // peerId -> DataConnection
        this.pendingDials = new Map(); // peerId -> timestamp
        this.remotePlayers = new Map(); // senderId -> remote rider state
        this.lobbyPeers = new Map(); // senderId -> lastSeen timestamp (includes players in menu)
        this._seenMsgs = new Set();
        this._processedShots = new Set();
        this._msgSeq = 0;

        this.syncInterval = null;
        this._meshTimer = null;
        this.hasSpawnedNearOther = false;
        this.isHost = false;
        this.reconnectTimer = null;
        this.peerOpen = false;

        // Optional HTTP fallback relay (disabled automatically on static hosts like *.workers.dev)
        this.httpUrl = 'api/state.php';
        this._httpTimer = null;
        this._httpBusy = false;
        this._httpUnsupported = this.staticEdgeHost;

        // 1. Instant same-browser multi-tab sync
        this.initBroadcastChannel();

        // 2. Cleanly release beacon slot and notify peers when tab closes or refreshes
        const cleanup = () => this.shutdown();
        window.addEventListener('pagehide', cleanup);
        window.addEventListener('beforeunload', cleanup);

        // 3. Pre-warm online pool immediately on non-local URLs so players drop into the pool right away
        if (!this.localOnly) {
            setTimeout(() => this.connectToGlobalRealm(), 60);
        }
        this.startMeshMaintenance();
        this.updateNetStatus();
    }

    slotId(index) {
        return this.poolPrefix + index;
    }

    isBeaconId(peerId) {
        return typeof peerId === 'string' && peerId.startsWith(this.poolPrefix);
    }

    getRtcConfig() {
        return {
            iceServers: [
                { urls: 'stun:stun.cloudflare.com:3478' },
                { urls: 'stun:stun.l.google.com:19302' },
                { urls: 'stun:stun1.l.google.com:19302' },
                { urls: 'stun:stun2.l.google.com:19302' },
            ],
        };
    }

    getPeerOptions() {
        return {
            debug: 0,
            host: '0.peerjs.com',
            port: 443,
            path: '/',
            secure: true,
            pingInterval: 12000,
            config: this.getRtcConfig(),
        };
    }

    activeOnlineCount() {
        const now = Date.now();
        const ids = new Set([this.localId]);
        for (const [id, remote] of this.remotePlayers.entries()) {
            if (now - remote.lastSeen <= 12000) ids.add(id);
        }
        for (const [id, ts] of this.lobbyPeers.entries()) {
            if (now - ts <= 12000) ids.add(id);
        }
        return ids.size;
    }

    updateNetStatus() {
        const onlineTotal = this.activeOnlineCount();
        const inSkyCount = this.remotePlayers.size + 1;
        const txt = this.localOnly
            ? 'Yerel'
            : !this.peerOpen
              ? 'Havuz bağlanıyor…'
              : onlineTotal > 1
                ? `Çevrimiçi: ${onlineTotal}`
                : 'Çevrimiçi Havuz';
        if (txt !== this._netTxt) {
            this._netTxt = txt;
            if (!this._badgeEl) this._badgeEl = document.querySelector('.room-badge');
            if (this._badgeEl) {
                this._badgeEl.textContent = txt;
                this._badgeEl.style.color = !this.localOnly && !this.peerOpen ? '#fbbf24' : '';
            }
        }

        const menuTxt = this.localOnly
            ? 'Yerel çoklu sekme hazır'
            : !this.peerOpen
              ? 'Çevrimiçi havuza bağlanılıyor…'
              : onlineTotal > 1
                ? `Çevrimiçi havuz · ${onlineTotal} süvari bağlı`
                : 'Çevrimiçi havuz hazır · Bekleniyor';
        if (menuTxt !== this._menuNetTxt) {
            this._menuNetTxt = menuTxt;
            if (!this._menuBadgeEl) this._menuBadgeEl = document.getElementById('online-pool-status');
            if (this._menuBadgeEl) {
                this._menuBadgeEl.textContent = menuTxt;
                this._menuBadgeEl.dataset.ready = this.localOnly || this.peerOpen ? '1' : '0';
            }
        }

        const cnt = this.game && this.game.isPlaying ? String(Math.max(inSkyCount, onlineTotal)) : null;
        if (cnt !== this._cntTxt) {
            this._cntTxt = cnt;
            if (!this._countEl) this._countEl = document.getElementById('rider-count-val');
            if (this._countEl && cnt !== null) this._countEl.textContent = cnt;
        }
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

    shutdown() {
        try {
            this.broadcastPacket({ type: 'leave', senderId: this.localId });
        } catch (e) {}
        if (this.syncInterval) clearInterval(this.syncInterval);
        if (this._meshTimer) clearInterval(this._meshTimer);
        if (this._httpTimer) clearInterval(this._httpTimer);
        if (this.peer && !this.peer.destroyed) {
            try {
                this.peer.destroy();
            } catch (e) {}
        }
    }

    // Periodic pool discovery & presence gossip so all visitors on the URL converge into one shared pool.
    startMeshMaintenance() {
        if (this._meshTimer) clearInterval(this._meshTimer);
        this._meshTimer = setInterval(() => {
            const now = Date.now();
            for (const [id, ts] of this.lobbyPeers.entries()) {
                if (now - ts > 14000) this.lobbyPeers.delete(id);
            }
            for (const [pid, ts] of this.pendingDials.entries()) {
                if (now - ts > 7000) this.pendingDials.delete(pid);
            }

            if (!this.localOnly) {
                if (!this.peer || this.peer.destroyed) {
                    this.connectToGlobalRealm();
                } else if (this.peer.disconnected && !this._connecting) {
                    try {
                        this.peer.reconnect();
                    } catch (e) {
                        this.scheduleRejoin(3500);
                    }
                } else if (this.peerOpen) {
                    this.dialPoolBeacons();
                    this.broadcastPeerList();
                }
            }

            this.broadcastPacket(
                {
                    type: 'presence',
                    senderId: this.localId,
                    peerId: this.myPeerId || '',
                    playing: Boolean(this.game && this.game.isPlaying),
                },
                false,
            );
            this.updateNetStatus();
        }, 3500);
    }

    scheduleRejoin(baseDelayMs = 3000) {
        if (this.reconnectTimer || this.localOnly) return;
        this.updateNetStatus();
        this._rejoinAttempts = (this._rejoinAttempts || 0) + 1;
        const backoff = Math.min(25000, baseDelayMs * Math.pow(1.45, this._rejoinAttempts - 1));
        const delay = backoff + Math.random() * 800;
        this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            if (this.peer && !this.peer.destroyed && this.peer.disconnected) {
                try {
                    this.peer.reconnect();
                    return;
                } catch (e) {}
            }
            this.connectToGlobalRealm();
        }, delay);
    }

    // Claim the first free beacon slot (0..5), or join as rider-<localId> if all 6 beacons are live.
    connectToGlobalRealm(trySlot = 0) {
        if (this.localOnly) return;
        if (typeof Peer === 'undefined') return;
        if (this.peer && this.peerOpen && !this.peer.destroyed) return;
        if (this._connecting) return;

        this._connecting = true;
        clearTimeout(this._connGuard);
        this._connGuard = setTimeout(() => {
            this._connecting = false;
        }, 12000);

        if (this.peer && !this.peer.destroyed) {
            try {
                this.peer.destroy();
            } catch (e) {}
        }

        this.peerOpen = false;
        const claimBeacon = trySlot >= 0 && trySlot < this.poolSize;
        const desiredId = claimBeacon ? this.slotId(trySlot) : `rider-${this.localId}`;
        this.slotIndex = claimBeacon ? trySlot : -1;
        this.isHost = claimBeacon;

        try {
            const peer = (this.peer = new Peer(desiredId, this.getPeerOptions()));

            peer.on('open', (id) => {
                if (peer !== this.peer) return;
                this._connecting = false;
                clearTimeout(this._connGuard);
                this.myPeerId = id;
                this.peerOpen = true;
                this._rejoinAttempts = 0;
                this.updateNetStatus();

                // Immediately link with all active pool beacons and announce presence
                this.dialPoolBeacons();
                this.broadcastPacket(
                    {
                        type: 'presence',
                        senderId: this.localId,
                        peerId: id,
                        playing: Boolean(this.game && this.game.isPlaying),
                    },
                    false,
                );
                if (this.game && this.game.isPlaying) {
                    this.requestAnchorFromPool();
                }
            });

            peer.on('connection', (conn) => {
                if (peer !== this.peer) return;
                this.setupConnection(conn, false);
                this.monitorIce(conn);
            });

            peer.on('disconnected', () => {
                if (peer !== this.peer) return;
                this._connecting = false;
                this.peerOpen = false;
                this.updateNetStatus();
                this.scheduleRejoin(3000);
            });

            peer.on('close', () => {
                if (peer !== this.peer) return;
                this._connecting = false;
                this.peerOpen = false;
                this.isHost = false;
                this.updateNetStatus();
                this.scheduleRejoin(3500);
            });

            peer.on('error', (err) => {
                if (peer !== this.peer) return;
                const type = err && err.type;
                if (type === 'unavailable-id') {
                    // Slot is already held by another online player (or brief zombie); try next slot immediately!
                    this._connecting = false;
                    clearTimeout(this._connGuard);
                    try {
                        peer.destroy();
                    } catch (e) {}
                    const nextSlot = claimBeacon ? trySlot + 1 : -1;
                    setTimeout(() => this.connectToGlobalRealm(nextSlot), 50 + Math.random() * 70);
                } else if (type === 'peer-unavailable') {
                    // Normal when dialing an empty beacon slot — ignore quietly.
                    this._connecting = false;
                } else if (
                    type === 'network' ||
                    type === 'server-error' ||
                    type === 'socket-error' ||
                    type === 'socket-closed'
                ) {
                    this._connecting = false;
                    this.peerOpen = false;
                    this.scheduleRejoin(3500);
                } else {
                    this._connecting = false;
                }
            });
        } catch (e) {
            this._connecting = false;
            this.scheduleRejoin(4000);
        }
    }

    dialPoolBeacons() {
        if (!this.peer || this.peer.destroyed || !this.peerOpen) return;
        for (let k = 0; k < this.poolSize; k++) {
            const targetId = this.slotId(k);
            if (targetId === this.myPeerId) continue;
            // Deterministic tie-breaker: if both are beacons, higher-index beacon initiates first;
            // lower-index beacon also dials on maintenance sweep if not yet linked.
            if (this.slotIndex >= 0 && k > this.slotIndex && (this._sweepCount || 0) < 1) continue;
            this.connectToMeshPeer(targetId);
        }
        this._sweepCount = (this._sweepCount || 0) + 1;
    }

    connectToMeshPeer(peerId) {
        if (!peerId || peerId === this.myPeerId) return;
        if (!this.peer || this.peer.destroyed || !this.peerOpen) return;
        const existing = this.connections.get(peerId);
        if (existing && existing.open) return;
        const pendingTs = this.pendingDials.get(peerId);
        if (pendingTs && Date.now() - pendingTs < 6500) return;

        this.pendingDials.set(peerId, Date.now());
        try {
            const conn = this.peer.connect(peerId, { reliable: true });
            this.setupConnection(conn, true);
            this.monitorIce(conn);
        } catch (e) {
            this.pendingDials.delete(peerId);
        }
    }

    monitorIce(conn) {
        try {
            let tries = 0;
            const attach = () => {
                const pc =
                    conn &&
                    (conn.peerConnection || conn._pc || (conn.connection && conn.connection.peerConnection));
                if ((!pc || !pc.addEventListener) && tries < 10) {
                    tries++;
                    setTimeout(attach, 450);
                    return;
                }
                if (!pc || !pc.addEventListener || pc._mpMonitored) return;
                pc._mpMonitored = true;
                let failTimer = null;
                const onState = () => {
                    const st = pc.iceConnectionState || pc.connectionState || '';
                    if (st === 'failed') {
                        try {
                            if (typeof pc.restartIce === 'function') pc.restartIce();
                        } catch (e) {}
                        clearTimeout(failTimer);
                        failTimer = setTimeout(() => {
                            try {
                                conn.close();
                            } catch (e) {}
                            if (this.connections.get(conn.peer) === conn) this.connections.delete(conn.peer);
                            this.pendingDials.delete(conn.peer);
                            this.updateNetStatus();
                        }, 2500);
                    } else if (st === 'disconnected') {
                        clearTimeout(failTimer);
                        failTimer = setTimeout(() => {
                            const cur = pc.iceConnectionState;
                            if (cur === 'disconnected' || cur === 'failed') {
                                try {
                                    conn.close();
                                } catch (e) {}
                            }
                        }, 5500);
                    } else if (st === 'connected' || st === 'completed') {
                        clearTimeout(failTimer);
                    }
                };
                pc.addEventListener('iceconnectionstatechange', onState);
                pc.addEventListener('connectionstatechange', onState);
            };
            attach();
        } catch (e) {}
    }

    broadcastPeerList() {
        const openIds = [];
        if (this.myPeerId) openIds.push(this.myPeerId);
        for (const [pid, c] of this.connections.entries()) {
            if (c && c.open) openIds.push(pid);
        }
        if (openIds.length < 2) return;
        const pkt = { type: 'peer_list', peers: openIds, senderId: this.localId };
        for (const c of this.connections.values()) {
            if (c && c.open) {
                try {
                    c.send(pkt);
                } catch (e) {}
            }
        }
    }

    setupConnection(conn, isOutbound = false) {
        if (!conn || !conn.peer) return;
        const existing = this.connections.get(conn.peer);
        if (existing && existing.open) {
            // Glare tie-breaker: keep one clean deterministic DataChannel per peer pair.
            const keepExisting = isOutbound ? this.myPeerId < conn.peer : this.myPeerId > conn.peer;
            if (keepExisting) {
                try {
                    conn.close();
                } catch (e) {}
                return;
            }
        }

        conn.on('open', () => {
            this.pendingDials.delete(conn.peer);
            const prev = this.connections.get(conn.peer);
            const wasOpen = prev && prev.open;
            if (prev && prev !== conn && prev.open) {
                try {
                    prev.close();
                } catch (e) {}
            }
            this.connections.set(conn.peer, conn);
            this.updateNetStatus();

            // Share known mesh peers immediately so everyone converges into the same online pool
            this.broadcastPeerList();
            try {
                conn.send({
                    type: 'presence',
                    senderId: this.localId,
                    peerId: this.myPeerId || '',
                    playing: Boolean(this.game && this.game.isPlaying),
                });
            } catch (e) {}

            if (!wasOpen && this.game && this.game.isPlaying) {
                if (!this.hasSpawnedNearOther) {
                    try {
                        conn.send({ type: 'request_anchor', senderId: this.localId });
                    } catch (e) {}
                }
                this.broadcastLocalState();
            }
        });

        conn.on('data', (data) => {
            if (!data || data.senderId === this.localId) return;
            const isFresh = this.rememberMessage(data);
            if (!isFresh) return;

            this.handleIncomingPacket(data, conn, false);

            // Beacon nodes relay TTL-2 packets across peers that haven't completed direct P2P hole-punching yet
            if (this.slotIndex >= 0 && data.type !== 'peer_list' && (data._ttl || 0) > 1) {
                const forwarded = { ...data, _ttl: data._ttl - 1 };
                for (const [otherPeer, otherConn] of this.connections.entries()) {
                    if (otherPeer !== conn.peer && otherConn && otherConn.open) {
                        try {
                            otherConn.send(forwarded);
                        } catch (e) {}
                    }
                }
            }
        });

        const onDisconnect = () => {
            this.pendingDials.delete(conn.peer);
            if (this.connections.get(conn.peer) === conn) {
                this.connections.delete(conn.peer);
            }
            this.updateNetStatus();
        };
        conn.on('close', onDisconnect);
        conn.on('error', onDisconnect);
    }

    rememberMessage(data) {
        if (!data._mid) return true;
        if (this._seenMsgs.has(data._mid)) return false;
        this._seenMsgs.add(data._mid);
        if (this._seenMsgs.size > 600) {
            const first = this._seenMsgs.values().next().value;
            this._seenMsgs.delete(first);
        }
        return true;
    }

    markShotProcessed(shotId) {
        if (!shotId) return true;
        if (this._processedShots.has(shotId)) return false;
        this._processedShots.add(shotId);
        if (this._processedShots.size > 300) {
            const first = this._processedShots.values().next().value;
            this._processedShots.delete(first);
        }
        return true;
    }

    requestAnchorFromPool() {
        if (this.hasSpawnedNearOther) return;
        this.broadcastPacket({ type: 'hello', senderId: this.localId, peerId: this.myPeerId || '' });
        this.broadcastPacket({ type: 'request_anchor', senderId: this.localId });
    }

    startSync() {
        if (this.syncInterval) clearInterval(this.syncInterval);

        if (!this.localOnly) {
            this.connectToGlobalRealm();
            this.dialPoolBeacons();
        }
        this.requestAnchorFromPool();

        // Broadcast local flight state at 25 Hz
        this.syncInterval = setInterval(() => {
            if (!this.game.isPlaying) return;
            this.broadcastLocalState();
        }, 40);

        // Optional PHP HTTP relay (only on PHP servers, skipped on static *.workers.dev)
        if (!this._httpUnsupported) {
            this.startHttpFallback();
        }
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
            name: this.game.riderName || 'Süvari',
            gender: this.game.riderGender || 'male',
            colors: {
                type: this.game.dragonColors.type,
                ultimate: this.game.ultimate.active,
                elapsed: this.game.ultimate.elapsed,
                scale: this.game.dragonColors.scale,
                wing: this.game.dragonColors.wing,
                eye: this.game.dragonColors.eye,
                armor: this.game.riderColors.armor,
                cape: this.game.riderColors.cape,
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
            score: this.game.score || 0,
        };
    }

    async httpTick() {
        if (this._httpBusy || this._httpUnsupported) return;
        if (!this.game || !this.game.isPlaying) return;
        const payload = this.buildHttpPayload();
        if (!payload) return;
        this._httpBusy = true;
        try {
            const ctrl = new AbortController();
            const to = setTimeout(() => {
                try {
                    ctrl.abort();
                } catch (e) {}
            }, 5000);
            const res = await fetch(this.httpUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
                signal: ctrl.signal,
                cache: 'no-store',
            });
            clearTimeout(to);
            const ctype = (res.headers.get('content-type') || '').toLowerCase();
            if (res.status === 404 || res.status === 405 || !ctype.includes('application/json')) {
                // Static edge deployment (e.g. Cloudflare Workers static assets) — stop PHP polling cleanly.
                this._httpUnsupported = true;
                if (this._httpTimer) clearInterval(this._httpTimer);
                return;
            }
            if (!res.ok) return;
            const json = await res.json();
            const peers = json && json.peers;
            if (!Array.isArray(peers)) return;
            const now = Date.now();
            for (const p of peers) {
                if (!p || p.id === this.localId) continue;
                if (typeof p.x !== 'number' || typeof p.y !== 'number' || typeof p.z !== 'number') continue;
                if (!isFinite(p.x) || !isFinite(p.y) || !isFinite(p.z)) continue;
                const existing = this.remotePlayers.get(p.id);
                if (existing && existing.lastRtc && now - existing.lastRtc < 3000) continue;
                this.handleIncomingPacket(
                    {
                        type: 'state',
                        senderId: p.id,
                        name: p.name,
                        gender: p.gender,
                        colors: p.colors,
                        x: p.x,
                        y: p.y,
                        z: p.z,
                        pitch: p.pitch || 0,
                        yaw: p.yaw || 0,
                        roll: p.roll || 0,
                        speed: p.speed || 50,
                        flapPhase: p.flapPhase || 0,
                        isBoosting: !!p.isBoosting,
                        isFiring: !!p.isFiring,
                        locomotionMode: p.locomotionMode || 'flying',
                        walkSpeed: p.walkSpeed || 0,
                        score: p.score || 0,
                    },
                    null,
                    true,
                );
            }
        } catch (e) {
            /* offline or static host */
        } finally {
            this._httpBusy = false;
        }
    }

    broadcastPacket(payload, allowRelay = true) {
        if (!payload) return;
        if (!payload.senderId) payload.senderId = this.localId;
        if (!payload._mid) {
            payload._mid = this.localId + '_' + (++this._msgSeq).toString(36);
            this.rememberMessage(payload);
        }
        if (allowRelay && payload._ttl == null) payload._ttl = 2;

        if (this.broadcastChannel) {
            try {
                this.broadcastChannel.postMessage(payload);
            } catch (e) {}
        }
        for (const conn of this.connections.values()) {
            if (conn && conn.open) {
                try {
                    conn.send(payload);
                } catch (e) {}
            }
        }
    }

    broadcastLocalState() {
        const dragon = this.game.dragon;
        if (!dragon) return;

        const payload = {
            type: 'state',
            senderId: this.localId,
            peerId: this.myPeerId || '',
            name: this.game.riderName || 'Süvari',
            gender: this.game.riderGender || 'male',
            colors: {
                type: this.game.dragonColors.type,
                ultimate: this.game.ultimate.active,
                elapsed: this.game.ultimate.elapsed,
                scale: this.game.dragonColors.scale,
                wing: this.game.dragonColors.wing,
                eye: this.game.dragonColors.eye,
                armor: this.game.riderColors.armor,
                cape: this.game.riderColors.cape,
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
            score: this.game.score || 0,
        };

        this.broadcastPacket(payload, true);
    }

    removeRemotePlayer(senderId) {
        this.lobbyPeers.delete(senderId);
        const remote = this.remotePlayers.get(senderId);
        if (!remote) return;
        if (this.game && this.game.scene) this.game.scene.remove(remote.dragon.group);
        Rig.dispose(remote.dragon.group);
        this.remotePlayers.delete(senderId);
        this.updateNetStatus();
    }

    handleIncomingPacket(data, fromConn, viaHttp) {
        if (!data || data.senderId === this.localId) return;

        if (data.peerId && typeof data.peerId === 'string' && data.peerId !== this.myPeerId) {
            this.connectToMeshPeer(data.peerId);
        }

        if (data.type === 'peer_list' && Array.isArray(data.peers)) {
            for (const pid of data.peers) {
                if (pid && pid !== this.myPeerId) this.connectToMeshPeer(pid);
            }
            return;
        }

        if (data.type === 'presence') {
            this.lobbyPeers.set(data.senderId, Date.now());
            this.updateNetStatus();
            return;
        }

        if (data.type === 'leave') {
            this.removeRemotePlayer(data.senderId);
            return;
        }

        // Record lobby presence even while local player is still on the start screen
        this.lobbyPeers.set(data.senderId, Date.now());
        this.updateNetStatus();
        if (!this.game.isPlaying) return;

        if (data.type === 'hello' || data.type === 'request_anchor') {
            if (this.game.isPlaying && this.game.dragon) {
                const p = this.game.dragon.group.position;
                this.broadcastPacket({
                    type: 'anchor_reply',
                    targetId: data.senderId,
                    x: p.x,
                    y: p.y,
                    z: p.z,
                    yaw: this.game.yaw,
                });
            }
            return;
        }

        if (data.type === 'anchor_reply' && data.targetId === this.localId) {
            this.spawnNearPosition(data.x, data.y, data.z, data.yaw);
            return;
        }

        if (data.type === 'shoot_fireball') {
            if (this.game && this.game.shootFireball) {
                const origin = new THREE.Vector3(data.origin[0], data.origin[1], data.origin[2]);
                const dir = new THREE.Vector3(data.dir[0], data.dir[1], data.dir[2]);
                this.game.shootFireball(
                    origin,
                    dir,
                    data.speed,
                    data.senderId,
                    data.shooterName,
                    data.color,
                    false,
                    data.breed ?? 0,
                    data.hand,
                    !!data.ulti,
                    data.shotId || '',
                );
                if (window.soundSystem) window.soundSystem.playFireballLaunch(data.breed ?? 0, !!data.ulti);
            }
            return;
        }

        if (data.type === 'hit_confirm' && data.targetId === this.localId) {
            if (this.markShotProcessed(data.shotId)) {
                // Deactivate matching in-flight bolt if still travelling locally so it cannot hit a second time
                if (data.shotId && this.game && this.game.fireballs) {
                    for (const fb of this.game.fireballs) {
                        if (fb.active && fb.shotId === data.shotId) {
                            fb.active = fb.group.visible = false;
                        }
                    }
                }
                this.game.takeDamage(25, data.attackerName, data.senderId);
            }
            return;
        }

        if (data.type === 'player_killed') {
            if (data.killerId === this.localId && this.game && this.game.isPlaying) {
                this.game.addScore(this.game.KILL_POINTS || 20, `${data.victimName || 'Rakip'} düşürüldü!`, 'kill');
            }
            return;
        }

        if (data.type === 'state') {
            if (!this.hasSpawnedNearOther && this.game.isPlaying && !data.isAI) {
                this.spawnNearPosition(data.x, data.y, data.z, data.yaw);
            }

            let remote = this.remotePlayers.get(data.senderId);
            if (!remote) {
                remote = this.createRemotePlayer(data.senderId, data.name, data.gender, data.colors);
                remote.dragon.group.position.set(data.x, data.y, data.z);
                this.remotePlayers.set(data.senderId, remote);
                this.game.showNotification(`${data.name} gökyüzüne katıldı!`, '#ffd700');
            }

            if (data.colors && remote.dragon && remote.rider) {
                remote.dragon.setCustomization({
                    type: data.colors.type,
                    scale: data.colors.scale,
                    wing: data.colors.wing,
                    eye: data.colors.eye,
                });
                remote.rider.setCustomization({
                    armorColor: data.colors.armor,
                    capeColor: data.colors.cape,
                });
            }

            const remaining = data.colors?.ultimate;
            if (Number.isFinite(remaining) && remaining > 0 && Number.isFinite(data.colors.elapsed)) {
                remote.effect ??= new AbilityEffect(remote.dragon.group);
                remote.remaining = Math.min(remaining, 8);
                remote.elapsed = data.colors.elapsed;
            } else if (remote.effect) remote.remaining = 0;

            remote.targetPos.set(data.x, data.y, data.z);
            remote.targetEuler.set(data.pitch, data.yaw, data.roll, 'YXZ');
            remote.targetQuat.setFromEuler(remote.targetEuler);
            remote.speed = data.speed;
            remote.flapPhase = data.flapPhase;
            remote.isBoosting = data.isBoosting;
            remote.isFiring = data.isFiring;
            remote.locomotionMode = data.locomotionMode || 'flying';
            remote.walkSpeed = data.walkSpeed || 0;
            remote.score = typeof data.score === 'number' ? data.score : remote.score || 0;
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

        const behindDist = 65 + Math.random() * 25;
        const sideJitter = (Math.random() - 0.5) * 30;
        const fwdX = -Math.sin(yaw);
        const fwdZ = -Math.cos(yaw);
        const spawnX = x - fwdX * behindDist - fwdZ * sideJitter;
        const spawnZ = z - fwdZ * behindDist + fwdX * sideJitter;

        let groundH = 0;
        try {
            groundH = this.game.terrain.getHeight(spawnX, spawnZ);
        } catch (e) {}
        const seaFloor = (this.game.terrain && this.game.terrain.seaLevel) || 0;
        const floorY = Math.max(groundH, seaFloor);
        const spawnY = Math.max(y + 4 + Math.random() * 8, floorY + 35);

        this.game.dragon.group.position.set(spawnX, spawnY, spawnZ);
        if (this.game._prevDragonPos) this.game._prevDragonPos.set(spawnX, spawnY, spawnZ);
        this.game.yaw = yaw;
        this.game.pitch = 0;
        this.game.roll = 0;
        this.game.targetPitch = 0;
        this.game.targetRoll = 0;
        if (this.game.locomotionMode === 'ground') {
            this.game.locomotionMode = 'flying';
            this.game.speed = Math.max(this.game.speed, this.game.cruiseSpeed || 58);
            this.game.verticalSpeed = 0;
            this.game.walkSpeed = 0;
        }
        this.game.showNotification('Çevrimiçi süvari birliğine katıldın!', '#10b981');
    }

    createRemotePlayer(id, name, gender, colors = null, isAI = false) {
        const dragon = new Dragon(colors?.type);
        if (this.game) dragon.terrain = this.game.terrain;
        const rider = new Rider({ name: name, gender: gender });

        if (colors) {
            dragon.setCustomization({
                scale: colors.scale,
                wing: colors.wing,
                eye: colors.eye,
            });
            rider.setCustomization({
                armorColor: colors.armor,
                capeColor: colors.cape,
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
            lastSeen: Date.now(),
        };
    }

    update(delta) {
        const now = Date.now();
        const playerList = [];

        for (const [id, remote] of this.remotePlayers.entries()) {
            if (!remote.isAI && now - remote.lastSeen > 12000) {
                this.removeRemotePlayer(id);
                continue;
            }

            remote.dragon.group.position.lerp(remote.targetPos, Math.min(1, delta * 8.5));
            remote.dragon.group.quaternion.slerp(remote.targetQuat, Math.min(1, delta * 7.5));

            if (remote.effect) {
                remote.remaining = Math.max(0, remote.remaining - delta);
                remote.elapsed += delta;
                remote.effect.show(remote.dragon.breed.id, remote.elapsed, remote.remaining);
            }
            const speedRatio = (remote.speed - 25) / 100;
            _MP_EULER.setFromQuaternion(remote.dragon.group.quaternion, 'YXZ');
            const euler = _MP_EULER;
            if (Number.isFinite(remote.flapPhase)) remote.dragon.flapPhase = remote.flapPhase;
            remote.dragon.update(
                delta,
                speedRatio,
                remote.isBoosting,
                euler.z,
                euler.x,
                false,
                0,
                remote.locomotionMode || 'flying',
                remote.walkSpeed || 0,
                this.game ? this.game.terrain : null,
            );

            if (remote.locomotionMode === 'ground' && remote.prevLocomotionMode === 'flying') {
                if (this.game && this.game.createLandingDustShockwave) {
                    this.game.createLandingDustShockwave(remote.dragon.group.position, remote.speed);
                }
            }
            remote.prevLocomotionMode = remote.locomotionMode;

            const dist = this.game.dragon.group.position.distanceTo(remote.dragon.group.position);
            playerList.push({
                id: remote.id,
                name: remote.name,
                gender: remote.gender,
                isAI: remote.isAI,
                position: remote.dragon.group.position,
                score: remote.score || 0,
                dist: Math.round(dist),
            });
        }

        this.activePlayersList = playerList;
        this.updatePlayerListHUD(playerList);
        this.updateNetStatus();
    }

    updatePlayerListHUD(playerList) {
        const container = document.getElementById('riders-list');
        if (!container) return;

        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const meScore = this.game ? this.game.score || 0 : 0;
        const meName = this.game ? this.game.riderName || 'Süvari' : 'Süvari';
        const sig = meName + '|' + meScore + '|' + playerList.map((p) => p.id + ':' + (p.score || 0)).join(',');
        if (sig === this._ridersSig && now - (this._ridersTs || 0) < 500) return;
        this._ridersSig = sig;
        this._ridersTs = now;

        const esc = (s) => String(s == null ? '' : s).replace(/[<>&"]/g, '');
        const me = this.game
            ? {
                  name: (this.game.riderName || 'Süvari') + ' (Sen)',
                  gender: this.game.riderGender,
                  score: this.game.score || 0,
                  dist: 0,
                  self: true,
              }
            : null;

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
            container.innerHTML =
                html + '<div class="rider-item-empty">Başka süvari bekleniyor — aynı adrese girenler havuza düşer!</div>';
            return;
        }

        const sorted = [...playerList].sort((a, b) => (b.score || 0) - (a.score || 0));
        sorted.forEach((p) => {
            const aiBadge = p.isAI ? '<span class="ai-badge">Yoldaş</span>' : '';
            html += `
                <div class="rider-item">
                    <div class="rider-info"><strong>${esc(p.name)}</strong> ${aiBadge}<span class="rider-score">${Number(p.score) || 0}</span></div>
                    <div class="rider-dist">${p.dist} m</div>
                </div>
            `;
        });
        container.innerHTML = html;
    }
}

window.MultiplayerManager = MultiplayerManager;
