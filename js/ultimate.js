class Ultimate {
    constructor(game) {
        this.game = game;
        this.button = document.getElementById('ultimate');
        this.button.onclick = () => {
            this.cast();
            this.button.blur();
        };
        this.cooldown = this.active = this.elapsed = 0;
        this.id = -1;
        this.effect = new AbilityEffect(game.dragon.group);
        this.paint();
    }
    running(id) {
        return this.id === id && this.active > 0;
    }
    cast() {
        const g = this.game;
        if (!g.isPlaying || g.isPaused || g.isKnockedDown || this.cooldown > 0) return false;
        const d = g.dragon,
            b = d.breed,
            p = d.group.position;
        this.id = b.id;
        this.cooldown = 22;
        this.active = [1.1, 6, 0.95, 8, 5, 1.65, 8, 4, 1.35, 1.6][b.id];
        this.elapsed = 0;
        d.roar = 1.45;
        const fire = (origin, dir, velocity) =>
            g.shootFireball(origin, dir, velocity, g.multiplayer.localId, g.riderName, b.flame, true, b.id, 0, true);
        const forward = d.getForwardDirection(),
            up = new THREE.Vector3(0, 1, 0);
        const takeOff = () => {
            g.locomotionMode = 'flying';
            g.speed = Math.max(65, g.speed);
            g.verticalSpeed = 16;
            g.pitch = g.targetPitch = 0.12;
        };
        switch (b.id) {
            case 0:
                for (let i = -3; i <= 3; i++)
                    fire(d.getMouthWorldPosition(), forward.clone().applyAxisAngle(up, i * 0.135), g.speed);
                break;
            case 2: {
                takeOff();
                const start = p.clone();
                p.addScaledVector(forward, 160);
                p.y = Math.max(p.y, g.terrain.seaLevel + 12, g.terrain.getHeight(p.x, p.z) + 12);
                const shift = p.clone().sub(start);
                // Keep camera slightly trailing behind the blink arrival so the player sees & feels the supersonic forward lunge.
                g.camera.position.addScaledVector(shift, 0.83);
                g.cameraTarget.add(shift);
                if (g._prevDragonPos) g._prevDragonPos.copy(p);
                g.speed = Math.max(g.speed + 46, b.topSpeed * 0.94);
                g.fovPunch = 16;
                g.triggerScreenShake?.(1.15);
                d.triggerDash?.(32, 0.46);
                this.effect.markJump(start, p);
                break;
            }
            case 4:
                takeOff();
                g.stamina = g.maxStamina;
                g.speed = Math.max(g.speed + 38, b.topSpeed * 0.9);
                g.fovPunch = 11;
                d.triggerDash?.(14, 0.34);
                break;
            case 5: {
                const drops = [];
                for (let i = -2; i <= 2; i++) {
                    const loc = p.clone().addScaledVector(forward, 115 + i * 34);
                    loc.x += Math.cos(g.yaw) * Math.sin(i * 1.9) * 27;
                    loc.z -= Math.sin(g.yaw) * Math.sin(i * 1.9) * 27;
                    const floor = Math.max(g.terrain.getHeight(loc.x, loc.z), g.terrain.seaLevel);
                    loc.y = Math.max(floor, p.y) + 135 + Math.abs(i) * 27;
                    drops.push(new THREE.Vector3(loc.x, floor, loc.z));
                    fire(loc, new THREE.Vector3(0, -1, 0), 74);
                }
                this.effect.markDrops(drops);
                break;
            }
            case 8:
                for (let i = 0; i < 12; i++) {
                    const dir = new THREE.Vector3(Math.cos((i * Math.PI) / 6), 0.015, Math.sin((i * Math.PI) / 6));
                    fire(p.clone().addScaledVector(dir, 5), dir, 92);
                }
                break;
            case 9: {
                const wasLow = p.y - Math.max(g.terrain.seaLevel, g.terrain.getHeight(p.x, p.z)) < 14;
                takeOff();
                g.verticalSpeed = 0;
                g.pitch = 0.54;
                g.targetPitch = 0.34;
                g.fovPunch = 9;
                if (wasLow) {
                    const floorY = Math.max(g.terrain.seaLevel, g.terrain.getHeight(p.x, p.z));
                    g.createLandingDustShockwave?.(new THREE.Vector3(p.x, floorY, p.z), 52);
                }
                d.triggerLeap?.(1.6);
                break;
            }
        }
        window.soundSystem?.playUltimate(b.id);
        this.update(0);
        return true;
    }
    paint() {
        const b = this.game.dragon.breed;
        const txt =
            b.ultimate +
            ' · ' +
            (this.active > 0
                ? Math.ceil(this.active) + ' sn aktif'
                : this.cooldown > 0
                  ? Math.ceil(this.cooldown) + ' sn'
                  : 'Hazır');
        if (this.button.lastElementChild.textContent !== txt) this.button.lastElementChild.textContent = txt;
        this.button.disabled = this.cooldown > 0;
        this.button.style.setProperty('--fill', 100 - (this.cooldown * 100) / 22 + '%');
    }
    update(dt) {
        const g = this.game,
            pos = g.dragon.group.position;
        this.cooldown = Math.max(0, this.cooldown - dt);
        if (this.active > 0) {
            const step = Math.min(dt, this.active);
            this.elapsed += step;
            if (this.id === 3) g.health = Math.min(g.maxHealth, g.health + 8 * step);
            if (this.id === 4) g.stamina = g.maxStamina;
            if (this.id === 6)
                for (const r of g.terrain.rings) {
                    if (!r.collected && r.mesh.position.distanceTo(pos) < 85) {
                        this.effect.noteStream(r.mesh.position);
                        g.collectRing(r, true, true);
                    }
                }
            if (this.id === 7)
                for (const fb of g.fireballs) {
                    if (fb.active && fb.shooterId !== g.multiplayer.localId && fb.group.position.distanceTo(pos) < 65) {
                        this.effect.noteAbsorb(fb.group.position);
                        fb.active = fb.group.visible = false;
                        g.stamina = Math.min(g.maxStamina, g.stamina + 25);
                    }
                }
            if (this.id === 9) {
                // Explosive initial upward jump impulse smoothly decelerating under gravity to +80.0 m exact apex.
                const ease = (u) => 1 - Math.pow(1 - Math.min(1, Math.max(0, u)), 2.35);
                const prevFrac = ease((this.elapsed - step) / 1.6);
                const nextFrac = ease(this.elapsed / 1.6);
                pos.y += 80 * (nextFrac - prevFrac);
                const climbArc = Math.sin(Math.min(1, this.elapsed / 1.6) * Math.PI);
                g.pitch = THREE.MathUtils.lerp(g.pitch, 0.1 + 0.48 * climbArc, Math.min(1, step * 8));
            }
            this.active = Math.max(0, this.active - dt);
            this.effect.show(this.id, this.elapsed, this.active);
        }
        this.paint();
    }
}

