/**
 * main.js - 3D Studio Customizer, Flight Engine, Horizontal Compass Bar & Unified Realm
 */

// Kare-başı tahsisleri önlemek için paylaşılan geçici vektörler (jank/GC dostu)
const _CAM_FWD = (typeof THREE !== 'undefined') ? new THREE.Vector3() : null;
const _CAM_OFF = (typeof THREE !== 'undefined') ? new THREE.Vector3() : null;
const _CAM_BACK = (typeof THREE !== 'undefined') ? new THREE.Vector3() : null;
const _CAM_UP = (typeof THREE !== 'undefined') ? new THREE.Vector3() : null;
const _CAM_TARGET = (typeof THREE !== 'undefined') ? new THREE.Vector3() : null;
const _CAM_LOOK = (typeof THREE !== 'undefined') ? new THREE.Vector3() : null;
const _MISC_V = (typeof THREE !== 'undefined') ? new THREE.Vector3() : null;
const _MISC_V2 = (typeof THREE !== 'undefined') ? new THREE.Vector3() : null;

class Game {
    constructor() {
        this.container = document.getElementById('game-container');
        this.clock = new THREE.Clock();

        // Game State
        this.isPlaying = false;
        this.isMenuStudio = true;
        this.isPaused = false;
        this.distance = 0;
        this.stamina = 100;
        this.maxStamina = 100;

        // Health & Combat (PvP)
        this.health = 100;
        this.maxHealth = 100;
        this.isKnockedDown = false;
        this.shootCooldown = 0;

        // Character & Dragon Customization (kayıtlı profil varsa ondan)
        this.riderName = "Ejderha Süvarisi";
        this.riderGender = "male";

        this.dragonColors = {
            scale: 0x991b1b, // Crimson Flame
            wing: 0x5f1212,  // Dark Crimson
            eye: 0xff6600    // Fiery Orange
        };

        this.riderColors = {
            armor: 0x27272a, // Dark steel
            cape: 0xb91c1c   // Deep crimson
        };

        // Skor (halka +5, ağaç +3, kill +20 — puanlar sunucuda sabit, data/scores.jsonl)
        this.score = 0;
        this.RING_POINTS = 5;
        this.TREE_POINTS = 3;
        this.KILL_POINTS = 20;
        this.SCORE_API = 'api/scores.php';
        this._nameConfirmed = false;

        this.dragonColors.type=0;
        this.hasProfile = this.loadProfile(); // localStorage: isim + cinsiyet + renkler

        // Menu Studio 3D Orbiting State
        this.menuYaw = -.084;
        this.previewZoom = 1;
        this.route = new FlightRoute();
        const spin = document.getElementById('spin');
        spin.onclick = () => {
            this.autoRotate = !this.autoRotate;
            spin.setAttribute('aria-pressed', String(this.autoRotate));
        };
        document.getElementById('near').onclick = () => this.previewZoom = Math.max(0.55, this.previewZoom - 0.15);
        document.getElementById('far').onclick = () => this.previewZoom = Math.min(1.6, this.previewZoom + 0.15);
        this.menuPitch = .101;
        this.isDraggingMenu = false;
        this.lastPointer = { x: 0, y: 0 };

        // Flight Physics Parameters
        this.speed = 52.0;
        this.minSpeed = 25.0;
        this.cruiseSpeed = 58.0;
        this.maxSpeed = 140.0;
        this.pitch = 0;
        this.roll = 0;
        this.yaw = 0;
        this.targetPitch = 0;
        this.targetRoll = 0;

        // Dynamic Gliding & Flapping Natural Cycle ("1 ila 3 saniye arasında yavaşlama, kanat çırparak hızlanma")
        this.glideCycleState = 'gliding'; // 'gliding' or 'flapping'
        this.glideTimer = 0;
        this.glideDuration = 1.0 + Math.random() * 2.0; // Random 1 to 3 seconds
        this.flapTimer = 0;
        this.flapDuration = 1.8; // Duration of smooth flapping
        this.glideSpeedTarget = 30.0; // Slow speed reached at end of glide

        // Locomotion State Machine ("Yere inebilme, yürüme, zıplama, uçma")
        this.locomotionMode = 'flying'; // 'flying' or 'ground'
        this.walkSpeed = 0;
        this.verticalSpeed = 0;

        // Inputs
        this.keys = {};
        this.isFiring = false;
        this.isBoosting = false;
        this.mouseBoost = false;
        this.mouseFlight = false;
        this.mousePos = { x: 0, y: 0 };

        this.windCanvas=document.createElement('canvas');
        this.windCanvas.id='wind';
        document.body.append(this.windCanvas);
        this.windCanvas.width=1000;this.windCanvas.height=600;
        this.wind=this.windCanvas.getContext('2d');
        this.initThree();
        this.initLights();
        this.initEntities();
        this.weather=new Weather(this);
        this.ultimate=new Ultimate(this);
        this.initCombatAndParticles();
        this.initLandingDust();
        this.prewarmShaders();
        this.initControls();
        this.initTouchControls();
        this.initMenuStudioControls();
        this.setupCustomizationUI();

        // Initialize Multiplayer Unified Realm Engine
        this.multiplayer = new MultiplayerManager(this);

        // Compass Canvas
        this.compassCanvas = document.getElementById('compass-canvas');
        if (this.compassCanvas) {
            this.compassCtx = this.compassCanvas.getContext('2d');
        }

        // Dynamic 3D Head-Aligned Crosshair
        this.crosshairEl = document.getElementById('flight-crosshair');
        this.crosshairScreenPos = { x: window.innerWidth * 0.5, y: window.innerHeight * 0.5 };

        // Procedural Biome Discovery State
        this.currentBiomeId = null;

        window.addEventListener('resize', () => this.onWindowResize());
    }

    initThree() {
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0xeaa274);
        this.scene.fog = new THREE.FogExp2(0xeaa274, 0.00030);

        this.camera = new THREE.PerspectiveCamera(
            60,
            window.innerWidth / window.innerHeight,
            0.5,
            6500
        );

        this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        // Dinamik çözünürlük: zayıf GPU'da kare hızı düşerse otomatik kısılır
        this.basePixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
        this.adaptiveRatio = this.basePixelRatio;
        this.renderer.setPixelRatio(this.adaptiveRatio);
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.1;

