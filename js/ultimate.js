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
            g.shootFireball(origin, dir, velocity, g.multiplayer.localId, g.riderName, b.eye);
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
                g.camera.position.add(p.clone().sub(start));
                g.cameraTarget.add(p.clone().sub(start));
                break;
            }
            case 4:
                takeOff();
                g.stamina = g.maxStamina;
                break;
            case 5:
                for (let i = -2; i <= 2; i++) {
                    const loc = p.clone().addScaledVector(forward, 115 + i * 34);
                    loc.x += Math.cos(g.yaw) * Math.sin(i * 1.9) * 27;
                    loc.z -= Math.sin(g.yaw) * Math.sin(i * 1.9) * 27;
                    loc.y = Math.max(g.terrain.getHeight(loc.x, loc.z), g.terrain.seaLevel, p.y) + 135 + Math.abs(i) * 27;
                    fire(loc, new THREE.Vector3(0, -1, 0), 74);
                }
                break;
            case 8:
                for (let i = 0; i < 12; i++) {
                    const dir = new THREE.Vector3(Math.cos((i * Math.PI) / 6), 0.015, Math.sin((i * Math.PI) / 6));
                    fire(p.clone().addScaledVector(dir, 5), dir, 92);
                }
                break;
            case 9:
                takeOff();
                g.verticalSpeed = 0;
                break;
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
                    if (!r.collected && r.mesh.position.distanceTo(pos) < 85) g.collectRing(r, true, true);
                }
            if (this.id === 7)
                for (const fb of g.fireballs) {
                    if (fb.active && fb.shooterId !== g.multiplayer.localId && fb.group.position.distanceTo(pos) < 65) {
                        fb.active = fb.group.visible = false;
                        g.stamina = Math.min(g.maxStamina, g.stamina + 25);
                    }
                }
            if (this.id === 9) pos.y += step * 50;
            this.active = Math.max(0, this.active - dt);
            this.effect.show(this.id, this.elapsed, this.active);
        }
        this.paint();
    }
}

// An effect is attached to the mount, so remote riders share the same animation.
class AbilityEffect {
    constructor(parent) {
        this.aura = Rig.node(parent);
        this.aura.visible = false;
        this.sparks = [];
        const mat = (this.mat = new THREE.MeshBasicMaterial({
            transparent: true,
            opacity: 0.67,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
        }));
        this.bubble = Rig.mesh(
            this.aura,
            new THREE.IcosahedronGeometry(10, 2),
            new THREE.MeshBasicMaterial({
                color: 0x93ebff,
                wireframe: true,
                transparent: true,
                opacity: 0.3,
                depthWrite: false,
            }),
        );
        for (let i = 0; i < 3; i++) Rig.mesh(this.aura, new THREE.TorusGeometry(1, 0.014, 5, 72), mat);
        for (let i = 0; i < 24; i++) this.sparks.push(Rig.mesh(this.aura, new THREE.OctahedronGeometry(0.22), mat));
        this.aura.traverse((o) => (o.castShadow = o.receiveShadow = false));
    }
    show(id, t, remaining) {
        this.aura.visible = remaining > 0;
        if (!this.aura.visible) return;
        this.mat.color.setHex(BREEDS[id].eye);
        this.mat.opacity = 0.68 * Math.min(1, remaining * 3);
        this.bubble.visible = id === 1;
        for (let i = 0; i < 3; i++) {
            const ring = this.aura.children[i + 1],
                f = (t * 0.85 + i / 3) % 1;
            ring.rotation.set(Math.PI / 2, 0, 0);
            ring.position.set(0, 0, 0);
            ring.scale.setScalar(3 + f * 10);
            if (id === 0 || id === 2 || id === 4) {
                ring.rotation.x = 0;
                ring.position.z = id === 0 ? -8 - f * 16 : f * 17;
                ring.scale.setScalar(1 + f * (id === 4 ? 11 : 6));
            } else if (id === 1) {
                ring.rotation.set(t, (i * Math.PI) / 3, t * 0.3);
                ring.scale.setScalar(10);
            } else if (id === 3 || id === 9) {
                ring.position.y = (id === 3 ? 1 : -1) * (f * 8 - 4);
                ring.scale.setScalar(3 + 3 * Math.sin(f * Math.PI));
            } else if (id === 6 || id === 7) {
                ring.scale.setScalar(id === 6 ? 75 * (1 - f) + 3 : f * 65);
            } else if (id === 5) {
                ring.position.set(0, 8 + 12 * f, -38 - 32 * i);
            } else if (id === 8) {
                ring.scale.setScalar(2 + f * 28);
            }
        }
        this.sparks.forEach((spark, i) => {
            const angle = t * 2 + (i * Math.PI) / 12,
                r = 5 + 3 * Math.sin(i * 3 + t);
            const phase = (t * 0.73 + i / 24) % 1;
            spark.position.set(r * Math.cos(angle), ((t * 6 + i) % 8) - 4, r * Math.sin(angle));
            if (id === 2 || id === 4) spark.position.z = phase * 27 - 6;
            if (id === 8) spark.position.multiplyScalar(1 + phase * 2);
            if (id === 5) spark.position.y = 16 - 20 * phase;
            spark.scale.y = id === 9 || id === 2 ? 6 : 1.8;
        });
    }
}