const _ULT_V1 = typeof THREE !== 'undefined' ? new THREE.Vector3() : null;
const _ULT_V2 = typeof THREE !== 'undefined' ? new THREE.Vector3() : null;
const _ULT_V3 = typeof THREE !== 'undefined' ? new THREE.Vector3() : null;
const _ULT_UP = typeof THREE !== 'undefined' ? new THREE.Vector3(0, 1, 0) : null;

// Shared unit geometries for bespoke ultimate animations (kept separate from Firebolt sigils).
let _ULT_GEO = null;
function ultGeometries() {
    if (_ULT_GEO) return _ULT_GEO;
    const tongue = new THREE.ConeGeometry(0.42, 1, 7, 4, true);
    tongue.translate(0, 0.5, 0);
    tongue.rotateX(Math.PI / 2);

    const beam = new THREE.CylinderGeometry(0.16, 0.22, 1, 6, 1, false);
    beam.translate(0, 0.5, 0);
    beam.rotateX(Math.PI / 2);

    const plate = new THREE.CylinderGeometry(2.35, 2.55, 0.22, 6);
    plate.rotateX(Math.PI / 2);

    const crack = new THREE.BoxGeometry(2.6, 0.09, 0.28);

    const leafShape = new THREE.Shape();
    leafShape.moveTo(0, 0);
    leafShape.quadraticCurveTo(0.42, 0.45, 0, 1.15);
    leafShape.quadraticCurveTo(-0.42, 0.45, 0, 0);
    const leaf = new THREE.ExtrudeGeometry(leafShape, { depth: 0.05, bevelEnabled: false });

    const rock = new THREE.DodecahedronGeometry(1, 0);
    const puff = new THREE.IcosahedronGeometry(1, 1);

    const thorn = new THREE.ConeGeometry(0.28, 1, 5);
    thorn.translate(0, 0.5, 0);
    thorn.rotateX(Math.PI / 2);

    const crescentShape = new THREE.Shape();
    crescentShape.moveTo(0, 5.2);
    crescentShape.bezierCurveTo(-7.6, 3.8, -7.6, -3.8, 0, -5.2);
    crescentShape.quadraticCurveTo(-4.4, 0, 0, 5.2);
    const crescent = new THREE.ExtrudeGeometry(crescentShape, {
        depth: 0.55,
        bevelEnabled: true,
        bevelThickness: 0.14,
        bevelSize: 0.14,
        bevelSegments: 2,
    });
    crescent.center();
    crescent.rotateX(-Math.PI / 2);

    const starShape = new THREE.Shape();
    for (let i = 0; i < 8; i++) {
        const r = i % 2 === 0 ? 0.62 : 0.18;
        const a = (i * Math.PI) / 4;
        if (i === 0) starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    starShape.closePath();
    const star = new THREE.ExtrudeGeometry(starShape, { depth: 0.12, bevelEnabled: false });
    star.center();

    // Golden Fibonacci lattice points for Kırağı ice shell plates.
    const shellDirs = [];
    for (let i = 0; i < 20; i++) {
        const y = 1 - (i / 19) * 1.82;
        const rad = Math.sqrt(Math.max(0, 1 - y * y));
        const phi = i * 2.39996;
        shellDirs.push(new THREE.Vector3(Math.cos(phi) * rad, y * 0.86, Math.sin(phi) * rad).normalize());
    }

    _ULT_GEO = {
        tongue,
        beam,
        plate,
        crack,
        leaf,
        rock,
        puff,
        thorn,
        crescent,
        star,
        orb: new THREE.IcosahedronGeometry(1, 1),
        hoop: new THREE.TorusGeometry(1, 0.032, 6, 44),
        shellDirs,
    };
    return _ULT_GEO;
}

// Attached to dragon.group so local and remote riders share the exact same 10 animations.
class AbilityEffect {
    constructor(parent) {
        this.parent = parent;
        this.aura = Rig.node(parent);
        this.aura.visible = false;
        this.views = new Array(10).fill(null);

        this.castPos = new THREE.Vector3();
        this.castQuat = new THREE.Quaternion();
        this.castForward = new THREE.Vector3(0, 0, -1);
        this.jumpStart = new THREE.Vector3();
        this.jumpEnd = new THREE.Vector3();
        this.hasJump = false;
        this.dropTargets = [];
        this.streamSources = [];
        this.absorbPoint = null;
        this.absorbAge = 99;
        this._activeId = -1;
        this._prevT = Infinity;

        // Pre-create Kırağı ice-shell root (`this.bubble`) so duel.mjs & remote checks find it immediately.
        this.bubble = Rig.node(this.aura);
        this.bubble.visible = false;
        this.views[1] = this.buildKiragi(this.bubble);
    }

    markJump(start, end) {
        this.jumpStart.copy(start);
        this.jumpEnd.copy(end);
        this.hasJump = true;
    }

    markDrops(points) {
        this.dropTargets = points;
    }

    noteStream(worldPos) {
        this.streamSources.unshift({ pos: worldPos.clone(), born: this._prevT === Infinity ? 0 : this._prevT });
        if (this.streamSources.length > 6) this.streamSources.length = 6;
    }

    noteAbsorb(worldPos) {
        this.absorbPoint = worldPos.clone();
        this.absorbAge = 0;
    }

    bodyScale() {
        return this.parent.children[0]?.scale?.x || 1;
    }

    mouthLocal(out) {
        const s = this.bodyScale();
        const mouth = this.parent.getObjectByName('mouth');
        if (mouth) {
            mouth.getWorldPosition(out);
            return this.parent.worldToLocal(out);
        }
        return out.set(0, 1.88 * s, -5.55 * s);
    }

    toLocal(worldVec, out) {
        return this.parent.worldToLocal(out.copy(worldVec));
    }

    orientSegment(mesh, from, to, thickness) {
        _ULT_V3.subVectors(to, from);
        const len = _ULT_V3.length();
        if (len < 0.001) {
            mesh.visible = false;
            return;
        }
        mesh.visible = true;
        mesh.position.copy(from);
        mesh.lookAt(this.parent.localToWorld(_ULT_V2.copy(to)));
        mesh.scale.set(thickness, thickness, len);
    }

    additiveMat(color, opacity = 0.85, doubleSide = false) {
        return new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
        });
    }

    solidMat(color, opacity = 0.9, flat = true) {
        return new THREE.MeshStandardMaterial({
            color,
            emissive: color,
            emissiveIntensity: 0.28,
            roughness: 0.45,
            transparent: true,
            opacity,
            flatShading: flat,
            side: THREE.DoubleSide,
        });
    }

    noShadow(root) {
        root.traverse((o) => {
            o.castShadow = o.receiveShadow = false;
            o.frustumCulled = false;
        });
    }

    ensureView(id) {
        if (this.views[id]) return this.views[id];
        const root = Rig.node(this.aura);
        root.visible = false;
        const builders = [
            () => this.buildKoz(root),
            () => this.views[1],
            () => this.buildYildirim(root),
            () => this.buildFiliz(root),
            () => this.buildBora(root),
            () => this.buildObsidyen(root),
            () => this.buildSafak(root),
            () => this.buildGirdap(root),
            () => this.buildDiken(root),
            () => this.buildAyaz(root),
        ];
        const view = builders[id]();
        this.noShadow(root);
        return (this.views[id] = view);
    }

    // 0 · Köz: Ağızda ısınan kor ve yedi ayrı alev dili
    buildKoz(root) {
        const g = ultGeometries();
        const coreMat = this.additiveMat(0xfff4c2, 0.95);
        const outerCoreMat = this.additiveMat(0xff5a14, 0.78);
        const flameMat = this.additiveMat(0xff6b1a, 0.82, true);
        const tipMat = this.additiveMat(0xffcc33, 0.7, true);
        const core = Rig.mesh(root, g.orb, coreMat);
        const halo = Rig.mesh(root, g.orb, outerCoreMat);
        const tongues = [];
        for (let i = -3; i <= 3; i++) {
            const pivot = Rig.node(root);
            const main = Rig.mesh(pivot, g.tongue, flameMat);
            const inner = Rig.mesh(pivot, g.tongue, i % 2 === 0 ? coreMat : tipMat);
            const embers = [Rig.mesh(root, g.orb, tipMat), Rig.mesh(root, g.orb, outerCoreMat)];
            tongues.push({ pivot, main, inner, embers, slot: i });
        }
        return { root, core, halo, tongues, coreMat, outerCoreMat, flameMat, tipMat };
    }

    // 1 · Kırağı: Parçalar hâlinde örülen, süresi bitince çatlayan buz kabuğu
    buildKiragi(root) {
        const g = ultGeometries();
        const iceMat = new THREE.MeshStandardMaterial({
            color: 0x8be9ff,
            emissive: 0x2bb8e8,
            emissiveIntensity: 0.35,
            roughness: 0.18,
            metalness: 0.15,
            transparent: true,
            opacity: 0.46,
            flatShading: true,
            depthWrite: false,
        });
        const rimMat = this.additiveMat(0xd6fbff, 0.55);
        const crackMat = this.additiveMat(0xffffff, 0.0);
        const plates = g.shellDirs.map((dir, i) => {
            const holder = Rig.node(root);
            const tile = Rig.mesh(holder, g.plate, iceMat);
            const seam = Rig.mesh(holder, g.crack, crackMat);
            seam.position.z = 0.14;
            seam.rotation.z = i * 1.1;
            const mote = Rig.mesh(root, g.orb, rimMat);
            return { holder, tile, seam, mote, dir: dir.clone(), idx: i };
        });
        this.noShadow(root);
        return { root, plates, iceMat, rimMat, crackMat };
    }

    // 2 · Yıldırım: Sıçramanın başlangıcı ile bitişini bağlayan çatallı şimşek, şok halkaları ve kanat ucu elektrik izleri
    buildYildirim(root) {
        const g = ultGeometries();
        const coreMat = this.additiveMat(0xffffff, 0.96);
        const arcMat = this.additiveMat(0x88b4ff, 0.88);
        const forkMat = this.additiveMat(0xb996ff, 0.78);
        const shockMat = this.additiveMat(0xffea8a, 0.72, true);
        const trunkCore = Array.from({ length: 18 }, () => Rig.mesh(root, g.beam, coreMat));
        const trunkArc = Array.from({ length: 18 }, () => Rig.mesh(root, g.beam, arcMat));
        const forks = Array.from({ length: 14 }, () => Rig.mesh(root, g.beam, forkMat));
        const shockRings = [
            Rig.mesh(root, g.hoop, shockMat),
            Rig.mesh(root, g.hoop, arcMat),
            Rig.mesh(root, g.hoop, shockMat),
        ];
        const sparks = Array.from({ length: 18 }, () => Rig.mesh(root, g.orb, coreMat));
        return { root, trunkCore, trunkArc, forks, shockRings, sparks, coreMat, arcMat, forkMat, shockMat };
    }

    // 3 · Filiz: Kanat köklerinden çıkan sarmaşıklar ve iyileşme boyunca açılan yapraklar
    buildFiliz(root) {
        const g = ultGeometries();
        const vineMat = this.solidMat(0x2f8f4e, 0.92);
        const leafMat = this.solidMat(0x98f252, 0.92);
        const pollenMat = this.additiveMat(0xd9ff82, 0.72);
        const vines = [];
        for (const side of [-1, 1]) {
            for (let strand = 0; strand < 2; strand++) {
                const segs = Array.from({ length: 9 }, () => Rig.mesh(root, g.beam, vineMat));
                const leaves = Array.from({ length: 5 }, (_, k) => {
                    const pivot = Rig.node(root);
                    const blade = Rig.mesh(pivot, g.leaf, leafMat);
                    return { pivot, blade, order: (strand * 5 + k + (side > 0 ? 0.5 : 0)) / 10 };
                });
                vines.push({ side, strand, segs, leaves });
            }
        }
        const pollen = Array.from({ length: 14 }, () => Rig.mesh(root, g.orb, pollenMat));
        return { root, vines, pollen, vineMat, leafMat, pollenMat };
    }

    // 4 · Bora: Kanat vuruşlarıyla geriye uzayan hava tüneli
    buildBora(root) {
        const g = ultGeometries();
        const windMat = this.additiveMat(0x7af5ff, 0.44, true);
        const streakMat = this.additiveMat(0xd8ffff, 0.62);
        const hoops = Array.from({ length: 8 }, () => Rig.mesh(root, g.hoop, windMat));
        const ribbons = Array.from({ length: 4 }, () => Array.from({ length: 10 }, () => Rig.mesh(root, g.beam, streakMat)));
        return { root, hoops, ribbons, windMat, streakMat };
    }

    // 5 · Obsidyen: Beş düşüş noktasında göktaşı izi, çatlayan kaya ve kül
    buildObsidyen(root) {
        const g = ultGeometries();
        const trailMat = this.additiveMat(0xff5924, 0.86);
        const magmaMat = this.additiveMat(0xff9b2f, 0.9);
        const basaltMat = new THREE.MeshStandardMaterial({
            color: 0x1d1722,
            emissive: 0x521608,
            emissiveIntensity: 0.35,
            roughness: 0.88,
            flatShading: true,
            transparent: true,
            opacity: 0.95,
        });
        const ashMat = new THREE.MeshBasicMaterial({
            color: 0x2b2328,
            transparent: true,
            opacity: 0.58,
            depthWrite: false,
        });
        const sites = Array.from({ length: 5 }, (_, idx) => {
            const group = Rig.node(root);
            const streak = Rig.mesh(group, g.beam, trailMat);
            const head = Rig.mesh(group, g.rock, magmaMat);
            const fissure = Rig.mesh(group, g.hoop, magmaMat);
            fissure.rotation.x = Math.PI / 2;
            const shards = Array.from({ length: 5 }, () => Rig.mesh(group, g.rock, basaltMat));
            const ashes = Array.from({ length: 4 }, () => Rig.mesh(group, g.puff, ashMat));
            return { group, streak, head, fissure, shards, ashes, idx };
        });
        return { root, sites, trailMat, magmaMat, basaltMat, ashMat };
    }

    // 6 · Şafak: Yakalanan halkalardan ejderhaya akan altın ışık yolları
    buildSafak(root) {
        const g = ultGeometries();
        const pathMat = this.additiveMat(0xffd24c, 0.78);
        const beadMat = this.additiveMat(0xfff9c4, 0.95);
        const crown = Rig.mesh(root, g.hoop, pathMat);
        const lanes = Array.from({ length: 6 }, () => ({
            segs: Array.from({ length: 8 }, () => Rig.mesh(root, g.beam, pathMat)),
            bead: Rig.mesh(root, g.orb, beadMat),
        }));
        return { root, crown, lanes, pathMat, beadMat };
    }

    // 7 · Girdap: Rakip atışlarını içeri çeken su sarmalları
    buildGirdap(root) {
        const g = ultGeometries();
        const waterMat = this.additiveMat(0x28b8e8, 0.68);
        const foamMat = this.additiveMat(0xbafaff, 0.85);
        const arms = Array.from({ length: 5 }, () => ({
            segs: Array.from({ length: 10 }, () => Rig.mesh(root, g.beam, waterMat)),
            drops: [Rig.mesh(root, g.orb, foamMat), Rig.mesh(root, g.orb, waterMat)],
        }));
        const coreRing = Rig.mesh(root, g.hoop, foamMat);
        coreRing.rotation.x = Math.PI / 2;
        return { root, arms, coreRing, waterMat, foamMat };
    }

    // 8 · Diken: Sırttan açılıp on iki yöne fırlayan dikenler
    buildDiken(root) {
        const g = ultGeometries();
        const dorsalMat = this.solidMat(0x9e2566, 0.95);
        const lanceMat = this.additiveMat(0xff6bb5, 0.9);
        const wakeMat = this.additiveMat(0xffb8dc, 0.58);
        const dorsal = Array.from({ length: 12 }, (_, i) => {
            const spike = Rig.mesh(root, g.thorn, dorsalMat);
            return { spike, i };
        });
        const lances = Array.from({ length: 12 }, (_, i) => ({
            dart: Rig.mesh(root, g.thorn, lanceMat),
            wake: Rig.mesh(root, g.beam, wakeMat),
            angle: (i * Math.PI) / 6,
        }));
        return { root, dorsal, lances, dorsalMat, lanceMat, wakeMat };
    }

    // 9 · Ayaz: Aşağıda kalan hilal, yükseliş sarmalı ve yükseldikçe dağılan yıldız izi
    buildAyaz(root) {
        const g = ultGeometries();
        const moonMat = this.additiveMat(0xe8d6ff, 0.9, true);
        const haloMat = this.additiveMat(0x9f8cff, 0.52);
        const starMat = this.additiveMat(0xfff8e7, 0.92, true);
        const moonGroup = Rig.node(root);
        const crescent = Rig.mesh(moonGroup, g.crescent, moonMat);
        const halo = Rig.mesh(moonGroup, g.hoop, haloMat);
        halo.rotation.x = Math.PI / 2;
        const spiral = Array.from({ length: 16 }, () => Rig.mesh(root, g.beam, haloMat));
        const stars = Array.from({ length: 28 }, (_, i) => ({
            mesh: Rig.mesh(root, g.star, starMat),
            seed: i,
        }));
        return { root, moonGroup, crescent, halo, spiral, stars, moonMat, haloMat, starMat };
    }

    resetAnchor(id) {
        this.parent.updateMatrixWorld(true);
        this.castPos.copy(this.parent.position);
        this.castQuat.copy(this.parent.quaternion);
        this.castForward.set(0, 0, -1).applyQuaternion(this.castQuat).normalize();
        const mount = this.parent.userData?.dragon;
        if (mount) {
            if (id === 2 && !(mount.dashTime > 0)) mount.triggerDash(32, 0.46);
            if (id === 4 && !(mount.dashTime > 0)) mount.triggerDash(14, 0.34);
            if (id === 9 && !(mount.leapTime > 0)) mount.triggerLeap(1.6);
        }
        if (id === 2 && !this.hasJump) {
            this.jumpEnd.copy(this.castPos);
            this.jumpStart.copy(this.castPos).addScaledVector(this.castForward, -160);
        }
        this.hasJump = false;
        if (id === 5 && !this.dropTargets.length) {
            const terrain = window.game?.terrain;
            const rightX = this.castForward.z,
                rightZ = -this.castForward.x;
            for (let i = -2; i <= 2; i++) {
                const wx = this.castPos.x + this.castForward.x * (115 + i * 34) - rightX * Math.sin(i * 1.9) * 27;
                const wz = this.castPos.z + this.castForward.z * (115 + i * 34) - rightZ * Math.sin(i * 1.9) * 27;
                const wy = terrain ? Math.max(terrain.getHeight(wx, wz), terrain.seaLevel) : this.castPos.y - 25;
                this.dropTargets.push(new THREE.Vector3(wx, wy, wz));
            }
        }
        if (id !== 5) this.dropTargets = [];
        if (id !== 6) this.streamSources.length = 0;
        if (id !== 7) {
            this.absorbPoint = null;
            this.absorbAge = 99;
        }
    }

    show(id, t, remaining) {
        this.aura.visible = remaining > 0 && id >= 0 && id < 10;
        if (!this.aura.visible) {
            this.bubble.visible = false;
            this._activeId = -1;
            this._prevT = Infinity;
            return;
        }

        this.parent.updateMatrixWorld();
        const dt = t >= this._prevT && id === this._activeId ? t - this._prevT : 0;
        if (id !== this._activeId || t < this._prevT - 0.001) this.resetAnchor(id);
        this._activeId = id;
        this._prevT = t;

        for (let i = 0; i < 10; i++) {
            if (this.views[i]) this.views[i].root.visible = i === id;
        }
        this.bubble.visible = id === 1;

        const view = this.ensureView(id);
        view.root.visible = true;
        const s = this.bodyScale();
        const fade = Math.min(1, remaining * 3.2);

        switch (id) {
            case 0:
                this.animateKoz(view, t, remaining, s, fade);
                break;
            case 1:
                this.animateKiragi(view, t, remaining, s);
                break;
            case 2:
                this.animateYildirim(view, t, remaining, fade);
                break;
            case 3:
                this.animateFiliz(view, t, remaining, s, fade);
                break;
            case 4:
                this.animateBora(view, t, remaining, s, fade);
                break;
            case 5:
                this.animateObsidyen(view, t, remaining, fade);
                break;
            case 6:
                this.animateSafak(view, t, remaining, s, fade);
                break;
            case 7:
                this.animateGirdap(view, t, remaining, s, fade, dt);
                break;
            case 8:
                this.animateDiken(view, t, remaining, s, fade);
                break;
            case 9:
                this.animateAyaz(view, t, remaining, s, fade);
                break;
        }
    }

    animateKoz(v, t, remaining, s, fade) {
        const mouth = this.mouthLocal(_ULT_V1);
        const heat = Math.min(1, t / 0.18) * fade;
        const pulse = 1 + 0.18 * Math.sin(t * 36);
        v.core.position.copy(mouth);
        v.halo.position.copy(mouth);
        v.core.scale.setScalar((0.75 + 0.85 * heat) * s * pulse);
        v.halo.scale.setScalar((1.45 + 1.45 * heat) * s * (1.08 - 0.1 * Math.cos(t * 29)));
        v.coreMat.opacity = 0.96 * fade;
        v.outerCoreMat.opacity = 0.78 * fade;
        v.flameMat.opacity = 0.84 * fade;
        v.tipMat.opacity = 0.74 * fade;

        for (const item of v.tongues) {
            const k = item.slot;
            const yaw = k * 0.135 + 0.03 * Math.sin(t * 19 + k * 1.7);
            const pitch = 0.045 * Math.cos(t * 16 + k * 2.1);
            const surge = Math.min(1, Math.max(0.08, (t - Math.abs(k) * 0.022) / 0.34));
            const reach = (6.5 + 18.5 * surge) * (1 - 0.06 * Math.abs(k)) * Math.max(0.85, s);
            const width = (0.75 + 0.55 * Math.sin(surge * Math.PI)) * Math.max(0.82, s);
            item.pivot.position.copy(mouth);
            item.pivot.rotation.set(pitch, Math.PI + yaw, t * 5 * (k % 2 ? 1 : -1), 'YXZ');
            item.main.scale.set(width * 1.45, width * 0.95, reach);
            item.inner.scale.set(width * 0.78, width * 0.52, reach * 0.74);

            item.embers.forEach((emb, j) => {
                const f = (t * 2.4 + j * 0.48 + Math.abs(k) * 0.13) % 1;
                const dist = reach * (0.25 + 0.92 * f);
                emb.position.set(
                    mouth.x - Math.sin(yaw) * dist,
                    mouth.y + pitch * dist + f * f * 2.2,
                    mouth.z - Math.cos(yaw) * dist,
                );
                emb.scale.setScalar((0.36 - 0.24 * f) * Math.max(0.8, s));
            });
        }
    }

    animateKiragi(v, t, remaining, s) {
        const radius = 8.4 * Math.sqrt(s);
        const cracking = remaining < 0.85 ? 1 - remaining / 0.85 : 0;
        const burst = remaining < 0.42 ? Math.pow(1 - remaining / 0.42, 1.7) : 0;
        v.iceMat.opacity = 0.46 * (1 - burst * 0.88);
        v.rimMat.opacity = 0.58 * (1 - burst * 0.85);
        v.crackMat.opacity = Math.min(0.96, cracking * 1.35) * (1 - burst * 0.55);

        for (const p of v.plates) {
            const delay = p.idx * 0.028;
            const knit = THREE.MathUtils.clamp((t - delay) / 0.34, 0, 1);
            const ease = 1 - Math.pow(1 - knit, 3);
            const jitter = cracking > 0 ? Math.sin(t * 52 + p.idx * 3.1) * 0.14 * cracking : 0;
            const r = radius * (1.36 - 0.36 * ease + burst * (0.65 + (p.idx % 4) * 0.16)) + jitter;

            p.holder.position.copy(p.dir).multiplyScalar(r);
            p.holder.position.y += 0.5 * s;
            _ULT_V1.copy(p.holder.position).add(p.dir);
            p.holder.lookAt(this.parent.localToWorld(_ULT_V2.copy(_ULT_V1)));
            if (burst > 0) {
                p.holder.rotateX(burst * (p.idx % 2 ? 1.3 : -1.1));
                p.holder.rotateZ(burst * 0.9);
            }
            const plateScale = Math.max(0.001, ease * Math.sqrt(s) * (1 - burst * 0.38));
            p.holder.scale.setScalar(plateScale);

            const orbit = t * 1.15 + p.idx * 0.62;
            const mr = radius * (1.07 + 0.06 * Math.sin(orbit * 2));
            p.mote.position.set(
                Math.cos(orbit) * mr,
                0.5 * s + Math.sin(orbit * 1.3 + p.idx) * radius * 0.62,
                Math.sin(orbit) * mr,
            );
            p.mote.scale.setScalar(0.16 * ease * (1 - burst));
        }
    }

    animateYildirim(v, t, remaining, fade) {
        const s = this.bodyScale();
        const rigZ = this.parent.children[0]?.position?.z || 0;
        const start = this.toLocal(this.jumpStart, _ULT_V1).clone();
        // Connect the high-voltage lightning corridor directly onto the streaking dragon body.
        const end = new THREE.Vector3(0, 0.35 * s, rigZ * s);
        const span = _ULT_V3.subVectors(end, start).clone();
        const stepSeed = Math.floor(t * 42);
        const hash = (n) => Math.sin(n * 127.1 + stepSeed * 31.7);

        const flash = 0.78 + 0.22 * Math.sin(t * 90);
        v.coreMat.opacity = 0.95 * fade * flash;
        v.arcMat.opacity = 0.85 * fade;
        v.forkMat.opacity = 0.74 * fade;
        v.shockMat.opacity = 0.7 * Math.max(0, 1 - t / 0.65);

        const nodesA = [start],
            nodesB = [start];
        const count = v.trunkCore.length;
        for (let i = 1; i < count; i++) {
            const f = i / count;
            const env = Math.sin(f * Math.PI);
            const ptA = start.clone().addScaledVector(span, f);
            ptA.x += hash(i * 3) * 3.8 * env;
            ptA.y += hash(i * 3 + 1) * 2.9 * env;
            nodesA.push(ptA);

            const ptB = start.clone().addScaledVector(span, f);
            ptB.x += hash(i * 5 + 17) * 5.2 * env;
            ptB.y += hash(i * 5 + 19) * 3.8 * env;
            nodesB.push(ptB);
        }
        nodesA.push(end);
        nodesB.push(end);

        for (let i = 0; i < count; i++) {
            this.orientSegment(v.trunkCore[i], nodesA[i], nodesA[i + 1], 0.32 + 0.14 * Math.abs(hash(i)));
            this.orientSegment(v.trunkArc[i], nodesB[i], nodesB[i + 1], 0.22 + 0.12 * Math.abs(hash(i + 9)));
        }

        for (let k = 0; k < v.forks.length; k++) {
            const anchor = nodesA[1 + ((k * 3 + 1) % (count - 1))];
            const reach = 5.5 + (k % 4) * 4.2;
            const tip = anchor
                .clone()
                .add(_ULT_V3.set(hash(k * 7 + 5) * reach, (hash(k * 7 + 9) - 0.15) * reach * 0.75, hash(k * 7 + 13) * reach * 0.6));
            this.orientSegment(v.forks[k], anchor, tip, 0.16);
        }

        // Sonic boom Mach rings at departure, mid-corridor, and wing-brake arrival flare.
        const localQuat = this.parent.quaternion.clone().invert().multiply(this.castQuat);
        const fracs = [0.04, 0.52, 0.96];
        v.shockRings.forEach((ring, idx) => {
            const delay = idx * 0.08;
            const age = Math.max(0, t - delay);
            ring.visible = age > 0 && age < 0.55;
            if (!ring.visible) return;
            ring.position.copy(start).addScaledVector(span, fracs[idx]);
            ring.quaternion.copy(localQuat);
            ring.scale.setScalar((1.6 + age * (idx === 2 ? 22 : 15)) * Math.max(0.8, s));
        });

        // Wingtip & wake plasma sparks trailing off the dragon during the lunge.
        v.sparks.forEach((sp, i) => {
            const side = i % 2 ? 1 : -1;
            const trail = ((i / v.sparks.length) + t * 2.8) % 1;
            sp.position.copy(end).addScaledVector(span, -trail * 0.35);
            sp.position.x += side * (3.2 * s + Math.sin(t * 28 + i) * 1.4);
            sp.position.y += Math.cos(t * 24 + i * 2) * 1.2;
            sp.scale.set(0.16 * s, 0.16 * s, (0.9 + 1.8 * (1 - trail)) * s);
        });
    }

    animateFiliz(v, t, remaining, s, fade) {
        const grow = THREE.MathUtils.clamp(t / 1.35, 0.05, 1);
        v.vineMat.opacity = 0.92 * fade;
        v.leafMat.opacity = 0.94 * fade;
        v.pollenMat.opacity = 0.72 * fade;

        for (const vine of v.vines) {
            const rootX = vine.side * 1.04 * s;
            const rootY = 0.56 * s;
            const rootZ = -1.32 * s;
            const pts = [];
            const total = vine.segs.length;
            for (let i = 0; i <= total; i++) {
                const u = (i / total) * grow;
                const swirl = u * 4.6 + vine.strand * 2.1 + t * 0.9;
                const z = rootZ + (vine.strand === 0 ? u * 5.8 * s : -u * 3.1 * s);
                const r = (1.15 + 0.55 * Math.sin(u * Math.PI)) * s;
                const x = rootX * (1 - u * 0.45) + vine.side * Math.cos(swirl) * r * 0.75;
                const y = rootY + Math.sin(swirl) * r * 0.58 + 0.25 * s * u;
                pts.push(new THREE.Vector3(x, y, z));
            }
            for (let i = 0; i < total; i++) {
                this.orientSegment(vine.segs[i], pts[i], pts[i + 1], (0.58 - 0.34 * (i / total)) * s);
            }
            vine.leaves.forEach((lf, k) => {
                // Leaves unfurl one by one throughout the 8-second healing window.
                const bloom = THREE.MathUtils.clamp((t - lf.order * 5.6) / 1.15, 0, 1);
                const idx = Math.min(total, 1 + k * 2);
                lf.pivot.visible = bloom > 0.01;
                if (!lf.pivot.visible) return;
                lf.pivot.position.copy(pts[idx]);
                lf.pivot.rotation.set(
                    0.45 + (1 - bloom) * 0.85,
                    vine.side * (0.8 + k * 0.45),
                    vine.side * (0.35 + 0.2 * Math.sin(t * 2.4 + k)),
                );
                const ls = (0.2 + 0.95 * (1 - Math.pow(1 - bloom, 2))) * s;
                lf.blade.scale.set(ls, ls, ls);
            });
        }

        v.pollen.forEach((mote, i) => {
            const p = (t * 0.38 + i / v.pollen.length) % 1;
            const a = i * 2.399 + t * 1.1;
            const rad = (1.6 + 2.8 * p) * s;
            mote.position.set(Math.cos(a) * rad, (-0.8 + 4.8 * p) * s, (-1.8 + Math.sin(a) * 2.9) * s);
            mote.scale.setScalar(0.16 * Math.sin(p * Math.PI) * s);
        });
    }

    animateBora(v, t, remaining, s, fade) {
        // Wingbeat pulse drives the slipstream air tunnel stretching behind the dragon.
        const flap = window.game?.dragon?.flapPhase ?? t * 12.4;
        const beat = 0.5 + 0.5 * Math.max(0, -Math.cos(flap));
        const length = (26 + 10 * Math.min(1, t * 1.6)) * Math.max(0.85, s);
        v.windMat.opacity = (0.34 + 0.18 * beat) * fade;
        v.streakMat.opacity = (0.5 + 0.22 * beat) * fade;

        v.hoops.forEach((hoop, i) => {
            const f = (t * 2.35 + i / v.hoops.length) % 1;
            const z = -1.6 * s + f * length;
            const radius = (2.4 + f * 6.8 + 0.85 * beat * (1 - f)) * Math.max(0.82, s);
            hoop.position.set(0.28 * Math.sin(t * 7 + i) * f, 0.35 * s + 0.22 * Math.cos(t * 6 + i) * f, z);
            hoop.rotation.set(0.08 * Math.sin(t * 5 + i), 0.08 * Math.cos(t * 4 + i), t * 4 + i);
            hoop.scale.setScalar(radius);
        });

        v.ribbons.forEach((segs, arm) => {
            const baseAngle = (arm * Math.PI) / 2 - t * 6.4;
            let prev = null;
            for (let j = 0; j <= segs.length; j++) {
                const u = j / segs.length;
                const a = baseAngle + u * 4.8;
                const rad = (2.2 * (arm % 2 ? 1.18 : 0.86) + u * 6.1 + 0.7 * beat * Math.sin(u * Math.PI)) * Math.max(0.82, s);
                const pt = new THREE.Vector3(Math.cos(a) * rad, 0.35 * s + Math.sin(a) * rad * 0.68, -1.8 * s + u * length);
                if (prev) this.orientSegment(segs[j - 1], prev, pt, (0.52 - 0.3 * u) * Math.max(0.8, s));
                prev = pt;
            }
        });
    }

    animateObsidyen(v, t, remaining, fade) {
        v.trailMat.opacity = 0.88 * fade;
        v.magmaMat.opacity = 0.9 * fade;
        v.basaltMat.opacity = 0.95 * fade;

        v.sites.forEach((site, idx) => {
            const target = this.dropTargets[idx];
            if (!target) {
                site.group.visible = false;
                return;
            }
            site.group.visible = true;
            this.toLocal(target, site.group.position);

            const impactT = 0.62 + Math.abs(idx - 2) * 0.12;
            const fall = THREE.MathUtils.clamp(t / impactT, 0, 1);
            const hit = THREE.MathUtils.clamp((t - impactT * 0.82) / 0.55, 0, 1);

            const skyH = 135 + Math.abs(idx - 2) * 27;
            const headY = skyH * (1 - fall);
            site.head.visible = fall < 0.99;
            site.streak.visible = fall < 1 && t < impactT + 0.18;
            if (site.head.visible) {
                site.head.position.set(0, headY, 0);
                site.head.rotation.set(t * 5 + idx, t * 4, idx);
                site.head.scale.setScalar(2.4);
            }
            if (site.streak.visible) {
                const top = _ULT_V1.set(0, Math.min(skyH, headY + 46), 0);
                const bot = _ULT_V2.set(0, headY, 0);
                this.orientSegment(site.streak, bot, top, 2.6 * (1 - 0.35 * hit));
            }

            site.fissure.visible = hit > 0.02;
            site.fissure.position.set(0, 0.35, 0);
            site.fissure.scale.setScalar(1.5 + hit * 9.5);

            site.shards.forEach((rock, k) => {
                rock.visible = hit > 0.02;
                if (!rock.visible) return;
                const a = (k * 2 * Math.PI) / site.shards.length + idx * 0.7;
                const spread = 1.6 + hit * 6.4;
                const pop = Math.sin(Math.min(1, hit * 1.3) * Math.PI);
                rock.position.set(Math.cos(a) * spread, 0.9 + pop * (2.6 + (k % 2)), Math.sin(a) * spread);
                rock.rotation.set(0.5 + hit * 0.9, a, -0.4 - hit * 0.6);
                rock.scale.set(1.4, 2.4 + (k % 2) * 0.9, 1.3).multiplyScalar(Math.min(1, hit * 2.4) * fade);
            });

            site.ashes.forEach((ash, k) => {
                ash.visible = hit > 0.05;
                if (!ash.visible) return;
                const a = k * 1.57 + idx + t * 0.6;
                const r = (2.2 + k * 1.3) * hit;
                ash.position.set(Math.cos(a) * r, 1.6 + hit * (7.5 + k * 3.2), Math.sin(a) * r);
                ash.scale.setScalar((2.1 + hit * (3.8 + k * 0.8)) * fade);
            });
        });
        v.ashMat.opacity = 0.52 * fade;
    }

    animateSafak(v, t, remaining, s, fade) {
        v.pathMat.opacity = 0.8 * fade;
        v.beadMat.opacity = 0.96 * fade;
        v.crown.position.set(0, 0.6 * s, -0.6 * s);
        v.crown.rotation.set(Math.PI / 2 + 0.18 * Math.sin(t * 2), 0, t * 1.6);
        v.crown.scale.setScalar((2.6 + 0.3 * Math.sin(t * 5)) * s);

        // Gather live nearby rings plus recently captured ring anchors.
        const anchors = [];
        for (const item of this.streamSources) {
            if (t - item.born < 1.8) anchors.push(item.pos);
        }
        const rings = window.game?.terrain?.rings;
        if (rings) {
            for (let i = 0; i < rings.length && anchors.length < 6; i++) {
                const r = rings[i];
                if (!r.collected && r.mesh && r.mesh.position.distanceToSquared(this.parent.position) < 110 * 110) {
                    anchors.push(r.mesh.position);
                }
            }
        }

        const heart = new THREE.Vector3(0, 0.65 * s, -0.5 * s);
        v.lanes.forEach((lane, idx) => {
            let source;
            if (idx < anchors.length) {
                source = this.toLocal(anchors[idx], _ULT_V1).clone();
            } else {
                const a = (idx * Math.PI) / 3 + t * 0.65;
                const reach = (18 + 6 * Math.sin(t * 1.8 + idx)) * Math.max(0.9, s);
                source = new THREE.Vector3(Math.cos(a) * reach, (3.5 + 2.4 * Math.sin(t * 2 + idx)) * s, Math.sin(a) * reach - 6);
            }
            const ctrl = source
                .clone()
                .lerp(heart, 0.5)
                .add(new THREE.Vector3(Math.sin(t * 3 + idx) * 3.5, 4.8 * s + Math.cos(t * 2.5 + idx) * 2, 0));

            let prev = null;
            const n = lane.segs.length;
            for (let j = 0; j <= n; j++) {
                const u = j / n;
                const inv = 1 - u;
                const pt = new THREE.Vector3(
                    inv * inv * source.x + 2 * inv * u * ctrl.x + u * u * heart.x,
                    inv * inv * source.y + 2 * inv * u * ctrl.y + u * u * heart.y,
                    inv * inv * source.z + 2 * inv * u * ctrl.z + u * u * heart.z,
                );
                if (prev) this.orientSegment(lane.segs[j - 1], prev, pt, (0.42 + 0.34 * u) * Math.max(0.8, s));
                prev = pt;
            }

            const flow = (t * 1.95 + idx * 0.19) % 1;
            const inv = 1 - flow;
            lane.bead.position.set(
                inv * inv * source.x + 2 * inv * flow * ctrl.x + flow * flow * heart.x,
                inv * inv * source.y + 2 * inv * flow * ctrl.y + flow * flow * heart.y,
                inv * inv * source.z + 2 * inv * flow * ctrl.z + flow * flow * heart.z,
            );
            lane.bead.scale.setScalar((0.52 + 0.25 * Math.sin(flow * Math.PI)) * Math.max(0.85, s));
        });
    }

    animateGirdap(v, t, remaining, s, fade, dt) {
        this.absorbAge += dt;
        v.waterMat.opacity = 0.7 * fade;
        v.foamMat.opacity = 0.88 * fade;
        v.coreRing.position.set(0, 0.25 * s, 0);
        v.coreRing.scale.setScalar((3.4 + 0.45 * Math.sin(t * 7)) * s);
        v.coreRing.rotation.z = -t * 5;

        let targetLocal = null;
        if (this.absorbPoint && this.absorbAge < 0.75) {
            targetLocal = this.toLocal(this.absorbPoint, _ULT_V1).clone();
        } else if (window.game?.fireballs) {
            for (const fb of window.game.fireballs) {
                if (fb.active && fb.group.position.distanceToSquared(this.parent.position) < 85 * 85) {
                    targetLocal = this.toLocal(fb.group.position, _ULT_V1).clone();
                    break;
                }
            }
        }

        v.arms.forEach((arm, idx) => {
            const base = (idx * 2 * Math.PI) / v.arms.length + t * 2.9;
            const n = arm.segs.length;
            let prev = null;
            for (let j = 0; j <= n; j++) {
                // u = 0 at outer capture rim -> u = 1 spiraling inward to the dragon core.
                const u = j / n;
                const inv = 1 - u;
                const angle = base + u * 4.4;
                const rad = (2.8 * s + inv * 34) * (0.88 + 0.12 * Math.sin(t * 4 + idx));
                const pt = new THREE.Vector3(
                    Math.cos(angle) * rad,
                    (Math.sin(u * Math.PI * 2 + t * 5 + idx) * 3.2 * inv + 0.3) * s,
                    Math.sin(angle) * rad,
                );
                if (idx === 0 && targetLocal) pt.lerp(targetLocal, inv * inv * 0.85);
                if (prev) this.orientSegment(arm.segs[j - 1], prev, pt, (0.42 + 0.55 * inv) * Math.max(0.82, s));
                prev = pt;
            }

            arm.drops.forEach((drop, k) => {
                const u = (t * 1.65 + idx * 0.21 + k * 0.48) % 1;
                const inv = 1 - u;
                const angle = base + u * 4.4;
                const rad = 2.8 * s + inv * 34;
                drop.position.set(Math.cos(angle) * rad, (Math.sin(u * Math.PI * 2 + t * 5 + idx) * 3.2 * inv + 0.3) * s, Math.sin(angle) * rad);
                if (idx === 0 && targetLocal) drop.position.lerp(targetLocal, inv * inv * 0.85);
                drop.scale.setScalar((0.35 + 0.35 * inv) * Math.max(0.85, s));
            });
        });
    }

    animateDiken(v, t, remaining, s, fade) {
        const flare = THREE.MathUtils.clamp(t / 0.2, 0, 1);
        v.dorsalMat.opacity = 0.95 * fade;
        v.lanceMat.opacity = 0.92 * fade;
        v.wakeMat.opacity = 0.58 * fade;

        // Dorsal spines bristle and open outward along the back.
        v.dorsal.forEach(({ spike, i }) => {
            const row = Math.floor(i / 2);
            const side = i % 2 ? 1 : -1;
            const z = (-1.85 + row * 0.72) * s;
            spike.position.set(side * (0.28 + 0.32 * flare) * s, (1.02 + 0.14 * flare) * s, z);
            spike.rotation.set(0.55 + 0.42 * flare, side * (0.65 + 0.55 * flare), 0, 'YXZ');
            spike.scale.set(0.85 * s, 0.85 * s, (0.6 + 2.15 * flare) * s);
        });

        // Twelve barbed thorns burst radially outward from the spine in 12 compass directions.
        const burst = THREE.MathUtils.clamp((t - 0.06) / 1.15, 0, 1);
        const dist = 3.2 * s + burst * 44;
        v.lances.forEach((lance) => {
            const dx = Math.cos(lance.angle),
                dz = Math.sin(lance.angle);
            const tip = _ULT_V1.set(dx * dist, (1.05 + 0.3 * burst) * s, dz * dist);
            const tail = _ULT_V2.set(dx * Math.max(1.2 * s, dist - 8.5), 1.05 * s, dz * Math.max(1.2 * s, dist - 8.5));
            lance.dart.position.copy(tip);
            lance.dart.rotation.set(0, Math.atan2(dx, dz), t * 9);
            lance.dart.scale.set(1.5 * s, 1.5 * s, 3.8 * Math.max(0.85, s));
            this.orientSegment(lance.wake, tail, tip, 0.65 * Math.max(0.85, s));
        });
    }

    animateAyaz(v, t, remaining, s, fade) {
        // The silver crescent remains anchored below at the leap origin while a moonbeam helix & star trail follow the climb.
        const originLocal = this.toLocal(this.castPos, _ULT_V1).clone();
        v.moonGroup.position.copy(originLocal);
        v.moonGroup.position.y -= 1.2 * s;
        v.moonGroup.rotation.y = t * 0.85;
        const moonScale = (0.65 + 0.55 * Math.min(1, t / 0.28)) * Math.max(0.9, s);
        v.crescent.scale.setScalar(moonScale);
        v.halo.scale.setScalar(moonScale * (7.2 + t * 4.2));
        v.moonMat.opacity = 0.92 * fade;
        v.haloMat.opacity = 0.52 * fade;
        v.starMat.opacity = 0.92 * fade;

        // Helical ascending moonbeam slipstream connecting the crescent moon below to the leaping dragon.
        let prev = null;
        const segCount = v.spiral.length;
        for (let j = 0; j <= segCount; j++) {
            const u = j / segCount;
            const a = u * 7.2 - t * 6.5;
            const rad = (5.4 * (1 - u * 0.68) + 0.8) * Math.max(0.85, s);
            const pt = new THREE.Vector3(
                originLocal.x * (1 - u) + Math.cos(a) * rad,
                originLocal.y * (1 - u) + 0.3 * s * u,
                originLocal.z * (1 - u) + Math.sin(a) * rad,
            );
            if (prev) this.orientSegment(v.spiral[j - 1], prev, pt, (0.36 - 0.16 * u) * Math.max(0.8, s));
            prev = pt;
        }

        const climb = Math.max(4, -originLocal.y);
        v.stars.forEach(({ mesh, seed }) => {
            const frac = (seed + 0.5) / v.stars.length;
            const appear = THREE.MathUtils.clamp((t / 1.45 - frac * 0.72) * 2.4, 0, 1);
            mesh.visible = appear > 0.02;
            if (!mesh.visible) return;
            const drift = Math.max(0, t - frac * 0.85);
            const angle = seed * 2.39996 + drift * 1.4;
            const spread = (1.8 + frac * 4.5) * s + drift * (5.5 + (seed % 4) * 1.8);
            mesh.position.set(
                originLocal.x * (1 - frac) + Math.cos(angle) * spread,
                originLocal.y + climb * frac,
                originLocal.z * (1 - frac) + Math.sin(angle) * spread,
            );
            mesh.rotation.set(t * 2.4 + seed, t * 3.1, seed);
            const twinkle = 0.72 + 0.28 * Math.sin(t * 14 + seed * 1.9);
            mesh.scale.setScalar((0.55 + (seed % 3) * 0.24) * appear * twinkle * Math.max(0.85, s));
        });
    }
}