        this.container.appendChild(this.renderer.domElement);
    }

    initLights() {
        this.hemi = new THREE.HemisphereLight(0xffefd9, 0x92899e, 1);
        this.sunLight = new THREE.DirectionalLight(0xffeed5, 2);
        this.sunLight.castShadow = true;
        this.sunLight.shadow.mapSize.set(2048, 2048);
        Object.assign(this.sunLight.shadow.camera, {
            left: -210,
            right: 210,
            top: 210,
            bottom: -210,
            near: 10,
            far: 1500,
        });
        this.sunLight.shadow.camera.updateProjectionMatrix();
        this.sunLight.shadow.bias = -0.00035;
        this.sunLight.shadow.normalBias = 0.042;
        this.studioLight = new THREE.PointLight(0xffedda, 1.6, 32);
        this.scene.add(this.hemi, this.sunLight, this.sunLight.target, this.studioLight);
    }

    initEntities() {
        this.terrain = new TerrainManager(this.scene);

        // Dragon Model
        this.dragon = new Dragon(this.dragonColors.type);
        this.dragon.terrain = this.terrain;

        // The launch ledge overlooks the inlet.
        const peak = this.terrain.getLaunchPoint();
        const startGround = this.terrain.getHeight(peak.x, peak.z);

        this.locomotionMode = 'ground';
        this.dragon.group.position.set(peak.x, startGround + 2.1, peak.z);
        this._prevDragonPos = this.dragon.group.position.clone();
        this.yaw = 0; // Facing towards the sweeping open valleys and ocean
        this.scene.add(this.dragon.group);

        // Mount rider
        this.rider = new Rider({ name: this.riderName, gender: this.riderGender });
        this.dragon.setRider(this.rider);

        // Apply initial colors
        this.applyCustomization();

        this.terrain.warmup(peak.x, peak.z);
        this.terrain.rings.forEach(r=>r.mesh.visible=false);

        this.cameraTarget = new THREE.Vector3(peak.x, startGround + 3, peak.z);
        this.camOffset = new THREE.Vector3(0, 5.2, 16.5);
    }

    applyCustomization() {
        if (this.dragon) {
            this.dragon.setCustomization(this.dragonColors);
            const b=this.dragon.breed;
            this.maxSpeed=b.topSpeed;
            this.cruiseSpeed=b.topSpeed*.415;
            this.agility=b.agility;
            this.clearance=2.1*b.size;
            if(this.isMenuStudio) this.dragon.group.position.y=this.terrain.getHeight(0,0)+this.clearance;
        }
        if (this.rider) {
            this.rider.setCustomization({
                gender: this.riderGender,
                armorColor: this.riderColors.armor,
                capeColor: this.riderColors.cape,
                name: this.riderName
            });
        }
        this.saveProfile();
    }

    // ================= PROFİL KALICILIĞI (isim + ejderha) =================
    loadProfile() {
        let p = null;
        try { p = JSON.parse(localStorage.getItem('gamsiz_profile') || 'null'); } catch (e) { p = null; }
        if (!p) return false;
        if (typeof p.name === 'string' && p.name.trim()) {
            this.riderName = p.name.trim().substring(0, 16);
            this._nameConfirmed = true;
        }
        if (p.gender === 'male' || p.gender === 'female') this.riderGender = p.gender;
        const num = (v, fallback) => (typeof v === 'number' && isFinite(v)) ? v : fallback;
        if (p.dragon) {
            if(Number.isInteger(p.dragon.type) && BREEDS[p.dragon.type]) this.dragonColors.type=p.dragon.type;
            this.dragonColors.scale = num(p.dragon.scale, this.dragonColors.scale);
            this.dragonColors.wing = num(p.dragon.wing, this.dragonColors.wing);
            this.dragonColors.eye = num(p.dragon.eye, this.dragonColors.eye);
        }
        if (p.rider) {
            this.riderColors.armor = num(p.rider.armor, this.riderColors.armor);
            this.riderColors.cape = num(p.rider.cape, this.riderColors.cape);
        }
        return true;
    }

    hasSavedName() {
        return this._nameConfirmed;
    }

    saveProfile() {
        try {
            let prev = null;
            try { prev = JSON.parse(localStorage.getItem('gamsiz_profile') || 'null'); } catch (e) { prev = null; }
            const data = {
                gender: this.riderGender,
                dragon: { ...this.dragonColors },
                rider: { ...this.riderColors }
            };
            // İsim sadece kullanıcı yazdıysa / başlattıysa kaydolur (varsayılan isim değil)
            if (this._nameConfirmed) {
                data.name = this.riderName;
            } else if (prev && typeof prev.name === 'string' && prev.name.trim()) {
                data.name = prev.name;
            }
            localStorage.setItem('gamsiz_profile', JSON.stringify(data));
        } catch (e) { /* depolama doluysa sessiz geç */ }
    }

    // ================= SKOR + LİDERLİK TABLOSU =================
    addScore(points, label, event) {
        if (!this.isPlaying) return;
        this.score = Math.max(0, this.score + points);
        const el = document.getElementById('score-val');
        if (el) el.textContent = this.score;
        this.showNotification(`+${points} · ${label}`, '#ffd700');
        this.updateBoardLive();
        // Sunucudaki data/scores.jsonl dosyasına ANLIK yaz (her olayda bir satır)
        if (event) this.reportScore(event);
    }

    reportScore(event) {
        if (this._scoresUnsupported) return;
        if (/\.(workers\.dev|pages\.dev|github\.io|netlify\.app|vercel\.app)$/i.test(location.hostname || '')) {
            this._scoresUnsupported = true;
            return;
        }
        try {
            fetch(this.SCORE_API, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    event: event,
                    name: this.riderName,
                    pid: (this.multiplayer && this.multiplayer.localId) ? this.multiplayer.localId : ''
                }),
                cache: 'no-store',
                keepalive: true
            }).then(r => {
                const ct = (r.headers.get('content-type') || '').toLowerCase();
                if (r.status === 404 || r.status === 405 || !ct.includes('application/json')) {
                    this._scoresUnsupported = true;
                    return null;
                }
                return r.ok ? r.json() : null;
            }).then(j => {
                if (j && j.board) this.paintBoard(j.board);
            }).catch(() => {});
        } catch (e) {}
    }

    async fetchBoard() {
        if (this._scoresUnsupported) return null;
        if (/\.(workers\.dev|pages\.dev|github\.io|netlify\.app|vercel\.app)$/i.test(location.hostname || '')) {
            this._scoresUnsupported = true;
            return null;
        }
        try {
            const ctrl = new AbortController();
            const to = setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, 5000);
            const r = await fetch(this.SCORE_API, { cache: 'no-store', signal: ctrl.signal });
            clearTimeout(to);
            const ct = (r.headers.get('content-type') || '').toLowerCase();
            if (r.status === 404 || r.status === 405 || !ct.includes('application/json')) {
                this._scoresUnsupported = true;
                return null;
            }
            if (!r.ok) return null;
            const j = await r.json();
            return (j && Array.isArray(j.board)) ? j.board : null;
        } catch (e) { return null; }
    }

    loadBoard() {
        try {
            const b = JSON.parse(localStorage.getItem('gamsiz_board') || '[]');
            return Array.isArray(b) ? b.filter(e => e && typeof e.name === 'string') : [];
        } catch (e) { return []; }
    }

    updateBoardLive() {
        const board = this.loadBoard();
        const me = board.find(e => e.name === this.riderName);
        if (me) {
            if (this.score > (me.score || 0)) {
                me.score = this.score;
                me.date = new Date().toISOString().slice(0, 10);
            }
        } else {
            board.push({ name: this.riderName, score: this.score, date: new Date().toISOString().slice(0, 10) });
        }
        board.sort((a, b) => (b.score || 0) - (a.score || 0));
        try { localStorage.setItem('gamsiz_board', JSON.stringify(board.slice(0, 20))); } catch (e) {}
    }

    renderBoard() {
        // Önce yerel tabloyu çiz, sonra sunucu toplamlarını (data/scores.jsonl) çekip güncelle
        this.paintBoard(this.loadBoard().slice(0, 8));
        this.fetchBoard().then(b => { if (b) this.paintBoard(b); });
    }

    paintBoard(board) {
        const container = document.getElementById('leaderboard-list');
        if (!container) return;
        if (!board.length) {
            container.innerHTML = '<div class="rider-item-empty">Henüz puan yok — ilk uçuşunu yap!</div>';
            return;
        }

        container.innerHTML = board.map((e, i) => `
            <div class="lb-row${e.name === this.riderName ? ' me' : ''}">
                <span class="lb-rank">${i+1}.</span>
                <span class="lb-name">${String(e.name).replace(/[<>&"]/g, '')}</span>
                <span class="lb-score">${Number(e.score) || 0}</span>
            </div>
        `).join('');
    }

    initCombatAndParticles() {
        // Fireball pool (Ateş Topu mermileri & Işık/Hale Efektleri)
        this.maxFireballs = 35;
        this.fireballs = [];
        this.fireballCursor = 0;

        this.fireballGroup = new THREE.Group();
        this.scene.add(this.fireballGroup);

        this.nextHand=1;
        for(let i=0;i<this.maxFireballs;i++) this.fireballs.push(new Firebolt(this.fireballGroup));
        this.muzzle=new THREE.PointLight(0xff7733,0,23,2);
        this.scene.add(this.muzzle);
        this.litShots=[];

        // Dedicated Persistent Fireball Flight Lights Pool (Visible ALWAYS true to prevent GPU shader recompile stutter)
        this.maxFireballLights = 2;
        this.fireballLights = [];
        for (let l = 0; l < this.maxFireballLights; l++) {
            const fl = new THREE.PointLight(0xff6600, 0, 68, 2);
            fl.visible = true; // Permanently visible; only modulate intensity & position to avoid GLSL recompilations
            this.scene.add(fl);
            this.fireballLights.push(fl);
        }

        // Multipled & Enhanced Explosion and Trail Particles (Sparks, Embers, Smoke Clouds)
        this.maxParticles = 380;
        this.particles = [];
        this.particleCursor = 0;
        const pGeo = new THREE.DodecahedronGeometry(0.85, 1);
        const pMat = new THREE.MeshBasicMaterial({
            color: 0xff5500,
            transparent: true,
            opacity: 0.95,
            blending: THREE.AdditiveBlending
        });

        this.particleGroup = new THREE.Group();
        this.scene.add(this.particleGroup);

        for (let i = 0; i < this.maxParticles; i++) {
            const mesh = new THREE.Mesh(pGeo, pMat.clone());
            mesh.visible = false;
            this.particleGroup.add(mesh);
            this.particles.push({
                mesh: mesh,
                velocity: new THREE.Vector3(),
                rotSpeed: new THREE.Vector3(),
                life: 0,
                maxLife: 0.6,
                pType: 'spark',
                gravity: 12.0,
                initialScale: 1.0,
                targetScale: 0.2,
                initialOpacity: 0.95
            });
        }

        // Flying Wooden Splinters & Tree Shatter Debris Pool ("Ağaçları patlatabilme")
        this.maxWoodSplinters = 60;
        this.woodSplinters = [];
        this.splinterCursor = 0;
        this.splinterGroup = new THREE.Group();
        this.scene.add(this.splinterGroup);

        const splinterGeo1 = new THREE.CylinderGeometry(0.40, 0.65, 3.5, 5);
        const splinterGeo2 = new THREE.BoxGeometry(0.70, 2.6, 0.60);
        const splinterMat = new THREE.MeshStandardMaterial({
            color: 0x3d2314, // Dark charred timber
            roughness: 0.88,
            flatShading: true
        });

        for (let s = 0; s < this.maxWoodSplinters; s++) {
            const geo = (s % 2 === 0) ? splinterGeo1 : splinterGeo2;
            const mesh = new THREE.Mesh(geo, splinterMat.clone());
            mesh.visible = false;
            this.splinterGroup.add(mesh);
            this.woodSplinters.push({
                mesh: mesh,
                velocity: new THREE.Vector3(),
                rotSpeed: new THREE.Vector3(),
                active: false,
                life: 0,
                maxLife: 1.8
            });
        }

        // Fiery Explosion Shockwaves (Genişleyen Alev Şok Dalgaları)
        this.maxFireShockwaves = 8;
        this.fireShockwaves = [];
        this.shockwaveCursor = 0;
        this.fireShockwaveGroup = new THREE.Group();
        this.scene.add(this.fireShockwaveGroup);

        const swGeo = new THREE.RingGeometry(1.0, 2.8, 36);
        swGeo.rotateX(-Math.PI / 2);

        for (let w = 0; w < this.maxFireShockwaves; w++) {
            const swMat = new THREE.MeshBasicMaterial({
                color: 0xff5500,
                transparent: true,
                opacity: 0.95,
                blending: THREE.AdditiveBlending,
                side: THREE.DoubleSide,
                depthWrite: false
            });
            const mesh = new THREE.Mesh(swGeo, swMat);
            mesh.visible = false;
            this.fireShockwaveGroup.add(mesh);
            this.fireShockwaves.push({
                mesh: mesh,
                active: false,
                life: 0,
                maxLife: 0.45,
                currentRadius: 1.5,
                maxRadius: 24.0
            });
        }

        // Explosion Dynamic Flash Lights Pool (Visible ALWAYS true to prevent GPU shader recompile stutter)
        this.maxExplosionLights = 2;
        this.explosionLights = [];
        for (let l = 0; l < this.maxExplosionLights; l++) {
            const light = new THREE.PointLight(0xff5500, 0, 95);
            light.visible = true; // Permanently visible; only modulate intensity & position
            light.decayTimer = 0;
            this.scene.add(light);
            this.explosionLights.push(light);
        }

        // Smoldering Crater Vents list ("Yerleri aşındırsın & tütsün")
        this.smolderingCraters = [];

        // Camera Screen Shake
        this.screenShakeIntensity = 0;
    }

    // Zero-overhead Circular Pool Allocators (O(1) allocation without linear search)
    // Havuz boş/geçersizse null döner; imleç her çağrıda sterilize edilir.
    _sanitizeCursor(name, len) {
        const c = this[name];
        if (typeof len !== 'number' || len <= 0) return -1;
        if (typeof c !== 'number' || !(c >= 0) || c >= len) {
            this[name] = 0;
            return 0;
        }
        return c;
    }

    getFreeFireball() {
        if (this._sanitizeCursor('fireballCursor', this.maxFireballs) < 0 || !this.fireballs.length) return null;
        for (let i = 0; i < this.maxFireballs; i++) {
            const fb = this.fireballs[this.fireballCursor];
            this.fireballCursor = (this.fireballCursor + 1) % this.maxFireballs;
            if (fb && !fb.active) return fb;
        }
        const fb = this.fireballs[this.fireballCursor];
        this.fireballCursor = (this.fireballCursor + 1) % this.maxFireballs;
        return fb;
    }

    getFreeParticle() {
        if (this._sanitizeCursor('particleCursor', this.maxParticles) < 0 || !this.particles.length) return null;
        for (let i = 0; i < this.maxParticles; i++) {
            const p = this.particles[this.particleCursor];
            this.particleCursor = (this.particleCursor + 1) % this.maxParticles;
            if (p && !p.mesh.visible) return p;
        }
        const p = this.particles[this.particleCursor];
        this.particleCursor = (this.particleCursor + 1) % this.maxParticles;
        return p;
    }

    getFreeSplinter() {
        if (this._sanitizeCursor('splinterCursor', this.maxWoodSplinters) < 0 || !this.woodSplinters.length) return null;
        for (let i = 0; i < this.maxWoodSplinters; i++) {
            const sp = this.woodSplinters[this.splinterCursor];
            this.splinterCursor = (this.splinterCursor + 1) % this.maxWoodSplinters;
            if (sp && !sp.active) return sp;
        }
        const sp = this.woodSplinters[this.splinterCursor];
        this.splinterCursor = (this.splinterCursor + 1) % this.maxWoodSplinters;
        return sp;
    }

    getFreeFireShockwave() {
        if (this._sanitizeCursor('shockwaveCursor', this.maxFireShockwaves) < 0 || !this.fireShockwaves.length) return null;
        for (let i = 0; i < this.maxFireShockwaves; i++) {
            const sw = this.fireShockwaves[this.shockwaveCursor];
            this.shockwaveCursor = (this.shockwaveCursor + 1) % this.maxFireShockwaves;
            if (sw && !sw.active) return sw;
        }
        const sw = this.fireShockwaves[this.shockwaveCursor];
        this.shockwaveCursor = (this.shockwaveCursor + 1) % this.maxFireShockwaves;
        return sw;
    }

    getFreeDustParticle() {
        if (this._sanitizeCursor('dustCursor', this.maxDustParticles) < 0 || !this.dustParticles.length) return null;
        for (let i = 0; i < this.maxDustParticles; i++) {
            const dp = this.dustParticles[this.dustCursor];
            this.dustCursor = (this.dustCursor + 1) % this.maxDustParticles;
            if (dp && !dp.mesh.visible) return dp;
        }
        const dp = this.dustParticles[this.dustCursor];
        this.dustCursor = (this.dustCursor + 1) % this.maxDustParticles;
        return dp || null;
    }

    prewarmShaders() {
        // Temporarily activate one instance of each pooled mesh so Three.js compiles all GLSL shaders
        const restoreList = [];
        const testMeshes = [
            this.fireballs[0] ? this.fireballs[0].group : null,
            this.particles[0] ? this.particles[0].mesh : null,
            this.woodSplinters[0] ? this.woodSplinters[0].mesh : null,
            this.fireShockwaves[0] ? this.fireShockwaves[0].mesh : null,
            this.dustParticles[0] ? this.dustParticles[0].mesh : null,
            this.shockwaveRings[0] ? this.shockwaveRings[0].mesh : null
        ];

        for (const m of testMeshes) {
            if (m && !m.visible) {
                m.visible = true;
                restoreList.push(m);
            }
        }

        if (this.renderer && this.renderer.compile) {
            this.renderer.compile(this.scene, this.camera);
        }

        for (const m of restoreList) {
            m.visible = false;
        }
    }

    triggerScreenShake(intensity) {
        this.screenShakeIntensity = Math.min(3.5, this.screenShakeIntensity + intensity);
    }

    shootFireball(origin, direction, dragonSpeed, shooterId, shooterName, colorHex, broadcast = true, type = this.dragon.breed.id, hand = 0, ulti = false, shotId = '') {
        const fb = this.getFreeFireball();
        if (!fb || !Number.isFinite(dragonSpeed) || !Number.isFinite(direction.lengthSq()) || direction.lengthSq() < 0.01) return;
        if (!Number.isInteger(type) || !BREEDS[type]) type = 0;
        if (ulti) hand = 0;
        else if (hand !== 1 && hand !== -1) hand = this.nextHand *= -1;
        const col = BREEDS[type].flame;
        const sid =
            shotId ||
            shooterId + '_s' + (++this._shotSeq || (this._shotSeq = 1)).toString(36) + Math.random().toString(36).slice(2, 5);
        fb.shotId = sid;
        fb.launch(origin, direction, dragonSpeed, shooterId, shooterName, col, hand, type, ulti, sid);
        if (shooterId === this.multiplayer.localId && origin.distanceToSquared(this.dragon.group.position) < 625) {
            this.muzzle.color.setHex(col);
            this.muzzle.intensity = ulti ? 6.5 : 5;
        }

        if (broadcast && this.multiplayer) {
            this.multiplayer.broadcastPacket({
                type: 'shoot_fireball',
                senderId: shooterId,
                shooterName: shooterName,
                shotId: sid,
                origin: [origin.x, origin.y, origin.z],
                dir: [direction.x, direction.y, direction.z],
                speed: dragonSpeed,
                breed: type,
                hand,
                ulti: !!ulti,
                color: col
            });
        }
    }

    explodeFireball(pos, colorHex, hitType = 'ground', breedType = 0) {
        const col = colorHex || 0xff5500;

        // 1. Play Explosion Sound (zero latency pre-baked buffer + breed elemental tint)
        if (window.soundSystem) {
            if (hitType === 'tree' && window.soundSystem.playTreeExplosion) {
                window.soundSystem.playTreeExplosion(breedType);
            } else {
                window.soundSystem.playFireballExplosion(breedType);
            }
        }

        // 2. Dynamic Explosion Flash Light (permanent visible light, modulate intensity only - 0% shader recompile)
        const exLight = this.explosionLights.find(l => l.intensity <= 0.05) || this.explosionLights[0];
        if (exLight) {
            exLight.position.copy(pos);
            exLight.color.setHex(col);
            exLight.intensity = (hitType === 'tree') ? 8.5 : 6.8;
            exLight.decayTimer = 0.38;
        }

        // 3. Fiery Expanding Shockwave Ring
        const sw = this.getFreeFireShockwave();
        if (sw) {
            sw.active = true;
            sw.mesh.position.copy(pos);
            sw.mesh.position.y += 0.25;
            sw.mesh.visible = true;
            sw.life = 0;
            sw.maxLife = (hitType === 'tree') ? 0.52 : 0.42;
            sw.currentRadius = 1.8;
            sw.maxRadius = (hitType === 'tree') ? 28.0 : 22.0;
            sw.mesh.material.color.setHex(col);
            sw.mesh.material.opacity = 0.95;
            sw.mesh.scale.set(sw.currentRadius, sw.currentRadius, sw.currentRadius);
        }

        // 4. Fiery High-Speed Sparks & Glowing Embers (35 to 50 particles - O(1) cursor allocation)
        const sparkCount = (hitType === 'tree') ? 48 : 36;
        for (let i = 0; i < sparkCount; i++) {
            const p = this.getFreeParticle();
            if (!p) break;

            p.mesh.position.copy(pos);
            p.mesh.visible = true;
            p.life = 0;
            p.maxLife = 0.42 + Math.random() * 0.45;
            p.pType = (Math.random() < 0.30) ? 'ember' : 'spark';
            p.gravity = (p.pType === 'ember') ? 22.0 : 12.0;

            const theta = Math.random() * Math.PI * 2;
            const phi = Math.acos(Math.random() * 2 - 1);
            const speed = 32 + Math.random() * 68;

            p.velocity.set(
                Math.sin(phi) * Math.cos(theta) * speed,
                Math.abs(Math.sin(phi) * Math.sin(theta)) * speed + (hitType === 'ground' ? 14 : 0),
                Math.cos(phi) * speed
            );

            p.rotSpeed.set(
                (Math.random() - 0.5) * 14,
                (Math.random() - 0.5) * 14,
                (Math.random() - 0.5) * 14
            );

            const rCol = (Math.random() < 0.35) ? 0xfffae0 : (Math.random() < 0.65 ? col : 0xff2200);
            p.mesh.material.color.setHex(rCol);
            p.initialOpacity = 0.95;
            p.initialScale = 0.8 + Math.random() * 0.9;
            p.targetScale = 0.15;
            p.mesh.scale.setScalar(p.initialScale);
            p.mesh.material.opacity = p.initialOpacity;
        }

        // 5. Billowing Dark Smoke Clouds (15 to 22 clouds - O(1) cursor allocation)
        const smokeCount = (hitType === 'tree') ? 22 : 15;
        for (let i = 0; i < smokeCount; i++) {
            const p = this.getFreeParticle();
            if (!p) break;

            const offsetAngle = Math.random() * Math.PI * 2;
            const offsetDist = Math.random() * 4.0;
            p.mesh.position.set(
                pos.x + Math.cos(offsetAngle) * offsetDist,
                pos.y + Math.random() * 2.0,
                pos.z + Math.sin(offsetAngle) * offsetDist
            );
            p.mesh.visible = true;
            p.life = 0;
            p.maxLife = 0.85 + Math.random() * 0.65;
            p.pType = 'smoke';
            p.gravity = -4.5; // Smoke drifts upwards!

            p.velocity.set(
                (Math.random() - 0.5) * 12,
                8.0 + Math.random() * 16.0,
                (Math.random() - 0.5) * 12
            );

            p.rotSpeed.set(
                (Math.random() - 0.5) * 2.5,
                (Math.random() - 0.5) * 2.5,
                (Math.random() - 0.5) * 2.5
            );

            const smokeTone = 0x221a16 + Math.floor(Math.random() * 3) * 0x111111;
            p.mesh.material.color.setHex(smokeTone);
            p.initialOpacity = 0.70;
            p.initialScale = 1.4 + Math.random() * 1.2;
            p.targetScale = 6.5 + Math.random() * 4.5;
            p.mesh.scale.setScalar(p.initialScale);
            p.mesh.material.opacity = p.initialOpacity;
        }

        // 6. Camera Screen Shake Proximity Check
        if (this.camera) {
            const camDist = this.camera.position.distanceTo(pos);
            if (camDist < 160) {
                const shakeFactor = (160 - camDist) / 160;
                const shakeAmount = shakeFactor * ((hitType === 'tree') ? 2.4 : 1.8);
                this.triggerScreenShake(shakeAmount);
            }
        }
    }

    spawnTreeExplosionSplinters(pos, treeHeight, colorHex) {
        // Flying burning timber logs & splinters (O(1) circular allocator)
        const count = 30;
        for (let i = 0; i < count; i++) {
            const sp = this.getFreeSplinter();
            if (!sp) break;

            const heightOffset = Math.random() * (treeHeight * 0.65);
            sp.mesh.position.set(
                pos.x + (Math.random() - 0.5) * 6,
                pos.y + heightOffset,
                pos.z + (Math.random() - 0.5) * 6
            );
            sp.mesh.visible = true;
            sp.active = true;
            sp.life = 0;
            sp.maxLife = 1.4 + Math.random() * 0.8;

            const angle = Math.random() * Math.PI * 2;
            const speed = 25 + Math.random() * 55;
            sp.velocity.set(
                Math.cos(angle) * speed,
                15 + Math.random() * 35,
                Math.sin(angle) * speed
            );
            sp.rotSpeed.set(
                (Math.random() - 0.5) * 16,
                (Math.random() - 0.5) * 16,
                (Math.random() - 0.5) * 16
            );
            const scale = 0.8 + Math.random() * 1.2;
            sp.mesh.scale.set(scale, scale, scale);
        }
    }

    // ================= DYNAMIC CIRCULAR LANDING DUST & SHOCKWAVE =================
    initLandingDust() {
        this.maxDustParticles = 75;
        this.dustParticles = [];
        this.dustCursor = 0;
        this.dustGroup = new THREE.Group();
        this.scene.add(this.dustGroup);

        const dustPalette = [0xd6c49e, 0xc8b288, 0xdfcfb0, 0xbfa77f, 0xe2d5bd];
        const dustGeo = new THREE.DodecahedronGeometry(0.85, 1);

        for (let i = 0; i < this.maxDustParticles; i++) {
            const mat = new THREE.MeshBasicMaterial({
                color: dustPalette[i % dustPalette.length],
                transparent: true,
                opacity: 0.7,
                depthWrite: false
            });
            const mesh = new THREE.Mesh(dustGeo, mat);
            mesh.visible = false;
            this.dustGroup.add(mesh);

            this.dustParticles.push({
                mesh: mesh,
                velocity: new THREE.Vector3(),
                rotSpeed: new THREE.Vector3(),
                life: 0,
                maxLife: 1.0,
                initialScale: 1.0,
                targetScale: 3.5,
                initialOpacity: 0.7
            });
        }

        // Circular Expanding Shockwave Rings (Dairesel Şok Dalgası Halkaları)
        this.shockwaveRings = [];
        this.shockwaveGroup = new THREE.Group();
        this.scene.add(this.shockwaveGroup);

        const ringGeo = new THREE.RingGeometry(0.85, 1.45, 48);
        ringGeo.rotateX(-Math.PI / 2);

        for (let r = 0; r < 4; r++) {
            const ringMat = new THREE.MeshBasicMaterial({
                color: 0xdfcca4,
                transparent: true,
                opacity: 0.8,
                side: THREE.DoubleSide,
                depthWrite: false
            });
            const ringMesh = new THREE.Mesh(ringGeo, ringMat);
            ringMesh.visible = false;
            this.shockwaveGroup.add(ringMesh);

            this.shockwaveRings.push({
                mesh: ringMesh,
                active: false,
                life: 0,
                maxLife: 0.85,
                currentRadius: 1.0,
                maxRadius: 28.0,
                baseOpacity: 0.8
            });
        }
    }

    createLandingDustShockwave(centerPos, impactSpeed = 40) {
        // Normalize speed intensity: 30 km/s is a light touch, 150+ km/s is a supersonic meteor slam!
        const intensity = Math.min(2.8, Math.max(0.65, (impactSpeed || 45) / 45.0));

        // 1. Play Landing Impact Sound
        if (window.soundSystem) {
            if (window.soundSystem.playLandingImpact) {
                window.soundSystem.playLandingImpact(intensity);
            } else {
                window.soundSystem.playImpact();
            }
        }

        // 2. Spawn Concentric Ground Shockwave Rings (Dairesel Şok Dalgası)
        const ringCount = intensity > 1.15 ? 2 : 1;
        for (let rc = 0; rc < ringCount; rc++) {
            const ring = this.shockwaveRings.find(r => !r.active);
            if (ring) {
                ring.active = true;
                ring.mesh.visible = true;
                ring.life = -rc * 0.08; // slight offset for secondary shock wave
                ring.maxLife = 0.65 + intensity * 0.25;
                ring.currentRadius = 1.8;
                ring.maxRadius = 16.0 + intensity * 16.0; // Expands up to 45m for heavy landings
                ring.baseOpacity = Math.min(0.85, 0.45 + intensity * 0.25);
                ring.mesh.position.set(centerPos.x, centerPos.y + 0.12 + rc * 0.04, centerPos.z);
                ring.mesh.scale.set(1, 1, 1);
                ring.mesh.material.opacity = ring.baseOpacity;
            }
        }

        // 3. Spawn 360-degree Radial Dust Puffs (Dairesel Dağılan Toz Bulutu - O(1) cursor allocation)
        const puffCount = Math.min(this.maxDustParticles, Math.round(28 + intensity * 15));
        const baseRadialSpeed = 16.0 * intensity;

        for (let i = 0; i < puffCount; i++) {
            const p = this.getFreeDustParticle();
            if (!p) break;

            const angle = (i / puffCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
            const distFromCenter = 1.6 + Math.random() * 2.2;
            const px = centerPos.x + Math.cos(angle) * distFromCenter;
            const pz = centerPos.z + Math.sin(angle) * distFromCenter;
            const py = centerPos.y + 0.2 + Math.random() * 0.45;

            p.mesh.position.set(px, py, pz);
            p.mesh.visible = true;
            p.life = 0;
            p.maxLife = 0.75 + Math.random() * 0.55 + intensity * 0.25; // lasts 0.8 - 1.5s

            // Outward radial velocity with upward billow
            const radSpeed = baseRadialSpeed * (0.8 + Math.random() * 0.55);
            const upSpeed = 2.0 + Math.random() * (3.0 + intensity * 2.0);
            p.velocity.set(
                Math.cos(angle) * radSpeed,
                upSpeed,
                Math.sin(angle) * radSpeed
            );

            // Random 3D tumble
            p.rotSpeed.set(
                (Math.random() - 0.5) * 4,
                (Math.random() - 0.5) * 4,
                (Math.random() - 0.5) * 4
            );

            p.initialScale = 0.9 + Math.random() * 0.6;
            p.targetScale = (2.8 + Math.random() * 2.5) * (0.8 + intensity * 0.45);
            p.initialOpacity = Math.min(0.85, 0.5 + intensity * 0.2);

            p.mesh.scale.setScalar(p.initialScale);
            p.mesh.material.opacity = p.initialOpacity;
        }

        // Camera subtle impact jolt on hard landings
        if (intensity > 1.25 && this.camera) {
            const shake = Math.min(0.65, (intensity - 1.0) * 0.35);
            this.camera.position.y -= shake;
        }
    }

    emitFootstepDust(dragonPos, walkSpeed) {
        const p = this.getFreeDustParticle();
        if (!p) return;

        const side = Math.random() < 0.5 ? -1.3 : 1.3;
        const groundY = this.terrain.getHeight(dragonPos.x, dragonPos.z);
        p.mesh.position.set(
            dragonPos.x + (Math.random() - 0.5) * 1.5 + side,
            groundY + 0.25,
            dragonPos.z + (Math.random() - 0.5) * 1.5 + 1.2
        );
        p.mesh.visible = true;
        p.life = 0;
        p.maxLife = 0.55 + Math.random() * 0.25;
        p.velocity.set(
            (Math.random() - 0.5) * 3.5,
            1.2 + Math.random() * 1.8,
            (Math.random() - 0.5) * 3.5
        );
        p.initialScale = 0.55;
        p.targetScale = 1.8 + Math.random() * 0.8;
        p.initialOpacity = 0.45;
        p.mesh.scale.setScalar(p.initialScale);
        p.mesh.material.opacity = p.initialOpacity;
    }

    emitWingDownwashDust(groundPos, proximity) {
        const p = this.getFreeDustParticle();
        if (!p) return;

        const angle = Math.random() * Math.PI * 2;
        const dist = 2.0 + Math.random() * 5.0;
        p.mesh.position.set(
            groundPos.x + Math.cos(angle) * dist,
            groundPos.y + 0.2,
            groundPos.z + Math.sin(angle) * dist
        );
        p.mesh.visible = true;
        p.life = 0;
        p.maxLife = 0.50 + Math.random() * 0.35;
        p.velocity.set(
            Math.cos(angle) * (2.8 + proximity * 3.5),
            0.4 + Math.random() * 1.2,
            Math.sin(angle) * (2.8 + proximity * 3.5)
        );
        p.initialScale = 0.45;
        p.targetScale = 2.0 + proximity * 1.6;
        p.initialOpacity = 0.32 * Math.min(1.0, proximity * 1.2);
        p.mesh.scale.setScalar(p.initialScale);
        p.mesh.material.opacity = p.initialOpacity;
    }

    updateLandingDust(delta) {
        // 1. Update Expanding Ground Shockwave Rings
        for (let r = 0; r < this.shockwaveRings.length; r++) {
            const ring = this.shockwaveRings[r];
            if (!ring.active) continue;

            ring.life += delta;
            if (ring.life < 0) continue;

            if (ring.life >= ring.maxLife) {
                ring.active = false;
                ring.mesh.visible = false;
                continue;
            }

            const prog = ring.life / ring.maxLife;
            // Ease-out cubic expansion
            const easeOut = 1 - Math.pow(1 - prog, 3);
            const rad = THREE.MathUtils.lerp(ring.currentRadius, ring.maxRadius, easeOut);
            ring.mesh.scale.set(rad, rad, rad);

            // Smooth fade out
            ring.mesh.material.opacity = ring.baseOpacity * Math.pow(1 - prog, 1.5);
        }

        // 2. Update Radial Dust Particles
        for (let i = 0; i < this.dustParticles.length; i++) {
            const p = this.dustParticles[i];
            if (!p.mesh.visible) continue;

            p.life += delta;
            if (p.life >= p.maxLife) {
                p.mesh.visible = false;
                continue;
            }

            const prog = p.life / p.maxLife;

            // Move with air resistance
            p.mesh.position.addScaledVector(p.velocity, delta);
            p.velocity.x *= 0.94;
            p.velocity.z *= 0.94;
            if (p.velocity.y > 0) {
                p.velocity.y -= delta * 3.5;
            } else {
                p.velocity.y -= delta * 0.8;
            }

            // Tumble rotation
            p.mesh.rotation.x += p.rotSpeed.x * delta;
            p.mesh.rotation.y += p.rotSpeed.y * delta;
            p.mesh.rotation.z += p.rotSpeed.z * delta;

            // Billowing expansion
            const currentScale = THREE.MathUtils.lerp(p.initialScale, p.targetScale, Math.sqrt(prog));
            p.mesh.scale.setScalar(currentScale);

            // Soft fade out
            const fade = Math.pow(1 - prog, 1.8);
            p.mesh.material.opacity = p.initialOpacity * fade;
        }
    }

    takeDamage(damage, attackerName, attackerId) {
        if (this.isKnockedDown || this.ultimate.running(1)) return;

        this.health = Math.max(0, this.health - damage);
        if (this.dragon) this.dragon.flashHit();
        if (window.soundSystem) window.soundSystem.playImpact();

        // Flash screen red vignette
        const flash = document.getElementById('damage-flash');
        if (flash) {
            flash.classList.add('hit');
            setTimeout(() => flash.classList.remove('hit'), 200);
        }

        this.showNotification(`${attackerName || 'Bir süvari'} seni vurdu! (-${damage} Can)`, "#ef4444");

        // Knockdown recovery if health drops to 0
        if (this.health <= 0) {
            this.isKnockedDown = true;
            this.showNotification("Düşürüldün! 3 saniye içinde toparlanıyorsun...", "#ef4444");
            // Öldürenin skoruna +20 yazılsın diye katile bildir
            if (attackerId && this.multiplayer) {
                this.multiplayer.broadcastPacket({
                    type: 'player_killed',
                    killerId: attackerId,
                    killerName: attackerName || 'Bir süvari',
                    victimId: this.multiplayer.localId,
                    victimName: this.riderName
                });
            }
            setTimeout(() => {
                this.health = this.maxHealth;
                this.isKnockedDown = false;
                this.showNotification("Toparlandın! Tekrar savaşa hazırsın!", "#10b981");
            }, 3000);
        }
    }

    checkProjectile(fb) {
        const pos=fb.group.position;
        // A. Tree Collision Detection & Demolition ("Ateş topları ağaçları patlatabilsin")
        const hitTree = this.terrain ? this.terrain.checkTreeHit(pos, 3.8) : null;
        if (hitTree) {
            this.explodeFireball(pos, fb.color, 'tree', fb.type);
            this.terrain.destroyTree(hitTree, pos, fb.color);
            this.spawnTreeExplosionSplinters(hitTree.position, hitTree.userData.height, fb.color);
            if(fb.shooterId===this.multiplayer.localId) this.addScore(this.TREE_POINTS, 'Ağaç vuruldu', 'tree');
            fb.active = false;
            fb.group.visible = false;
            return;
        }

        // B. Terrain & Ocean Collision ("Yerleri aşındırsın")
        const groundY = this.terrain.getHeight(pos.x, pos.z);
        const effectiveFloor = Math.max(this.terrain.seaLevel, groundY);
        if (pos.y <= effectiveFloor + 1.4) {
            const isWater = (groundY < this.terrain.seaLevel - 0.4);
            this.explodeFireball(pos, fb.color, isWater ? 'water' : 'ground', fb.type);

            if (!isWater) {
                // Dynamic crater erosion and vertex scorching!
                this.terrain.applyCrater(pos.x, groundY, pos.z, 13.5, 4.2);

                // Add smoldering crater smoke vent
                this.smolderingCraters.push({
                    x: pos.x,
                    y: groundY,
                    z: pos.z,
                    timer: 0,
                    interval: 0.12,
                    life: 0,
                    maxLife: 6.5
                });
                if (this.smolderingCraters.length > 18) this.smolderingCraters.shift();
            }

            fb.active = false;
            fb.group.visible = false;
            return;
        }

        // C. Ring Collision (squared distance)
        let hitRing = false;
        for (let r = 0; r < this.terrain.rings.length; r++) {
            const ring = this.terrain.rings[r];
            if (!ring.collected && ring.crystal && pos.distanceToSquared(ring.mesh.position) < 196) {
                if(fb.shooterId===this.multiplayer.localId) this.collectRing(ring, true);
                this.explodeFireball(pos, fb.color, 'air', fb.type);
                fb.active = false;
                fb.group.visible = false;
                hitRing = true;
                break;
            }
        }
        if (hitRing) return;

        // D. Dragon PvP Collision (squared distance + deduplicated cross-latency hit_confirm)
        if (fb.shooterId === this.multiplayer.localId) {
            let hitDragon = false;
            for (const remote of this.multiplayer.remotePlayers.values()) {
                if (pos.distanceToSquared(remote.dragon.group.position) < remote.dragon.hitRadiusSq) {
                    this.explodeFireball(pos, fb.color, 'dragon', fb.type);
                    fb.active = false;
                    fb.group.visible = false;
                    remote.dragon.flashHit();

                    if (remote.isAI) {
                        remote.health = Math.max(0, (remote.health || 100) - 25);
                        if (remote.health <= 0) {
                            this.showNotification(`${remote.name} düşürüldü!`, "#10b981");
                            this.addScore(this.KILL_POINTS, `${remote.name} düşürüldü!`, 'kill');
                            remote.health = 100;
                        }
                    } else if (this.multiplayer) {
                        this.multiplayer.broadcastPacket({
                            type: 'hit_confirm',
                            targetId: remote.id,
                            shotId: fb.shotId || '',
                            attackerName: this.riderName
                        });
                    }
                    hitDragon = true;
                    break;
                }
            }
            if (hitDragon) return;
        } else {
            if (pos.distanceToSquared(this.dragon.group.position) < this.dragon.hitRadiusSq) {
                this.explodeFireball(pos, fb.color, 'dragon', fb.type);
                fb.active = false;
                fb.group.visible = false;
                if (!this.multiplayer || this.multiplayer.markShotProcessed(fb.shotId)) {
                    this.takeDamage(25, fb.shooterName, fb.shooterId);
                }
                return;
            }
        }
    }

    updateFireballsAndCombat(delta) {
        this.litShots.length=0;
        for(const fb of this.fireballs) {
            if(!fb.active) continue;
            // Bound the distance between collision checks even on a 100 ms frame.
            const start=fb.life, end=Math.min(fb.maxLife,start+delta);
            const steps=Math.max(1,Math.ceil((end-start)*fb.speed/2.5));
            for(let n=1;n<=steps && fb.active;n++){
                fb.life=start+(end-start)*n/steps;
                fb.at(fb.life*fb.speed,fb.group.position);
                this.checkProjectile(fb);
            }
            if(!fb.active || end>=fb.maxLife) {
                fb.active=fb.group.visible=false;
                continue;
            }
            fb.draw();
            fb.rangeSq=fb.group.position.distanceToSquared(this.camera.position);
            this.litShots.push(fb);
        }
        this.litShots.sort((a,b)=>a.rangeSq-b.rangeSq);
        this.fireballLights.forEach((lamp, i) => {
            const shot = this.litShots[i];
            if (!shot) { lamp.intensity = 0; return; }
            lamp.position.copy(shot.group.position);
            lamp.color.setHex(shot.color);
            lamp.intensity = (shot.ulti ? 6.2 : 5.0) + 0.5 * Math.sin(shot.life * 49);
        });
        this.muzzle.intensity*=Math.exp(-delta*14);
        if(this.muzzle.intensity>.02) this.dragon.getMouthWorldPosition(this.muzzle.position);
        else this.muzzle.intensity=0;

        // 2. Update Explosion Flash Lights
        for (let l = 0; l < this.explosionLights.length; l++) {
            const light = this.explosionLights[l];
            if (light.decayTimer > 0) {
                light.decayTimer -= delta;
                light.intensity = Math.max(0, light.intensity - delta * 22.0);
            } else {
                light.intensity = 0;
            }
        }

        // 3. Update Fiery Shockwaves
        for (let w = 0; w < this.fireShockwaves.length; w++) {
            const sw = this.fireShockwaves[w];
            if (!sw.active) continue;
            sw.life += delta;
            if (sw.life >= sw.maxLife) {
                sw.active = false;
                sw.mesh.visible = false;
                continue;
            }
            const p = sw.life / sw.maxLife;
            const ease = 1.0 - Math.pow(1.0 - p, 3);
            const rad = THREE.MathUtils.lerp(sw.currentRadius, sw.maxRadius, ease);
            sw.mesh.scale.set(rad, rad, rad);
            sw.mesh.material.opacity = 0.95 * Math.pow(1.0 - p, 1.5);
        }

        // 4. Update Flying Wood Splinters
        for (let s = 0; s < this.woodSplinters.length; s++) {
            const sp = this.woodSplinters[s];
            if (!sp.active) continue;
            sp.life += delta;
            if (sp.life >= sp.maxLife) {
                sp.active = false;
                sp.mesh.visible = false;
                continue;
            }
            sp.velocity.y -= 32.0 * delta; // Gravity on flying wood
            sp.velocity.x *= 0.97;
            sp.velocity.z *= 0.97;
            sp.mesh.position.addScaledVector(sp.velocity, delta);
            sp.mesh.rotation.x += sp.rotSpeed.x * delta;
            sp.mesh.rotation.y += sp.rotSpeed.y * delta;
            sp.mesh.rotation.z += sp.rotSpeed.z * delta;

            // Bounce on terrain
            const groundY = this.terrain.getHeight(sp.mesh.position.x, sp.mesh.position.z);
            if (sp.mesh.position.y <= groundY + 0.3) {
                sp.mesh.position.y = groundY + 0.3;
                sp.velocity.y = Math.abs(sp.velocity.y) * 0.32;
                sp.velocity.x *= 0.65;
                sp.velocity.z *= 0.65;
            }
        }

        // 5. Update Smoldering Craters (Rising smoke plumes from ground impact craters)
        for (let c = this.smolderingCraters.length - 1; c >= 0; c--) {
            const sc = this.smolderingCraters[c];
            sc.life += delta;
            sc.timer += delta;
            if (sc.life >= sc.maxLife) {
                this.smolderingCraters.splice(c, 1);
                continue;
            }
            if (sc.timer >= sc.interval) {
                sc.timer = 0;
                const p = this.particles.find(item => !item.mesh.visible);
                if (p) {
                    const offA = Math.random() * Math.PI * 2;
                    const offR = Math.random() * 4.0;
                    p.mesh.position.set(
                        sc.x + Math.cos(offA) * offR,
                        sc.y + 0.3,
                        sc.z + Math.sin(offA) * offR
                    );
                    p.mesh.visible = true;
                    p.life = 0;
                    p.maxLife = 1.1 + Math.random() * 0.7;
                    p.pType = 'smoke';
                    p.gravity = -3.2;
                    p.velocity.set(
                        (Math.random() - 0.5) * 3.5,
                        3.5 + Math.random() * 4.5,
                        (Math.random() - 0.5) * 3.5
                    );
                    p.rotSpeed.set(
                        (Math.random() - 0.5) * 1.5,
                        (Math.random() - 0.5) * 1.5,
                        (Math.random() - 0.5) * 1.5
                    );
                    p.mesh.material.color.setHex(0x241d1a);
                    p.initialOpacity = 0.50 * (1.0 - sc.life / sc.maxLife);
                    p.initialScale = 1.2;
                    p.targetScale = 4.8;
                    p.mesh.scale.setScalar(p.initialScale);
                    p.mesh.material.opacity = p.initialOpacity;
                }
            }
        }

        // 6. Update Explosion & Spark Particles
        for (let i = 0; i < this.particles.length; i++) {
            const p = this.particles[i];
            if (!p.mesh.visible) continue;

            p.life += delta;
            if (p.life >= p.maxLife) {
                p.mesh.visible = false;
                continue;
            }

            const prog = p.life / p.maxLife;

            // Gravity & air drag
            p.velocity.y -= (p.gravity || 10.0) * delta;
            p.velocity.x *= 0.96;
            p.velocity.z *= 0.96;
            p.mesh.position.addScaledVector(p.velocity, delta);

            // Tumble rotation
            if (p.rotSpeed) {
                p.mesh.rotation.x += p.rotSpeed.x * delta;
                p.mesh.rotation.y += p.rotSpeed.y * delta;
                p.mesh.rotation.z += p.rotSpeed.z * delta;
            }

            // Billowing expansion & soft fade out
            const curScale = THREE.MathUtils.lerp(p.initialScale || 1.0, p.targetScale || 0.2, prog);
            p.mesh.scale.setScalar(curScale);
            p.mesh.material.opacity = (p.initialOpacity || 0.9) * (1.0 - prog);
        }
    }

    initControls() {
        window.addEventListener('keydown', e => {
            if (!this.isPlaying || e.repeat || e.target.closest('input, select, button')) return;
            if (e.code === 'Space' && !e.target.closest('input')) {
                e.preventDefault();
            }
            this.keys[e.code] = true;

            if (e.code === 'KeyQ') this.ultimate.cast();
            if (e.code === 'KeyP') {
                this.togglePause();
            }
            if (e.code === 'KeyM') {
                const muted = window.soundSystem.toggleMute();
                this.showNotification(muted ? "Ses Kapalı" : "Ses Açık");
            }
            if (e.code === 'KeyF') {
                this.toggleFullscreen();
            }
            if (e.code === 'KeyC') {
                this.mouseFlight = !this.mouseFlight;
                this.showNotification(this.mouseFlight ? "Fare Uçuş Modu: Açık" : "Fare Uçuş Modu: Kapalı");
            }
        });

        window.addEventListener('keyup', e => {
            if (e.code === 'Space' && !e.target.closest('input')) {
                e.preventDefault();
            }
            this.keys[e.code] = false;
        });

        window.addEventListener('mousedown', e => {
            if (!this.isPlaying || this.isPaused || e.target.closest('button')) return;
            if (e.button === 0) this.isFiring = true;
            if (e.button === 2) this.mouseBoost = true;
        });

        window.addEventListener('mouseup', e => {
            if (e.button === 0) this.isFiring = false;
            if (e.button === 2) this.mouseBoost = false;
        });

        // Reset inputs on window blur / tab switch so no keys get stuck
        window.addEventListener('blur', () => {
            this.keys = {};
            this.isFiring = false;
            this.mouseBoost = false;
            this.isBoosting = false;
            this.touchTurn = 0;
            this.touchPitch = 0;
        });

        window.addEventListener('contextmenu', e => e.preventDefault());

        window.addEventListener('mousemove', e => {
            this.mousePos.x = (e.clientX / window.innerWidth) * 2 - 1;
            this.mousePos.y = -(e.clientY / window.innerHeight) * 2 + 1;
        });
    }

    toggleFullscreen() {
        try {
            if (document.fullscreenElement) {
                document.exitFullscreen();
            } else if (document.documentElement.requestFullscreen) {
                document.documentElement.requestFullscreen().catch(() => {});
            }
        } catch (e) {}
    }

    initTouchControls() {
        const isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
        if (!isTouch) return;
        document.body.classList.add('is-touch');

        // Mobil ipucu metni
        const hints = document.getElementById('quick-hints');
        if (hints) hints.textContent = ' Sol çubuk: Yön / Tırman-Dal • GAZ: Hız-Turbo • ATEŞ: Ateş Topu';

        const zone = document.getElementById('touch-stick-zone');
        const base = document.getElementById('touch-stick-base');
        const knob = document.getElementById('touch-stick-knob');
        const fireBtn = document.getElementById('touch-fire');
        const boostBtn = document.getElementById('touch-boost');
        const pauseBtn = document.getElementById('touch-pause');
        if (!zone || !base || !knob) return;

        const RADIUS = 46;
        const DZ = 0.35; // geniş ölü bölge: hafif dokunuşlar yön vermez
        let stickTouchId = null;
        let centerX = 0, centerY = 0;
        this.touchTurn = 0;   // -1 (sol) .. +1 (sağ)
        this.touchPitch = 0;  // -1 (yukarı/tırman) .. +1 (aşağı/dalış)

        // Yumuşak eğri: merkez bölgesi hassas değil, tam yatışta tam güç
        const shape = (v) => {
            const a = Math.abs(v);
            if (a < DZ) return 0;
            const s = (a - DZ) / (1 - DZ);
            return Math.sign(v) * Math.pow(s, 1.4);
        };

        const setStick = (dx, dy) => {
            const len = Math.hypot(dx, dy);
            if (len > RADIUS) {
                dx = dx / len * RADIUS;
                dy = dy / len * RADIUS;
            }
            knob.style.transform = `translate(${dx}px, ${dy}px)`;
            // Hedef + yumuşatma: ani savrulmalar törpülenir
            const tT = shape(dx / RADIUS);
            const tP = shape(dy / RADIUS);
            this.touchTurn += (tT - this.touchTurn) * 0.35;
            this.touchPitch += (tP - this.touchPitch) * 0.35;
            if (Math.abs(this.touchTurn) < 0.02) this.touchTurn = 0;
            if (Math.abs(this.touchPitch) < 0.02) this.touchPitch = 0;
        };

        const resetStick = () => {
            stickTouchId = null;
            knob.style.transform = 'translate(0px, 0px)';
            this.touchTurn = 0;
            this.touchPitch = 0;
        };

        zone.addEventListener('touchstart', (e) => {
            e.preventDefault();
            if (stickTouchId !== null) return;
            const t = e.changedTouches[0];
            stickTouchId = t.identifier;
            const r = base.getBoundingClientRect();
            centerX = r.left + r.width / 2;
            centerY = r.top + r.height / 2;
            setStick(t.clientX - centerX, t.clientY - centerY);
        }, { passive: false });

        zone.addEventListener('touchmove', (e) => {
            e.preventDefault();
            for (const t of e.changedTouches) {
                if (t.identifier === stickTouchId) {
                    setStick(t.clientX - centerX, t.clientY - centerY);
                }
            }
        }, { passive: false });

        const stickEnd = (e) => {
            for (const t of e.changedTouches) {
                if (t.identifier === stickTouchId) resetStick();
            }
        };
        zone.addEventListener('touchend', stickEnd);
        zone.addEventListener('touchcancel', stickEnd);

        const bindHoldButton = (btn, on, off) => {
            if (!btn) return;
            btn.addEventListener('touchstart', (e) => {
                e.preventDefault();
                btn.classList.add('pressed');
                on();
            }, { passive: false });
            const end = (e) => {
                e.preventDefault();
                btn.classList.remove('pressed');
                off();
            };
            btn.addEventListener('touchend', end);
            btn.addEventListener('touchcancel', end);
        };

        // GAZ = Space (uçuşta turbo, yerde kalkış) • ATEŞ = ateş topu
        bindHoldButton(boostBtn, () => { this.keys['Space'] = true; }, () => { this.keys['Space'] = false; });
        bindHoldButton(fireBtn, () => { this.isFiring = true; }, () => { this.isFiring = false; });

        if (pauseBtn) {
            pauseBtn.addEventListener('touchstart', (e) => {
                e.preventDefault();
                this.togglePause();
            }, { passive: false });
        }

        // Tam ekran durumu takibi (mobil uyarı bandı için)
        document.addEventListener('fullscreenchange', () => {
            document.body.classList.toggle('is-fs', !!document.fullscreenElement);
        });
    }

    initMenuStudioControls() {
        const frameModel = () => {
            if (!this.isMenuStudio) return;
            const panel = document.querySelector('.customizer-sidebar').getBoundingClientRect();
            const w = innerWidth, h = innerHeight;
            const stacked = panel.width >= w - 1;
            const left = stacked ? 0 : panel.width;
            const bottom = stacked ? panel.height : 0;
            this.camera.setViewOffset(w, h, -left / 2 + (w-left)*(stacked ? 0 : 0.035), bottom / 2, w, h);
            this.previewDistance = Math.max(17, (stacked ? 21 : 18) * h / (w - left), 9 * h / (h - bottom));
        };
        this.previewDistance = 18;
        new ResizeObserver(frameModel).observe(document.querySelector('.customizer-sidebar'));
        window.addEventListener('resize', frameModel);
        // Drag to rotate dragon preview in menu
        window.addEventListener('pointerdown', (e) => {
            if (!this.isMenuStudio) return;
            // Ignore if clicking on UI panel
            if (!e.target.closest('#game-container')) return;
            this.isDraggingMenu = true;
            this.lastPointer = { x: e.clientX, y: e.clientY };
        });

        window.addEventListener('pointermove', (e) => {
            if (!this.isMenuStudio || !this.isDraggingMenu) return;
            const dx = e.clientX - this.lastPointer.x;
            const dy = e.clientY - this.lastPointer.y;
            this.menuYaw += dx * 0.008;
            this.menuPitch = Math.max(-0.06, Math.min(0.6, this.menuPitch + dy * 0.006));
            this.lastPointer = { x: e.clientX, y: e.clientY };
        });

        window.addEventListener('pointerup', () => {
            this.isDraggingMenu = false;
        });
    }

    setupCustomizationUI() {
        const hex6 = (n) => Number(n).toString(16).padStart(6, '0').toLowerCase();

        // Mark saved swatch as selected
        const markSwatch = (containerId, colorNum) => {
            const container = document.getElementById(containerId);
            if (!container) return;
            const target = hex6(colorNum);
            container.querySelectorAll('.color-swatch').forEach(s => {
                s.classList.toggle('selected', (s.dataset.color || '').toLowerCase() === target);
            });
        };

        // Name input (kayıtlı isimse otomatik doldur)
        const nameInput = document.getElementById('rider-name-input');
        if (nameInput) {
            if (this._nameConfirmed) nameInput.value = this.riderName;
            else { nameInput.value = ''; nameInput.placeholder = 'Adını yaz'; }
            nameInput.addEventListener('input', (e) => {
                nameInput.setCustomValidity('');
                const v = e.target.value.trim();
                if (v) {
                    this.riderName = v.substring(0, 16);
                    this._nameConfirmed = true;
                    if (this.rider) this.rider.setName(this.riderName, this.riderGender);
                    this.saveProfile();
                }
            });
        }

        // Gender buttons (kayıtlı cinsiyeti yansıt)
        const maleBtn = document.getElementById('gender-male-btn');
        const femaleBtn = document.getElementById('gender-female-btn');

        if (maleBtn && femaleBtn) {
            maleBtn.classList.toggle('active', this.riderGender !== 'female');
            femaleBtn.classList.toggle('active', this.riderGender === 'female');
            maleBtn.addEventListener('click', () => {
                this.riderGender = 'male';
                maleBtn.classList.add('active');
                femaleBtn.classList.remove('active');
                this.applyCustomization();
            });

            femaleBtn.addEventListener('click', () => {
                this.riderGender = 'female';
                femaleBtn.classList.add('active');
                maleBtn.classList.remove('active');
                this.applyCustomization();
            });
        }

        // Palette Swatches helper
        const setupSwatches = (containerId, onSelect) => {
            const container = document.getElementById(containerId);
            if (!container) return;
            const swatches = container.querySelectorAll('.color-swatch');
            swatches.forEach(swatch => {
                swatch.addEventListener('click', () => {
                    swatches.forEach(s => s.classList.remove('selected'));
                    swatch.classList.add('selected');
                    const colorHex = parseInt(swatch.dataset.color, 16);
                    onSelect(colorHex);
                    this.applyCustomization();
                });
            });
        };

        setupSwatches('dragon-scale-palette', (c) => this.dragonColors.scale = c);
        setupSwatches('dragon-wing-palette', (c) => this.dragonColors.wing = c);
        setupSwatches('dragon-eye-palette', (c) => this.dragonColors.eye = c);
        setupSwatches('rider-armor-palette', (c) => this.riderColors.armor = c);
        setupSwatches('rider-cape-palette', (c) => this.riderColors.cape = c);

        // Kayıtlı renkleri işaretle
        markSwatch('dragon-scale-palette', this.dragonColors.scale);
        markSwatch('dragon-wing-palette', this.dragonColors.wing);
        markSwatch('dragon-eye-palette', this.dragonColors.eye);
        markSwatch('rider-armor-palette', this.riderColors.armor);
        markSwatch('rider-cape-palette', this.riderColors.cape);

        const select=document.getElementById('breed');
        const describe=()=>{
            const b=BREEDS[Number(select.value)];
            document.getElementById('skill').textContent=b.ultimate;
            document.getElementById('effect').textContent=b.description;
            document.getElementById('breed-stats').textContent=b.frame+' · '+b.size.toFixed(2).replace('.',',')+'× · '+Math.round(b.topSpeed*3.6)+' km/sa';
            document.getElementById('shot').textContent=b.shot+' ('+b.motion+') · Çeviklik %'+Math.round(b.agility*100);
            this.ultimate.paint();
        };
        for(const b of BREEDS) select.add(new Option(b.name,String(b.id)));
        select.value=String(this.dragonColors.type);
        describe();
        select.onchange=()=>{
            const {id,scale,wing,eye}=BREEDS[Number(select.value)];
            this.dragonColors={type:id,scale,wing,eye};
            this.applyCustomization();
            for(const channel of ['scale','wing','eye']) markSwatch('dragon-'+channel+'-palette',this.dragonColors[channel]);
            describe();
        };
        const cycle=step=>{
            select.selectedIndex=(select.selectedIndex+step+BREEDS.length)%BREEDS.length;
            select.onchange();
        };
        document.getElementById('prev').onclick=()=>cycle(-1);
        document.getElementById('next').onclick=()=>cycle(1);

        // Liderlik tablosunu çiz (sunucu toplamlarıyla) + başlangıç ekranındayken 5sn'de tazele
        this.renderBoard();
        if (this._boardTimer) clearInterval(this._boardTimer);
        this._boardTimer = setInterval(() => {
            const ss = document.getElementById('start-screen');
            if (ss && !ss.classList.contains('hidden')) this.renderBoard();
        }, 5000);

        // Start Flight Button
        const startBtn = document.getElementById('start-btn');
        if (startBtn) {
            startBtn.addEventListener('click', () => {
                const typed = nameInput ? nameInput.value.trim() : '';
                if (typed) {
                    this.riderName = typed.substring(0, 16);
                    this._nameConfirmed = true;
                    if (this.rider) this.rider.setName(this.riderName, this.riderGender);
                }
                // Kayıtlı isim yoksa ve yazılmadıysa: isim iste, başlatma
                if (!typed) {
                    this.showNotification('Önce süvari ismini yazmalısın!', '#f87171');
                    nameInput.focus();
                    nameInput.setCustomValidity('Uçuş için bir ad yaz.');
                    nameInput.reportValidity();
                    return;
                }

                this.terrain.rings.forEach(r=>r.mesh.visible=!r.collected);
                this.dragon.group.rotation.y=this.yaw;
                this.camera.clearViewOffset();
                this.camera.aspect = innerWidth / innerHeight;
                this.camera.updateProjectionMatrix();
                this.applyCustomization();
                clearInterval(this._boardTimer);

                // Yeni uçuş: skoru sıfırla
                this.score = 0;
                const scoreEl = document.getElementById('score-val');
                if (scoreEl) scoreEl.textContent = '0';

                // Start Networking
                this.multiplayer.connectToGlobalRealm();
                this.multiplayer.startSync();

                // Sound
                window.soundSystem.init();

                // Transition from Studio to Flight
                this.isMenuStudio = false;
                document.getElementById('start-screen').classList.add('hidden');
                document.getElementById('hud').classList.remove('hidden');

                // Profile HUD
                document.getElementById('hud-rider-name').textContent = this.riderName;
                document.getElementById('hud-rider-gender').textContent = this.riderGender === 'female' ? 'Kadın Süvari' : 'Erkek Süvari';

                this.isPlaying = true;
                this._prevDragonPos.copy(this.dragon.group.position);
                this.camOffset.set(0, 5.2, Math.max(21, (this.dragon.breed.length + 9.5) * this.dragon.breed.size));
                this.updateCamera(1);
                this.rider.nameSprite.visible=false;
                document.body.classList.add('is-playing');
                if (this.crosshairEl) this.crosshairEl.classList.remove('hidden');
                this.showNotification("Havalanmak için boşluğa bas.", "#38bdf8");

                startBtn.blur();
                if (document.activeElement && document.activeElement.blur) {
                    document.activeElement.blur();
                }
                window.focus();
            });
        }

        const resumeBtn = document.getElementById('resume-btn');
        if (resumeBtn) {
            resumeBtn.addEventListener('click', () => {
                this.togglePause();
            });
        }
    }

    togglePause() {
        if (!this.isPlaying) return;
        this.isPaused = !this.isPaused;
        this._pauseRendered = false;
        if (!this.isPaused) this.clock.getDelta();
        this.keys = {};
        this.isFiring = this.mouseBoost = false;
        this.touchTurn = this.touchPitch = 0;
        document.activeElement?.blur();
        const pauseOverlay = document.getElementById('pause-screen');
        if (this.isPaused) {
            pauseOverlay.classList.remove('hidden');
        } else {
            pauseOverlay.classList.add('hidden');
        }
    }

    updateMenuStudio(delta) {
        // Kullanıcı sürüklemiyorsa ejderha yavaşça dönerek kendini göstersin
        if (this.autoRotate && !this.isDraggingMenu) {
            this.menuYaw += delta * 0.14;
        }
        const dragonPos = this.dragon.group.position;
        const size = this.dragon.breed.size;
        // Position camera orbiting around the dragon in studio
        const dist = this.previewDistance * this.previewZoom * Math.max(0.92, Math.pow(size, 0.74)) * (this.dragon.breed.length >= 12 ? 1.1 : 1);
        if (this.rider.nameSprite) this.rider.nameSprite.visible = false;
        const sunset = this.weather.mode.value === 'dusk' ? Math.PI : 0;
        const camX = dragonPos.x + Math.sin(this.menuYaw + sunset) * Math.cos(this.menuPitch) * dist;
        const camY = dragonPos.y + Math.sin(this.menuPitch) * dist + 1.25 + 1.25 * size;
        const camZ = dragonPos.z + Math.cos(this.menuYaw + sunset) * Math.cos(this.menuPitch) * dist;

        this.dragon.group.rotation.y = -2.32 + sunset;
        this.camera.position.set(camX, camY, camZ);
        this.camera.lookAt(dragonPos.x, dragonPos.y + 1.2 * size, dragonPos.z);

        const time = Date.now() * 0.002;
        this.dragon.update(delta * 0.85, 0.1, false, Math.sin(time) * 0.05, 0, false, 0, 'ground', 0, this.terrain);

    }

    updatePhysics(delta) {
        this._prevDragonPos.copy(this.dragon.group.position);
        // Fireball Shooting (Ateş Topu fırlatma - works both in flight and on ground)
        if (this.shootCooldown > 0) this.shootCooldown -= delta;

        const wantsToShoot = this.keys['KeyE'] || this.isFiring;
        if (wantsToShoot && this.shootCooldown <= 0 && this.stamina >= 10 && !this.isKnockedDown) {
            this.dragon.roar=1;
            this.shootCooldown = 0.27; // Cadence between fireballs
            this.stamina = Math.max(0, this.stamina - 12);

            const mouthPos = this.dragon.getMouthWorldPosition(_MISC_V);
            const fwd = this.dragon.getHeadForwardDirection(_MISC_V2);
            const projSpeed = (this.locomotionMode === 'ground') ? 95 : this.speed;
            this.shootFireball(mouthPos, fwd, projSpeed, this.multiplayer.localId, this.riderName, this.dragonColors.eye, true);

            if (window.soundSystem) window.soundSystem.playFireballLaunch(this.dragon.breed.id, false);
        }

        // ==========================================
        // 1. GROUND LOCOMOTION MODE (Yerde Yürüme, Koşma, Zıplama)
        // ==========================================
        if (this.locomotionMode === 'ground') {
            // Space to jump & takeoff into flight
            if (this.keys['Space']) {
                this.locomotionMode = 'flying';
                this.speed = 48.0;
                this.pitch = 0.32;
                this.targetPitch = 0.30;
                this.roll = 0;
                this.targetRoll = 0;
                this.verticalSpeed = 24.0; // Initial upward leap thrust
                this.dragon.group.position.y += 2.0;

                // Takeoff dust blast as wings push against the ground
                const groundH = this.terrain.getHeight(this.dragon.group.position.x, this.dragon.group.position.z);
                this.createLandingDustShockwave(_MISC_V.set(this.dragon.group.position.x, groundH, this.dragon.group.position.z), 38.0);

                if (window.soundSystem) window.soundSystem.playTakeoff();

                return;
            }

            // Ground walking inputs
            const moveFwd = this.keys['KeyW'] || this.keys['ArrowUp'];
            const moveBack = this.keys['KeyS'] || this.keys['ArrowDown'];
            const turnLeft = this.keys['KeyA'] || this.keys['ArrowLeft'];
            const turnRight = this.keys['KeyD'] || this.keys['ArrowRight'];
            const isSprint = (this.keys['ShiftLeft'] || this.keys['ShiftRight']) && this.stamina > 4;

            if (isSprint && (moveFwd || moveBack)) {
                this.stamina = Math.max(0, this.stamina - 15 * delta);
            } else {
                this.stamina = Math.min(this.maxStamina, this.stamina + 26 * delta);
            }

            // Target walking speed (m/s)
            let targetWalkSpeed = 0;
            if (moveFwd) {
                targetWalkSpeed = isSprint ? 30.0 : 16.0;
            } else if (moveBack) {
                targetWalkSpeed = -8.0;
            } else if (this.touchPitch) {
                // Dokunmatik: yukarı ileri, aşağı geri (analog)
                targetWalkSpeed = -this.touchPitch * (this.touchPitch < 0 ? 16.0 : 8.0);
            }

            this.walkSpeed = THREE.MathUtils.lerp(this.walkSpeed, targetWalkSpeed*Math.sqrt(this.agility), delta * 5.5*this.agility);
            this.speed = Math.abs(this.walkSpeed);

            // Ground steering (Yaw)
            const groundTurnRate = 2.2*this.agility;
            if (turnLeft) this.yaw += groundTurnRate * delta;
            else if (turnRight) this.yaw -= groundTurnRate * delta;
            else if (this.touchTurn) this.yaw -= this.touchTurn * groundTurnRate * delta;

            // Forward horizontal unit vector from yaw
            const fwdX = -Math.sin(this.yaw);
            const fwdZ = -Math.cos(this.yaw);

            this.dragon.group.position.x += fwdX * this.walkSpeed * delta;
            this.dragon.group.position.z += fwdZ * this.walkSpeed * delta;
            this.distance += (Math.abs(this.walkSpeed) * delta) / 1000;

            // Height and terrain clamping
            const posX = this.dragon.group.position.x;
            const posZ = this.dragon.group.position.z;
            const groundHeight = this.terrain.getHeight(posX, posZ);

            // If stepped into water / ocean, smoothly takeoff into flight!
            if (groundHeight < this.terrain.seaLevel - 0.5) {
                this.locomotionMode = 'flying';
                this.speed = Math.max(this.cruiseSpeed, 45.0);
                this.pitch = 0.20;
                this.targetPitch = 0.18;
                this.verticalSpeed = 12.0;
                this.dragon.group.position.y = this.terrain.seaLevel + 2.5;
                this.showNotification("Denize Ulaştınız! Dalgaların Üzerinde Havalandınız!", "#38bdf8");
                return;
            }

            const altitude = this.dragon.group.position.y - groundHeight;

            // If stepped off a high cliff, naturally transition to flight gliding!
            if (altitude > 5.5) {
                this.locomotionMode = 'flying';
                this.speed = Math.max(this.cruiseSpeed, Math.abs(this.walkSpeed) * 1.5);
                this.pitch = -0.10;
                this.targetPitch = -0.08;
                this.showNotification("Uçurumdan Süzülüşe Geçildi!", "#38bdf8");
            } else {
                // YUMUŞAK zemin takibi: 5 nokta ortalaması (sivri sırtlar törpülenir),
                // yavaş Y-kilit + yavaş eğim filtresi (kasılarak gitmeyi önler)
                const groundSmooth = Math.max(this.sampleSmoothGround(posX, posZ), groundHeight - 0.15);
                this.dragon.group.position.y = THREE.MathUtils.lerp(this.dragon.group.position.y, groundSmooth + this.clearance, delta * 7.0);

                // Terrain slope pitch alignment: uzun baz + açı kıstası + yavaş filtre
                const sampleDist = 6.0;
                const frontH = this.terrain.getHeight(posX + fwdX * sampleDist, posZ + fwdZ * sampleDist);
                const backH = this.terrain.getHeight(posX - fwdX * sampleDist, posZ - fwdZ * sampleDist);
                const rawSlope = Math.atan2(frontH - backH, sampleDist * 2.0);
                const slopePitch = THREE.MathUtils.clamp(rawSlope, -0.45, 0.45);

                this.pitch = THREE.MathUtils.lerp(this.pitch, slopePitch, delta * 3.5);
                this.roll = THREE.MathUtils.lerp(this.roll, 0, delta * 10.0);
            }

            const euler = new THREE.Euler(this.pitch, this.yaw, this.roll, 'YXZ');
            this.dragon.group.quaternion.setFromEuler(euler);

            // Emit dynamic dust puffs under dragon paws when walking/sprinting
            if (Math.abs(this.walkSpeed) > 7.0 && Math.random() < 0.45) {
                this.emitFootstepDust(this.dragon.group.position, this.walkSpeed);
            }

            this.checkRingCollection();
            if (window.soundSystem) window.soundSystem.updateWind(0.04);

            this.dragon.update(delta, Math.abs(this.walkSpeed) / 30.0, false, this.roll, this.pitch, false, 0, 'ground', this.walkSpeed, this.terrain);

            return;
        }

        // ==========================================
        // 2. FLIGHT LOCOMOTION MODE (Gökyüzü Uçuşu)
        // ==========================================
        const pitchUp = this.keys['KeyW'] || this.keys['ArrowUp'];
        const pitchDown = this.keys['KeyS'] || this.keys['ArrowDown'];
        const turnLeft = this.keys['KeyA'] || this.keys['ArrowLeft'];
        const turnRight = this.keys['KeyD'] || this.keys['ArrowRight'];
        // Dokunmatik çubuk analog değerleri (-1..1)
        const stickTurn = this.touchTurn || 0;
        const stickPitch = this.touchPitch || 0;
        const stickActive = (Math.abs(stickTurn) > 0.005 || Math.abs(stickPitch) > 0.005);

        // Turbo is active strictly while Space, Shift, or Right Mouse Button is held down:
        const wantsBoost = this.ultimate.running(4) || Boolean(this.keys['ShiftLeft'] || this.keys['ShiftRight'] || this.keys['Space'] || this.mouseBoost);

        if (wantsBoost && this.stamina > 4) {
            this.isBoosting = true;
            if(!this.ultimate.running(4)) this.stamina = Math.max(0, this.stamina - 20 * delta);
        } else {
            this.isBoosting = false;
            this.stamina = Math.min(this.maxStamina, this.stamina + 22 * delta);
        }

        const turnSpeed = 1.6*this.agility;
        if (this.mouseFlight) {
            this.targetRoll = -this.mousePos.x * 0.9;
            this.targetPitch = this.mousePos.y * 0.7;
        } else if (stickActive) {
            // Dokunmatik: analog + klavyeden biraz yumuşak tam yatış
            this.targetRoll = -stickTurn * 0.7;
            this.targetPitch = -stickPitch * 0.6;
        } else {
            if (turnLeft) this.targetRoll = 0.85;
            else if (turnRight) this.targetRoll = -0.85;
            else this.targetRoll = 0;

            if (pitchUp) this.targetPitch = 0.75;
            else if (pitchDown) this.targetPitch = -0.75;
            else this.targetPitch = 0;
        }

        this.roll = THREE.MathUtils.lerp(this.roll, this.targetRoll, delta * 4.5 * this.agility);
        this.pitch = THREE.MathUtils.lerp(this.pitch, this.targetPitch, delta * 3.8 * this.agility);

        const yawRate = this.roll * turnSpeed;
        this.yaw += yawRate * delta;

        // Dynamic Gliding & Flapping Aerodynamic Cycle ("Yere yakınsa kanat çırpması artsın")
        let isAutoFlapping = false;
        let autoFlapProgress = 0;

        // Current terrain height and altitude above ground / ocean for ground proximity flapping
        const rawGroundH = this.terrain.getHeight(this.dragon.group.position.x, this.dragon.group.position.z);
        const effectiveFloor = Math.max(this.terrain.seaLevel, rawGroundH);
        const altitude = Math.max(0, this.dragon.group.position.y - effectiveFloor);
        // "İrtifa 80'in altındaysa yere yakın varsayalım, kanat çırpmayı ona göre arttıralım"
        // groundProximity: 0 at altitude >= 80m, smoothly scales up to 1.0 as altitude reaches surface (<= 5m)
        const groundProximity = (altitude < 80.0) ? THREE.MathUtils.clamp((80.0 - altitude) / 75.0, 0, 1.0) : 0;

        if (this.isBoosting) {
            this.glideCycleState = 'gliding';
            this.glideTimer = 0;
            this.flapTimer = 0;
        } else {
            const isDiving = this.pitch < -0.18;
            const isClimbing = this.pitch > 0.20;

            if (this.glideCycleState === 'gliding') {
                // When altitude is below 80m, glide duration is cut short and timer advances much faster
                const glideTimerMultiplier = 1.0 + (isClimbing ? 0.7 : 0) + groundProximity * 4.2;
                this.glideTimer += delta * (isDiving ? Math.max(0.3, 1.0 - groundProximity) : glideTimerMultiplier);

                const currentGlideTargetDur = THREE.MathUtils.lerp(this.glideDuration, 0.30, groundProximity);

                if (this.glideTimer >= currentGlideTargetDur || this.speed <= this.glideSpeedTarget + 1.5 || (groundProximity > 0.60 && !isDiving)) {
                    if (!isDiving || groundProximity > 0.35) {
                        this.glideCycleState = 'flapping';
                        this.flapTimer = 0;
                        // Below 80m altitude, flapping lasts longer (more vigorous wing work to maintain lift)
                        this.flapDuration = THREE.MathUtils.lerp(1.6 + Math.random() * 0.6, 3.2, groundProximity);
                    } else {
                        this.glideTimer = 0;
                        this.glideDuration = THREE.MathUtils.lerp(1.0 + Math.random() * 2.0, 0.35, groundProximity);
                    }
                }
            } else if (this.glideCycleState === 'flapping') {
                // Below 80m altitude, flapping frequency and tempo are faster
                const flapSpeedRate = 1.0 + groundProximity * 0.65;
                this.flapTimer += delta * flapSpeedRate;
                autoFlapProgress = Math.min(1.0, this.flapTimer / this.flapDuration);
                isAutoFlapping = true;

                if (this.flapTimer >= this.flapDuration) {
                    this.glideCycleState = 'gliding';
                    this.glideTimer = 0;
                    // Low altitude (< 80m) glide duration is kept short (0.3s to 0.6s) so flapping resumes quickly
                    this.glideDuration = THREE.MathUtils.lerp(1.0 + Math.random() * 2.0, 0.30 + Math.random() * 0.30, groundProximity);
                }
            }
        }

        // Base speed computation from the cycle
        let baseSpeed = this.cruiseSpeed;
        if (this.isBoosting) {
            baseSpeed = this.maxSpeed;
        } else if (this.glideCycleState === 'gliding') {
            const p = Math.min(1.0, this.glideTimer / this.glideDuration);
            const decay = Math.sin(p * (Math.PI / 2));
            baseSpeed = THREE.MathUtils.lerp(this.cruiseSpeed, this.glideSpeedTarget, decay);
        } else if (this.glideCycleState === 'flapping') {
            const p = Math.min(1.0, this.flapTimer / this.flapDuration);
            const recovery = Math.sin(p * (Math.PI / 2));
            baseSpeed = THREE.MathUtils.lerp(this.glideSpeedTarget, this.cruiseSpeed, recovery);
        }

        // Gravity acceleration during dive
        const isDiving = this.pitch < -0.12;
        const diveIntensity = Math.max(0, -this.pitch);
        const diveAccel = diveIntensity * (this.isBoosting ? 82.0 : 48.0);
        const maxTerminalSpeed = this.maxSpeed + (this.isBoosting ? 75 : 30);
        const targetSpeed = Math.max(this.minSpeed, Math.min(baseSpeed + diveAccel, maxTerminalSpeed));

        let speedLerp = 1.2;
        if (this.isBoosting) {
            speedLerp = isDiving ? 3.0 : 2.4;
        } else if (this.glideCycleState === 'flapping') {
            speedLerp = 1.8;
        }
        // Integrate thrust around the middle of the same downstroke used by the wing rig.
        // Speed rises in steps on each downstroke and holds steady as the wings come back up.
        const phase = this.dragon.flapPhase + delta * 6.2 * Math.sqrt(this.agility);
        const push = Math.max(0, -Math.cos(phase)) ** 2;
        if (this.isBoosting && push > 0.6 && !this.downstroke) window.soundSystem?.playWingFlap(0.68);
        this.downstroke = this.isBoosting && push > 0.6;
        if (this.isBoosting) {
            const over = Math.max(0, this.speed - targetSpeed);
            const thrust = Math.max(0, targetSpeed - this.speed + 5);
            this.speed += thrust * (1 - Math.exp(-delta * push * 6.4 * this.agility));
            this.speed -= delta * (0.85 + over * 3.4);
        } else this.speed = THREE.MathUtils.damp(this.speed, targetSpeed, speedLerp * this.agility, delta);

        const skimClearance = 2.6 + 0.9 * this.dragon.breed.size;
        const isOverWaterPre = rawGroundH < (this.terrain.seaLevel - 0.5);
        // Smooth water-surface pitch cushion BEFORE computing quaternion & forward vector so pitch never bounces/oscillates!
        if (isOverWaterPre && altitude < skimClearance + 4.8 && this.pitch < 0.03) {
            const skimGuard = THREE.MathUtils.smoothstep(skimClearance + 4.8 - altitude, 0, 4.8);
            const minAllowedPitch = THREE.MathUtils.lerp(-0.75, 0.03, skimGuard * skimGuard);
            if (this.pitch < minAllowedPitch) {
                this.pitch = THREE.MathUtils.damp(this.pitch, minAllowedPitch, 14, delta);
            }
        }

        const euler = new THREE.Euler(this.pitch, this.yaw, this.roll, 'YXZ');
        this.dragon.group.quaternion.setFromEuler(euler);

        // Smooth continuous aerodynamic ground-effect cushion (no hard boolean step cliff at pitch = -0.12)
        const diveSuppress = THREE.MathUtils.smoothstep(this.pitch, -0.28, -0.04);
        if (altitude < 20.0 && diveSuppress > 0.001 && this.verticalSpeed <= 0) {
            const groundCushion = Math.max(0, (20.0 - altitude) / 20.0) * 3.8 * diveSuppress;
            this.dragon.group.position.y += groundCushion * delta;
        }

        // Jump vertical launch decay if active
        if (this.verticalSpeed > 0) {
            this.dragon.group.position.y += this.verticalSpeed * delta;
            this.verticalSpeed = Math.max(0, this.verticalSpeed - 32.0 * delta);
        }

        const forward = this.dragon.getForwardDirection(_MISC_V);
        this.dragon.group.position.addScaledVector(forward, this.speed * delta);

        this.distance += (this.speed * delta) / 1000;

        // Ground Landing / Ocean Skimming Detection (using updated position)
        const updatedGroundH = this.terrain.getHeight(this.dragon.group.position.x, this.dragon.group.position.z);
        const effectiveLandingFloor = Math.max(this.terrain.seaLevel, updatedGroundH);
        const updatedAltitude = this.dragon.group.position.y - effectiveLandingFloor;
        const isOverWater = updatedGroundH < (this.terrain.seaLevel - 0.5);

        // Aerodynamic downwash dust puffs when skimming low over solid ground (water uses real surface ripples in Weather)
        // (ölçekli: yere yakınlık arttıkça daha sık — ama kare başına en fazla 1)
        if (!isOverWater && updatedAltitude < 15.0 && (isAutoFlapping || groundProximity > 0.35)) {
            this._downwashAcc = (this._downwashAcc || 0) + delta * (0.25 + groundProximity * 0.75) * 20;
            if (this._downwashAcc >= 1) {
                this._downwashAcc = 0;
                this.emitWingDownwashDust(_MISC_V.set(this.dragon.group.position.x, effectiveLandingFloor, this.dragon.group.position.z), groundProximity);
            }
        } else {
            this._downwashAcc = 0;
        }

        // Ocean wave skimming vs solid terrain touchdown
        if (isOverWater) {
            // Soft spring floor over ocean surface so wings, altitude & camera never clip or hit a sharp 1-frame snap
            const minSeaY = this.terrain.seaLevel + skimClearance;
            if (this.dragon.group.position.y < minSeaY) {
                this.dragon.group.position.y = Math.max(
                    minSeaY - 0.25,
                    THREE.MathUtils.damp(this.dragon.group.position.y, minSeaY, 18, delta),
                );
            }
        } else if (updatedAltitude <= this.clearance+.25) {
            // Smoothly land on solid terrain!
            const impactSpeed = this.speed;
            this.locomotionMode = 'ground';
            this.dragon.group.position.y = updatedGroundH + this.clearance;
            this.walkSpeed = Math.min(20.0, this.speed * 0.35);
            this.speed = this.walkSpeed;
            this.pitch = 0;
            this.roll = 0;
            this.targetPitch = 0;
            this.targetRoll = 0;
            this.verticalSpeed = 0;

            // Generate circular landing dust shockwave & radial billow puffs!
            const landPos = _MISC_V.set(this.dragon.group.position.x, updatedGroundH, this.dragon.group.position.z);
            this.createLandingDustShockwave(landPos, impactSpeed);

            this.showNotification("Yere İndiniz! [W/S] ile Yürüyüş Başladı.", "#10b981");
        }

        this.checkRingCollection();

        const speedRatio = (this.speed - this.minSpeed) / (this.maxSpeed - this.minSpeed);
        window.soundSystem.updateWind(speedRatio);

        this.dragon.update(delta, speedRatio, this.isBoosting, this.roll, this.pitch, isAutoFlapping, autoFlapProgress, 'flying', 0, this.terrain);
    }

    // Yürüme için yumuşatılmış zemin yüksekliği (5 nokta ortalaması)
    sampleSmoothGround(x, z) {
        const r = 3.0;
        return (
            this.terrain.getHeight(x, z) * 2.0 +
            this.terrain.getHeight(x + r, z) +
            this.terrain.getHeight(x - r, z) +
            this.terrain.getHeight(x, z + r) +
            this.terrain.getHeight(x, z - r)
        ) / 6.0;
    }

    checkRingCollection() {
        const dragonPos = this.dragon.group.position;
        const prevPos = this._prevDragonPos || dragonPos;
        const segX = dragonPos.x - prevPos.x;
        const segY = dragonPos.y - prevPos.y;
        const segZ = dragonPos.z - prevPos.z;
        const segLenSq = segX * segX + segY * segY + segZ * segZ;
        const useSweep = segLenSq > 0.0001 && segLenSq < 3600;
        const reach = 1.8 + 1.8 * this.dragon.breed.size;
        for (let i = 0; i < this.terrain.rings.length; i++) {
            const r = this.terrain.rings[i];
            if (!r.collected) {
                const rp = r.mesh.position;
                let distSq;
                if (useSweep) {
                    const t = THREE.MathUtils.clamp(
                        ((rp.x - prevPos.x) * segX + (rp.y - prevPos.y) * segY + (rp.z - prevPos.z) * segZ) / segLenSq,
                        0,
                        1
                    );
                    const cx = prevPos.x + segX * t - rp.x;
                    const cy = prevPos.y + segY * t - rp.y;
                    const cz = prevPos.z + segZ * t - rp.z;
                    distSq = cx * cx + cy * cy + cz * cz;
                } else {
                    distSq = dragonPos.distanceToSquared(rp);
                }
                const hitR = (r.radius || 10.5) + reach;
                if (distSq < hitR * hitR) {
                    this.collectRing(r, false);
                }
            }
        }
    }

    collectRing(ring, byFire, magnet=false) {
        if (ring.collected) return;
        if (!byFire && this.locomotionMode === 'flying') this.route.rings++;
        ring.collected = true;
        this.scene.remove(ring.mesh);
        window.soundSystem.playRingCollect();

        this.stamina = Math.min(this.maxStamina, this.stamina + 45);
        this.speed = Math.min(this.speed + 35, 175);

        this.addScore(this.RING_POINTS, magnet ? 'Halka çekildi' : byFire ? 'Halka vuruldu' : 'Halka geçildi', 'ring');
    }

    showNotification(text, color = "#ffffff") {
        // Mobilde ekrana yazı çıkmaz (sade uçuş ekranı)
        if (document.body.classList.contains('is-touch')) return;
        const toast = document.getElementById('toast');
        if (!toast) return;
        toast.textContent = text;
        toast.style.color = color;
        toast.classList.remove('hidden', 'fade-out');
        clearTimeout(this.toastTimeout);
        this.toastTimeout = setTimeout(() => {
            toast.classList.add('fade-out');
            setTimeout(() => toast.classList.add('hidden'), 500);
        }, 1800);
    }

    drawWind(){
        const c=this.wind;
        const strength=THREE.MathUtils.smoothstep(this.speed/this.maxSpeed,.58,1.05);
        if(!strength&&!this.windVisible)return;
        c.clearRect(0,0,1000,600);
        this.windVisible=!!strength;
        if(!strength || this.locomotionMode!=='flying')return;
        c.strokeStyle='white';
        for (let i = 0; i < 38; i++) {
            const t = (this.weather.clock * 1.95 + i * 0.618) % 1;
            const a = i * 2.4, r = 0.68 + t * 0.54;
            const x = 540 * Math.cos(a), y = 330 * Math.sin(a);
            c.globalAlpha = 0.1 * strength * Math.sin(t * Math.PI);
            c.beginPath(); c.moveTo(500 + x * r, 300 + y * r);
            c.lineTo(500 + x * (r + 0.105), 300 + y * (r + 0.105)); c.stroke();
        }
    }

    updateCamera(delta) {
        this.drawWind();
        const dragonPos = this.dragon.group.position;
        const forward = this.dragon.getForwardDirection(_CAM_FWD);

        // Adjust camera offset smoothly between ground mode and flight mode
        _CAM_OFF.set(0, this.locomotionMode === 'ground' ? 5.6 : 6.5, this.locomotionMode === 'ground' ? 22.0 : 24.0);
        _CAM_OFF.multiplyScalar(Math.max(0.84, this.dragon.breed.size * 0.89));
        _CAM_OFF.z = Math.max(_CAM_OFF.z, (this.dragon.breed.length + 9.5) * this.dragon.breed.size);
        this.camOffset.lerp(_CAM_OFF, delta * 3.5);

        _CAM_BACK.copy(forward).multiplyScalar(-this.camOffset.z);
        _CAM_UP.set(0, this.camOffset.y, 0);
        _CAM_TARGET.copy(dragonPos).add(_CAM_BACK).add(_CAM_UP);

        const floor = Math.max(this.terrain.seaLevel, this.terrain.getHeight(_CAM_TARGET.x, _CAM_TARGET.z));
        // Smooth C1 soft-max clearance above water/ground so camera Y never hits a sharp kink
        const minCamY = floor + 3.6;
        const diffY = _CAM_TARGET.y - minCamY;
        _CAM_TARGET.y = minCamY + 0.5 * (diffY + Math.sqrt(diffY * diffY + 1.44));
        this.camera.position.lerp(_CAM_TARGET, Math.min(1, delta * (this.locomotionMode === 'ground' ? 8.0 : 6.0)));

        // Cinematic Screen Shake from nearby fireball & tree explosions (applied before lookAt, no speed white-noise jitter)
        if (this.screenShakeIntensity > 0) {
            const tShake = performance.now() * 0.045;
            this.camera.position.x += Math.sin(tShake * 1.7) * 0.5 * this.screenShakeIntensity;
            this.camera.position.y += Math.cos(tShake * 2.3) * 0.5 * this.screenShakeIntensity;
            this.screenShakeIntensity = Math.max(0, this.screenShakeIntensity - delta * 4.5);
        }

        const lookDist = (this.locomotionMode === 'ground') ? 14 : 22;
        _CAM_LOOK.copy(forward).multiplyScalar(lookDist);
        _CAM_LOOK.add(dragonPos);
        _CAM_LOOK.y += 0.85 * this.dragon.breed.size;
        this.cameraTarget.lerp(_CAM_LOOK, Math.min(1, delta * 7.0));
        this.camera.lookAt(this.cameraTarget);

        // Dynamic bullet dive camera zoom & speed FOV (+ ultimate dash/leap FOV warp punch)
        this.fovPunch = THREE.MathUtils.damp(this.fovPunch || 0, 0, 4.6, delta);
        const speedFactor = Math.min(1.55, this.speed / this.maxSpeed);
        const baseFOV = (this.locomotionMode === 'ground') ? 58 : 60;
        const targetFOV = baseFOV + speedFactor * 20 + this.fovPunch;
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFOV, Math.min(1, delta * 5.2));
        this.camera.updateProjectionMatrix();
    }

    // Horizontal Compass Bar with Other Players Plotted (30Hz'e kısıldı)
    updateCompass(delta) {
        if (!this.compassCtx || !this.compassCanvas) return;
        this._compassAcc = (this._compassAcc || 0) + (delta || 0.016);
        if (this._compassAcc < 0.033 && delta !== undefined) return;
        this._compassAcc = 0;
        const ctx = this.compassCtx;
        const w = this.compassCanvas.width;
        const h = this.compassCanvas.height;

        ctx.clearRect(0, 0, w, h);

        // Heading in radians (0 at -Z, positive clockwise)
        const yaw = this.yaw;
        const headingDeg = ((-yaw * 180 / Math.PI) % 360 + 360) % 360;

        // Draw compass background track
        ctx.fillStyle = 'rgba(15, 12, 22, 0.75)';
        ctx.fillRect(0, 0, w, h);

        // Gradient border
        ctx.strokeStyle = 'rgba(255, 215, 0, 0.4)';
        ctx.lineWidth = 1;
        ctx.strokeRect(0, 0, w, h);

        // Compass Field of View on bar (120 degrees across the bar)
        const fov = 110;
        const pixelsPerDeg = w / fov;

        // Compass cardinal markers
        const markers = [
            { deg: 0, text: 'K', major: true },
            { deg: 45, text: 'KD', major: false },
            { deg: 90, text: 'D', major: true },
            { deg: 135, text: 'GD', major: false },
            { deg: 180, text: 'G', major: true },
            { deg: 225, text: 'GB', major: false },
            { deg: 270, text: 'B', major: true },
            { deg: 315, text: 'KB', major: false }
        ];

        // Draw degree ticks
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        for (let deg = 0; deg < 360; deg += 15) {
            let diff = deg - headingDeg;
            while (diff > 180) diff -= 360;
            while (diff < -180) diff += 360;

            if (Math.abs(diff) <= fov / 2) {
                const x = w / 2 + diff * pixelsPerDeg;
                const marker = markers.find(m => m.deg === deg);

                if (marker) {
                    ctx.fillStyle = marker.major ? '#ffd700' : '#e5e7eb';
                    ctx.fillText(marker.text, x, h * 0.42);

                    ctx.fillStyle = 'rgba(255, 215, 0, 0.7)';
                    ctx.fillRect(x - 1, h - 7, 2, 6);
                } else {
                    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
                    ctx.fillRect(x - 0.5, h - 5, 1, 4);
                }
            }
        }

        // Draw Center Pip / Caret
        ctx.fillStyle = '#ffaa00';
        ctx.beginPath();
        ctx.moveTo(w / 2, 0);
        ctx.lineTo(w / 2 - 5, 6);
        ctx.lineTo(w / 2 + 5, 6);
        ctx.closePath();
        ctx.fill();

        // PLOT PLAYERS ON COMPASS
        if (this.multiplayer && this.multiplayer.activePlayersList) {
            const dragonPos = this.dragon.group.position;

            this.multiplayer.activePlayersList.forEach(p => {
                const dx = p.position.x - dragonPos.x;
                const dz = p.position.z - dragonPos.z;

                // Bearing in world degrees (0 is -Z North)
                const bearingRad = Math.atan2(dx, -dz);
                const bearingDeg = ((bearingRad * 180 / Math.PI) % 360 + 360) % 360;

                let diff = bearingDeg - headingDeg;
                while (diff > 180) diff -= 360;
                while (diff < -180) diff += 360;

                // If within compass FOV
                if (Math.abs(diff) <= fov / 2) {
                    const x = w / 2 + diff * pixelsPerDeg;

                    // Dot color based on gender/AI
                    ctx.fillStyle = p.gender === 'female' ? '#60a5fa' : '#f87171';
                    if (p.isAI) ctx.fillStyle = '#34d399';

                    // Glowing blip diamond
                    ctx.beginPath();
                    ctx.arc(x, h * 0.72, 3.5, 0, Math.PI * 2);
                    ctx.fill();

                    // Tiny name and distance tag above blip
                    ctx.font = 'bold 9px sans-serif';
                    ctx.fillStyle = '#ffffff';
                    ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
                    ctx.shadowBlur = 4;
                    ctx.fillText(p.name, x, h * 0.25);
                    ctx.shadowBlur = 0;
                }
            });
        }
    }

    updateHUD(delta) {
        const speedKmh = Math.round((this.locomotionMode === 'ground' ? Math.abs(this.walkSpeed) : this.speed) * 3.6);
        const speedEl = document.getElementById('speed-val');
        if (speedEl && speedEl.textContent !== String(speedKmh)) speedEl.textContent = speedKmh;

        const groundHeight = this.terrain.getHeight(this.dragon.group.position.x, this.dragon.group.position.z);
        const effectiveFloor = Math.max(this.terrain.seaLevel, groundHeight);
        const rawAlt = Math.max(0, this.dragon.group.position.y - effectiveFloor);
        this._hudAltSmooth = THREE.MathUtils.damp(this._hudAltSmooth ?? rawAlt, rawAlt, 8, delta || 0.016);
        const altitude = Math.round(this._hudAltSmooth);
        const altTxt = (this.locomotionMode === 'ground') ? '0' : String(altitude);
        const altEl = document.getElementById('alt-val');
        if (altEl && altEl.textContent !== altTxt) altEl.textContent = altTxt;

        const distTxt = this.distance.toFixed(1) + ' km';
        const distEl = document.getElementById('dist-val');
        if (distEl && distEl.textContent !== distTxt) distEl.textContent = distTxt;

        const stamPercent = (this.stamina / this.maxStamina) * 100;
        const stamBar = document.getElementById('stamina-fill');
        if (stamBar) {
            const w = stamPercent.toFixed(1) + '%';
            if (stamBar.style.width !== w) stamBar.style.width = w;
        }

        // Health bar update
        const hpPercent = (this.health / this.maxHealth) * 100;
        const hpBar = document.getElementById('health-fill');
        if (hpBar) {
            const w = hpPercent.toFixed(1) + '%';
            if (hpBar.style.width !== w) hpBar.style.width = w;
        }

        // Score update
        const scoreEl = document.getElementById('score-val');
        if (scoreEl && scoreEl.textContent !== String(this.score)) scoreEl.textContent = this.score;

        // Update Compass
        this.updateCompass(delta);

        // Contextual Quick Hint update
        this.updateHUDHints();

        // Procedural Biome Tracking & Discovery ("Gerçek biyomlar")
        if (this.terrain && this.dragon) {
            const dPos = this.dragon.group.position;
            const currentBiome = this.terrain.getBiomeAt(dPos.x, dPos.z);
            if (currentBiome && currentBiome.id !== this.currentBiomeId) {
                const prev = this.currentBiomeId;
                this.currentBiomeId = currentBiome.id;
                if (prev !== null) {
                    this.showNotification(`${currentBiome.name} Keşfedildi!`, "#38bdf8");
                }
                const compassSub = document.querySelector('.compass-subtag');
                if (compassSub) {
                    compassSub.textContent = `${currentBiome.name}`;
                }
            }
        }
    }

    updateHUDHints() {
        // Mod değişmedikçe DOM'a dokunma (her kare innerHTML jank yapar)
        if (this._lastHintMode === this.locomotionMode) return;
        this._lastHintMode = this.locomotionMode;
        const hintsEl = document.getElementById('quick-hints');
        if (!hintsEl) return;
        if (this.locomotionMode === 'ground') {
            hintsEl.innerHTML = '<span style="color: #10b981; font-weight: bold;">[YÜRÜYÜŞ]</span> [W/S] Yürü / Geri | [A/D] Dönüş | [Shift] Koş | <span style="color: #38bdf8; font-weight: bold;">[Boşluk] Zıpla & Havalan!</span> | [Sol Tık/E] Ateş';
        } else {
            hintsEl.innerHTML = '<span style="color: #ffd700; font-weight: bold;">[UÇUŞ]</span> [Boşluk/Shift] Turbo | [W/S] Tırman/Dalış | [A/D] Dönüş | <span style="color: #a7f3d0;">Yere İnmek İçin Alçal</span> | [Sol Tık/E] Ateş';
        }
    }

    // Dynamic 3D Head-Tracking Crosshair
    updateCrosshair(delta) {
        if (!this.crosshairEl || !this.dragon || !this.camera) return;

        if (this.isMenuStudio || !this.isPlaying || this.isPaused) {
            this.crosshairEl.style.display = 'none';
            return;
        }
        this.crosshairEl.style.display = 'block';

        // Sync world & inverse camera matrices before projecting so reticle never lags 1 frame behind camera motion
        this.dragon.group.updateMatrixWorld();
        this.camera.updateMatrixWorld();
        this.camera.matrixWorldInverse.copy(this.camera.matrixWorld).invert();

        // 3D aim point 160 units along the dragon head's invisible forward ray
        const aimDist = 160;
        const aimPoint = this.dragon.getHeadAimPoint(aimDist);
        const projected = aimPoint.project(this.camera);

        let targetX = window.innerWidth * 0.5;
        let targetY = window.innerHeight * 0.5;

        // If in front of camera
        if (projected.z < 1.0) {
            targetX = (projected.x * 0.5 + 0.5) * window.innerWidth;
            targetY = (-projected.y * 0.5 + 0.5) * window.innerHeight;

            // Clamping within visible viewport margins
            const pad = 35;
            targetX = Math.max(pad, Math.min(window.innerWidth - pad, targetX));
            targetY = Math.max(pad, Math.min(window.innerHeight - pad, targetY));
        }

        // Smooth damping for natural, non-jittery head tracking
        this.crosshairScreenPos.x = THREE.MathUtils.damp(this.crosshairScreenPos.x, targetX, 16, delta);
        this.crosshairScreenPos.y = THREE.MathUtils.damp(this.crosshairScreenPos.y, targetY, 16, delta);

        const cx = this.crosshairScreenPos.x - 18;
        const cy = this.crosshairScreenPos.y - 18;
        this.crosshairEl.style.transform = `translate3d(${cx}px, ${cy}px, 0)`;
    }

    onWindowResize() {
        this._pauseRendered = false;
        this.camera.aspect = window.innerWidth / window.innerHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setPixelRatio(this.adaptiveRatio || this.basePixelRatio || 1);
        this.renderer.setSize(window.innerWidth, window.innerHeight);
    }

    // Dinamik çözünürlük: ortalama kare süresi kötüyse piksel oranını düşür,
    // iyiyse kademeli geri yükselt (zayıf GPU'da kasmayı önler)
    updateAdaptiveResolution(delta) {
        this._ft = this._ft === undefined ? delta : this._ft * 0.95 + delta * 0.05;
        this._ftFrames = (this._ftFrames || 0) + 1;
        if (this._ftFrames < 60) return;
        const steps = [0.85, 1.0, 1.25, 1.5];
        // Mevcut orana en yakın basamak
        let idx = 0;
        for (let i = 0; i < steps.length; i++) {
            if (this.adaptiveRatio >= steps[i] - 0.01) idx = i;
        }
        if (this._ft > 0.024 && idx > 0) {
            // Yavaş: bir basamak düş
            this.adaptiveRatio = Math.min(steps[idx - 1], this.basePixelRatio);
            this.renderer.setPixelRatio(this.adaptiveRatio);
            this.renderer.setSize(window.innerWidth, window.innerHeight);
            this._ftFrames = 0;
            this._upStreak = 0;
        } else if (this._ft < 0.014 && idx < steps.length - 1 && steps[idx + 1] <= this.basePixelRatio) {
            // Hızlı: üst üste 5 ölçümde bir basamak yüksel
            this._upStreak = (this._upStreak || 0) + 1;
            this._ftFrames = 0;
            if (this._upStreak >= 5) {
                this._upStreak = 0;
                this.adaptiveRatio = steps[idx + 1];
                this.renderer.setPixelRatio(this.adaptiveRatio);
                this.renderer.setSize(window.innerWidth, window.innerHeight);
            }
        } else {
            this._ftFrames = 0;
            if (this._ft >= 0.014) this._upStreak = 0;
        }
    }

    animate() {
        requestAnimationFrame(() => this.animate());
        if (this.isPaused && this._pauseRendered) return;

        const delta = Math.min(this.clock.getDelta(), 0.1);
        if (!this.isPaused) this.updateAdaptiveResolution(delta);

        if (this.isMenuStudio) {
            this.updateMenuStudio(delta);
        } else if (this.isPlaying && !this.isPaused) {
            const previousDistance = this.distance;
            this.ultimate.update(delta);
            this.updatePhysics(delta);
            this.route.update(delta, this.distance - previousDistance, this.locomotionMode === 'flying');
            this.updateFireballsAndCombat(delta);
            this.updateLandingDust(delta);
            this.terrain.update(this.dragon.group.position.x, this.dragon.group.position.z, delta);
            this.multiplayer.update(delta);
            this.updateCamera(delta);
            this.updateHUD(delta);
            this.updateCrosshair(delta);
        }

        if (!this.isPaused) this.weather.update(delta);
        this.weather.render();
        if (this.isPaused) this._pauseRendered = true;
    }

    start() {
        this.animate();
    }
}

function setLoadProgress(pct, msg) {
    const fill = document.getElementById('loading-bar-fill');
    if (fill) fill.style.width = Math.max(0, Math.min(100, pct)) + '%';
    const status = document.getElementById('loading-status');
    if (status && msg) status.textContent = msg;
}

function nextFrame() {
    return new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 30)));
}

window.addEventListener('DOMContentLoaded', async () => {
    try {
        // 1. Kütüphane kontrolü (CDN scriptleri)
        setLoadProgress(8, 'Kütüphaneler kontrol ediliyor...');
        await nextFrame();
        if (typeof THREE === 'undefined') {
            throw new Error('3D kütüphanesi (three.js) yüklenemedi. İnternet bağlantınızı kontrol edip sayfayı yenileyin.');
        }

        // 2. Oyun dünyası inşası (ağır iş: arazi + ejderha + shader ön ısıtma)
        setLoadProgress(30, 'Ejderha ve arazi inşa ediliyor...');
        await nextFrame();
        await nextFrame(); // boya işleminin bitmesi için ek kare
        window.game = new Game();

        // 4. İlk kare + font ısınması
        setLoadProgress(78, 'Son rötuşlar yapılıyor...');
        await nextFrame();
        if (document.fonts && document.fonts.ready) {
            try {
                await Promise.race([
                    document.fonts.ready,
                    new Promise(resolve => setTimeout(resolve, 2500))
                ]);
            } catch (e) { /* fontlar kritik değil */ }
        }
        window.game.start();
        await nextFrame();

        // 5. Yükleme ekranını kapat, menüyü aç
        setLoadProgress(100, 'Hazır!');
        await new Promise(resolve => setTimeout(resolve, 350));
        const loading = document.getElementById('loading-screen');
        const startScreen = document.getElementById('start-screen');
        if (startScreen) startScreen.classList.remove('hidden');
        if (loading) {
            loading.classList.add('fade-out');
            setTimeout(() => loading.remove(), 700);
        }
    } catch (err) {
        console.error('Oyun yüklenemedi:', err);
        setLoadProgress(100, '');
        const status = document.getElementById('loading-status');
        if (status) {
            status.textContent = ' ' + (err && err.message ? err.message : 'Yükleme başarısız. Sayfayı yenileyin.');
            status.style.color = '#f87171';
        }
        const spinner = document.querySelector('.loading-spinner');
        if (spinner) spinner.style.display = 'none';
        const txt = document.querySelector('.loading-text');
        if (txt) txt.textContent = 'Yükleme başarısız';
    }
});
