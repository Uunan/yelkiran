// Run against the local development server. Never write test events to scores.php.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
const errors = [];

async function open(options = {}) {
    const p = await browser.newPage(options);
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text());
    });
    await p.route('**/api/*.php', (r) => r.fulfill({ json: { board: [], peers: [] } }));
    await p.goto('http://127.0.0.1:8173/');
    await p.waitForSelector('#start-screen', { timeout: 15000 });
    return p;
}

try {
    const page = await open();
    await page.fill('#rider-name-input', 'Deneme');

    // 1. Sky presets & reflection pass
    for (const light of ['night', 'dawn', 'noon', 'dusk', 'auto']) {
        await page.selectOption('#light', light);
        await page.waitForFunction((mode) => game.weather.mode.value === mode && game.weather.frame > 2, light);
        await page.waitForTimeout(140);
        console.log(light, await page.evaluate(() => game.weather.uniforms.sun.value.y));
    }

    // 2. All 10 breeds: rig matrices, saddle/leg mount fitting, ground clearance, and UI traits
    const breedChecks = [];
    for (let i = 0; i < 10; i++) {
        await page.selectOption('#breed', String(i));
        await page.waitForTimeout(60);
        const state = await page.evaluate(() => {
            const d = game.dragon;
            d.group.updateMatrixWorld(true);
            let finite = true;
            d.group.traverse((obj) => {
                if (!obj.matrixWorld.elements.every(Number.isFinite)) finite = false;
            });
            const groundY = game.terrain.getHeight(0, 0);
            const clearOk = Math.abs(d.group.position.y - (groundY + 2.1 * d.breed.size)) < 0.05;
            const saddleW = d.rider.saddle.scale.x;
            const legSplay = d.rider.legs[1].node.rotation.z;
            const statsText = document.getElementById('breed-stats').textContent;
            const shotText = document.getElementById('shot').textContent;
            return {
                id: d.breed.id,
                finite,
                mounted: d.rider.group.parent === d.rig,
                clearOk,
                saddleW,
                legSplay,
                uiOk: statsText.includes('km/sa') && shotText.includes(d.breed.shot),
            };
        });
        assert.equal(state.id, i);
        assert(state.finite && state.mounted && state.clearOk && state.uiOk);
        breedChecks.push(state);
    }
    // Giant Obsidyen (5) splays rider legs wider in rider-local space than tiny Yıldırım (2)
    assert(breedChecks[5].legSplay > breedChecks[2].legSplay);
    assert(breedChecks[5].saddleW > breedChecks[2].saddleW);
    assert((await page.textContent('.palette-note')).includes('türe özgüdür'));

    // 3. Start flight & verify pause freezes simulation AND eliminates redundant WebGL draws
    await page.selectOption('#breed', '0');
    await page.click('#start-btn');
    await page.keyboard.press('q');
    assert(await page.evaluate(() => game.ultimate.cooldown > 0));
    await page.keyboard.press('p');
    await page.waitForFunction(() => game.isPaused && game._pauseRendered === true);
    const frozen = await page.evaluate(() => game.ultimate.cooldown);
    const pausedCalls = await page.evaluate(async () => {
        game.renderer.info.autoReset = false;
        game.renderer.info.reset();
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        const calls = game.renderer.info.render.calls;
        game.renderer.info.autoReset = true;
        return calls;
    });
    assert.equal(pausedCalls, 0, 'Paused game should perform 0 WebGL draw calls after pause frame');
    assert.equal(await page.evaluate(() => game.ultimate.cooldown), frozen);
    await page.click('#resume-btn');

    // 4. All 10 ultimates: gameplay mechanics + 10 distinct bespoke AbilityEffect animations
    const results = await page.evaluate(() => {
        const g = game,
            u = g.ultimate,
            d = g.dragon,
            out = [];
        const count = () => g.fireballs.filter((f) => f.active).length;
        const distinctViews = new Set();
        for (let id = 0; id < 10; id++) {
            for (const f of g.fireballs) f.active = f.group.visible = false;
            d.setBreed(id);
            g.locomotionMode = 'flying';
            d.group.position.set(0, 185, 0);
            d.group.quaternion.identity();
            g.health = 20;
            g.stamina = 20;
            const ring = { mesh: new THREE.Group(), collected: false };
            ring.mesh.position.set(0, 185, -60);
            if (id === 6) g.terrain.rings.push(ring);
            if (id === 7)
                g.shootFireball(
                    new THREE.Vector3(0, 185, -40),
                    new THREE.Vector3(0, 0, 1),
                    15,
                    'rival',
                    'Rival',
                    0xff0000,
                    false,
                );
            u.update(25);
            const ok = u.cast() && !u.cast();

            // Sample animation mid-flight to verify bespoke view & finite matrices
            u.effect.show(id, 0.35, 0.5);
            d.group.updateMatrixWorld(true);
            const view = u.effect.views[id];
            let visualOk = Boolean(view && view.root.visible && u.effect.bubble.visible === (id === 1));
            view?.root.traverse((obj) => {
                if (!obj.matrixWorld.elements.every(Number.isFinite)) visualOk = false;
            });
            distinctViews.add(view?.root);

            let effect = false;
            switch (id) {
                case 0:
                    effect = count() === 7 && g.fireballs.filter((f) => f.active).every((f) => f.ulti && f.hand === 0);
                    break;
                case 1:
                    g.takeDamage(10);
                    effect = g.health === 20;
                    break;
                case 2: {
                    const streakZ = d.rig.position.z;
                    d.update(0.08, 0.9, true, 0, 0, true, 0.5, 'flying');
                    effect = d.group.position.z === -160 && d.dashTime > 0 && streakZ > d.rig.position.z && g.fovPunch > 10;
                    break;
                }
                case 3:
                    u.update(8);
                    effect = g.health === 84;
                    break;
                case 4:
                    g.updatePhysics(0.04);
                    effect = g.isBoosting && g.stamina === 100;
                    break;
                case 5:
                    effect = count() === 5 && g.fireballs.filter((f) => f.active).every((f) => f.velocity.y < 0 && f.ulti);
                    break;
                case 6:
                    effect = ring.collected;
                    g.terrain.rings.pop();
                    break;
                case 7:
                    effect = count() === 0 && g.stamina === 45;
                    break;
                case 8:
                    effect = count() === 12 && g.fireballs.filter((f) => f.active).every((f) => f.ulti && f.hand === 0);
                    break;
                case 9: {
                    const y0 = d.group.position.y;
                    u.update(0.4);
                    const earlyGain = d.group.position.y - y0;
                    const pitchedUp = g.pitch > 0.3 && d.leapTime > 0;
                    u.update(0.8);
                    const yMid = d.group.position.y;
                    u.update(0.4);
                    const lateGain = d.group.position.y - yMid;
                    effect = Math.abs(d.group.position.y - 265) < 0.001 && earlyGain > lateGain * 2.5 && pitchedUp;
                    break;
                }
            }
            u.update(25);
            if (u.effect.aura.visible) visualOk = false;
            out.push([d.breed.name, ok, effect, visualOk]);
        }
        return { rows: out, uniqueCount: distinctViews.size };
    });
    console.table(results.rows);
    assert.equal(results.uniqueCount, 10);
    assert(results.rows.every(([, ok, effect, visualOk]) => ok && effect && visualOk));

    // 5. Normal shots (10 distinct flight trajectories incl. corkscrew & solar laser, water/ground lights, low-FPS hit)
    const combatStats = await page.evaluate(() => {
        const g = game;
        for (const f of g.fireballs) f.active = f.group.visible = false;
        const shots = [];
        const signatures = new Set();
        for (let id = 0; id < 10; id++) {
            g.shootFireball(
                new THREE.Vector3(0, 120, 0),
                new THREE.Vector3(0, 0, -1),
                60,
                g.multiplayer.localId,
                'Deneme',
                0x123456, // Legacy colorHex must be ignored in favor of BREEDS[id].flame
                false,
                id,
                1,
            );
            const shot = g.fireballs.find((f) => f.active && f.type === id && f.life === 0);
            const p35 = shot.at(35, new THREE.Vector3());
            const p95 = shot.at(95, new THREE.Vector3());
            const sig = [shot.speed, p35.x, p35.y, p35.z, p95.x, p95.y, p95.z].map((v) => v.toFixed(2)).join('|');
            signatures.add(sig);
            shots.push(shot);
        }

        // Verify Şafak (6) is a ruler-straight hyper-speed laser beam
        const laser = shots[6];
        const lMid = laser.at(120, new THREE.Vector3());
        const laserOk =
            laser.speed >= 980 &&
            laser.beam.visible &&
            Math.abs(lMid.x) < 0.001 &&
            Math.abs(lMid.y - 120) < 0.001;

        // Verify Bora (4) coils round and round (multiple X and Y sign changes over 140 m)
        const corkscrew = shots[4];
        let xFlips = 0,
            yFlips = 0,
            prevX = 0,
            prevY = 0;
        for (let d = 10; d <= 150; d += 10) {
            const pt = corkscrew.at(d, new THREE.Vector3());
            const dy = pt.y - 120;
            if (prevX * pt.x < 0) xFlips++;
            if (prevY * dy < 0) yFlips++;
            if (Math.abs(pt.x) > 0.5) prevX = pt.x;
            if (Math.abs(dy) > 0.5) prevY = dy;
        }
        const coilOk = xFlips >= 3 && yFlips >= 3;

        // Verify Obsidyen (5) mortar climbs first then drops heavily
        const mortar = shots[5];
        const mEarly = mortar.at(40, new THREE.Vector3());
        const mFar = mortar.at(320, new THREE.Vector3());
        const mortarOk = mEarly.y > 121 && mFar.y < 110;

        // Verify Diken (8) accelerates after initial whip-out
        const dart = shots[8];
        const dEarlyStep = Math.abs(dart.at(40, new THREE.Vector3()).z - dart.at(0, new THREE.Vector3()).z);
        const dLateStep = Math.abs(dart.at(160, new THREE.Vector3()).z - dart.at(120, new THREE.Vector3()).z);
        const accelOk = dLateStep > dEarlyStep * 1.8;

        const allTinted = shots.every(
            (s, id) => s.color === BREEDS[id].flame && !s.ulti && s.shapeKey === 'n' + id,
        );

        g.updateFireballsAndCombat(0.02);
        g.weather.render();
        const lit = g.fireballLights[0].intensity > 0 && g.weather.uniforms.shots.value[0].w > 0;

        // Low-FPS (100 ms single step at >500 m/s) must still hit a ring on the line of fire
        for (const f of g.fireballs) f.active = f.group.visible = false;
        const targetRing = { mesh: new THREE.Group(), crystal: true, radius: 10.5, collected: false };
        targetRing.mesh.position.set(0, 210, -32);
        g.terrain.rings.push(targetRing);
        g.shootFireball(new THREE.Vector3(0, 210, 0), new THREE.Vector3(0, 0, -1), 90, g.multiplayer.localId, 'Deneme', 0, false, 6, 1, false);
        g.updateFireballsAndCombat(0.1);
        g.terrain.rings.pop();
        // Verify consecutive shots of the same breed & hand have organic per-shot animation randomness, yet deterministic per shotId
        for (const f of g.fireballs) f.active = f.group.visible = false;
        const burstSigs = new Set();
        for (let k = 0; k < 4; k++) {
            g.shootFireball(new THREE.Vector3(0, 140, 0), new THREE.Vector3(0, 0, -1), 65, g.multiplayer.localId, 'Deneme', 0, false, 0, 1, false);
        }
        for (const f of g.fireballs.filter((x) => x.active)) {
            const sample = f.at(55, new THREE.Vector3());
            burstSigs.add([sample.x, sample.y, f.uniforms.phase.value, f.spinJitter].map((v) => v.toFixed(3)).join('|'));
        }
        for (const f of g.fireballs) f.active = f.group.visible = false;
        g.shootFireball(new THREE.Vector3(0, 140, 0), new THREE.Vector3(0, 0, -1), 65, 'p1', 'A', 0, false, 4, 1, false, 'sync_seed_42');
        const syncA = g.fireballs.find((x) => x.active).at(60, new THREE.Vector3()).clone();
        for (const f of g.fireballs) f.active = f.group.visible = false;
        g.shootFireball(new THREE.Vector3(0, 140, 0), new THREE.Vector3(0, 0, -1), 65, 'p1', 'A', 0, false, 4, 1, false, 'sync_seed_42');
        const syncB = g.fireballs.find((x) => x.active).at(60, new THREE.Vector3()).clone();
        const sameSeedSynced = syncA.distanceTo(syncB) < 0.0001;

        // Verify all 10 breeds synthesize distinct shot sounds + per-shot pitch variation without Web Audio errors
        window.soundSystem.init();
        const soundTags = new Set();
        for (let id = 0; id < 10; id++) {
            window.soundSystem.playFireballLaunch(id, false);
            window.soundSystem.playFireballExplosion(id);
            soundTags.add(window.soundSystem.lastLaunchSignature?.tag);
        }
        window.soundSystem.playFireballLaunch(0, false);
        const hz1 = window.soundSystem.lastLaunchSignature.startHz;
        window.soundSystem.playFireballLaunch(0, false);
        const hz2 = window.soundSystem.lastLaunchSignature.startHz;

        return {
            uniquePaths: signatures.size,
            allTinted,
            laserOk,
            coilOk,
            mortarOk,
            accelOk,
            lit,
            lowFpsHit: targetRing.collected,
            burstVariety: burstSigs.size === 4,
            sameSeedSynced,
            uniqueSounds: soundTags.size === 10,
            pitchVaried: hz1 !== hz2,
        };
    });
    assert.equal(combatStats.uniquePaths, 10, 'All 10 breeds must have distinct projectile flight trajectories');
    assert(
        combatStats.allTinted &&
            combatStats.laserOk &&
            combatStats.coilOk &&
            combatStats.mortarOk &&
            combatStats.accelOk &&
            combatStats.lit &&
            combatStats.lowFpsHit &&
            combatStats.burstVariety &&
            combatStats.sameSeedSynced &&
            combatStats.uniqueSounds &&
            combatStats.pitchVaried,
    );

    // 6. Wingbeat-stepped turbo thrust, upstroke speed retention, turn radius & swept ring passage
    const flightStats = await page.evaluate(() => {
        const g = game;
        g.dragon.setBreed(0);
        g.applyCustomization();
        g.locomotionMode = 'flying';
        g.dragon.group.position.set(0, 260, 0);
        g.pitch = g.targetPitch = g.roll = g.targetRoll = 0;
        g.stamina = 100;
        g.speed = g.cruiseSpeed;
        g.keys['Space'] = true;

        // Downstroke centered around flapPhase = PI (-cos(PI) = 1)
        g.dragon.flapPhase = Math.PI - 0.55;
        const v0 = g.speed;
        for (let i = 0; i < 6; i++) g.updatePhysics(0.016);
        const downstrokeGain = g.speed - v0;

        // Upstroke centered around flapPhase = 0 (-cos(0) = -1 -> push = 0)
        g.dragon.flapPhase = -0.45;
        const vUpStart = g.speed;
        for (let i = 0; i < 5; i++) g.updatePhysics(0.016);
        const upstrokeDrop = vUpStart - g.speed;
        g.keys['Space'] = false;

        // Turn radius comparison: agile Yıldırım (2) vs heavy Obsidyen (5)
        const measureTurn = (id) => {
            g.dragonColors.type = id;
            g.applyCustomization();
            g.locomotionMode = 'flying';
            g.dragon.group.position.set(0, 280, 0);
            g.yaw = 0;
            g.roll = 0;
            g.pitch = 0;
            g.speed = g.cruiseSpeed;
            g.keys['KeyA'] = true;
            for (let i = 0; i < 30; i++) g.updatePhysics(0.02);
            g.keys['KeyA'] = false;
            return g.speed / Math.max(0.01, g.yaw / 0.6);
        };
        const rSmall = measureTurn(2);
        const rGiant = measureTurn(5);

        // High-speed, low-FPS (240 m/s * 0.09s = 21.6m per frame) swept ring passage
        const fastRing = { mesh: new THREE.Group(), radius: 10.5, collected: false };
        fastRing.mesh.position.set(0, 300, -11);
        g.terrain.rings.push(fastRing);
        g.locomotionMode = 'flying';
        g.yaw = g.pitch = g.roll = 0;
        g.dragon.group.position.set(0, 300, 0);
        g._prevDragonPos.set(0, 300, 0);
        g.dragon.group.position.set(0, 300, -22);
        g.checkRingCollection();
        g.terrain.rings.pop();

        return { downstrokeGain, upstrokeDrop, rSmall, rGiant, sweptRingCollected: fastRing.collected };
    });
    assert(flightStats.downstrokeGain > 8, 'Turbo downstroke must step speed upward');
    assert(flightStats.upstrokeDrop >= 0 && flightStats.upstrokeDrop < 0.5, 'Upstroke must preserve gained speed');
    assert(flightStats.rSmall < flightStats.rGiant, 'Smaller agile dragon must turn tighter than giant dragon');
    assert(flightStats.sweptRingCollected, 'High-speed ring passage must not tunnel on low FPS');

    // 7. Forest LOD ratio, near/far tree destruction, region streaming & memory stability
    const worldStats = await page.evaluate(() => {
        const g = game,
            t = g.terrain;
        const nearTris = t.forest.shapes[0].index.count / 3;
        const farTris = t.forest.farShapes[0].index.count / 3;

        // Pick one near tree (<185m) and one far LOD tree (>220m) and destroy both
        let nearTree = null,
            farTree = null;
        for (const chunk of t.chunks.values()) {
            for (const tr of chunk.trees) {
                if (tr.userData.destroyed) continue;
                const d = Math.hypot(tr.position.x, tr.position.z);
                if (!nearTree && d < 175) nearTree = tr;
                if (!farTree && d > 240 && d < 900) farTree = tr;
            }
        }
        const countInstances = () =>
            t.batches.reduce((sum, pair) => sum + pair[0].count + pair[1].count, 0);
        t.treeDirty = true;
        t.refreshForest(0, 0);
        const beforeInstances = countInstances();
        if (nearTree) t.destroyTree(nearTree, nearTree.position, 0xff5500);
        if (farTree) t.destroyTree(farTree, farTree.position, 0xff5500);
        t.refreshForest(0, 0);
        const afterInstances = countInstances();

        // Stream across regions and return, checking geometry count stability
        t.warmup(2000, -2000);
        for (let i = 0; i < 12; i++) t.update(2000, -2000, 0.016);
        const midGeos = g.renderer.info.memory.geometries;
        t.warmup(0, 0);
        for (let i = 0; i < 12; i++) t.update(0, 0, 0.016);
        const endGeos = g.renderer.info.memory.geometries;

        return {
            lodRatio: farTris / nearTris,
            allCastShadow: t.batches.every((pair) => pair[0].castShadow && pair[1].castShadow),
            wideShadowFrustum: g.sunLight.castShadow && g.sunLight.shadow.camera.right >= 200,
            removedBoth: beforeInstances - afterInstances === (nearTree ? 1 : 0) + (farTree ? 1 : 0),
            chunkCount: t.chunks.size,
            geoDelta: Math.abs(endGeos - midGeos),
        };
    });
    assert(worldStats.lodRatio < 0.2, 'Far tree LOD geometry must use <20% triangles of near geometry');
    assert(worldStats.allCastShadow && worldStats.wideShadowFrustum, 'Forest trees must cast shadows across wide shadow frustum');
    assert(worldStats.removedBoth, 'Both near and far LOD trees must break cleanly');
    assert.equal(worldStats.chunkCount, 49);
    assert(worldStats.geoDelta <= 10, 'Chunk region transitions must dispose pruned geometries cleanly');

    // 7b. Minimal low-altitude water wake: zero at high altitude, active V-wake + trail when skimming water
    const wakeCheck = await page.evaluate(() => {
        const g = game,
            w = g.weather;
        g.isMenuStudio = false;
        g.locomotionMode = 'flying';
        g.speed = 82;
        g.yaw = 0;
        // High over fjord water (z = -180, seaLevel = 18)
        g.dragon.group.position.set(0, 68, -180);
        for (let i = 0; i < 20; i++) w.update(0.05);
        const highSkim = w.uniforms.wakeMeta.value.x;

        // Skimming 2.6 m above water surface
        for (const dp of g.dustParticles) dp.mesh.visible = false;
        g.dragon.group.position.set(0, w.sea + 2.6, -180);
        for (let i = 0; i < 16; i++) {
            g.dragon.group.position.z -= 4;
            w.update(0.05);
        }
        const lowSkim = w.uniforms.wakeMeta.value.x;
        const activeTrailNodes = w.uniforms.wakeTrail.value.filter((v) => v.w > 0.05).length;
        return { highSkim, lowSkim, activeTrailNodes };
    });
    assert(wakeCheck.highSkim < 0.005, 'High-altitude flight must leave water undisturbed');
    assert(wakeCheck.lowSkim > 0.5 && wakeCheck.activeTrailNodes >= 3, 'Low skimming must generate subtle water wake & trail');

    // 7c. Low-water skimming stability: zero pitch/camera oscillation, zero wing underwater clipping, 60Hz reflection sync
    const skimStability = await page.evaluate(() => {
        const g = game;
        g.dragonColors.type = 0;
        g.applyCustomization();
        g.locomotionMode = 'flying';
        g.dragon.fold = 0;
        g.yaw = 0;
        g.roll = g.targetRoll = 0;
        g.pitch = -0.32;
        g.targetPitch = -0.32;
        g.speed = 155;
        g.stamina = 100;
        g.dragon.group.position.set(0, g.terrain.seaLevel + 5.5, -150);
        g.camera.position.set(0, g.terrain.seaLevel + 11, -126);
        g.cameraTarget.set(0, g.terrain.seaLevel + 5, -172);
        g.keys['KeyS'] = true;
        g.keys['Space'] = true;

        const ys = [],
            pitches = [],
            camYs = [];
        let minWingWorldY = Infinity;
        let reflUpdates = 0;
        const origSetTarget = g.renderer.setRenderTarget.bind(g.renderer);
        g.renderer.setRenderTarget = (rt) => {
            if (rt === g.weather.reflection) reflUpdates++;
            return origSetTarget(rt);
        };

        const tmpV = new THREE.Vector3();
        try {
            for (let i = 0; i < 90; i++) {
                g.stamina = 100;
                g.updatePhysics(1 / 60);
                g.updateCamera(1 / 60);
                g.updateCrosshair(1 / 60);
                g.weather.update(1 / 60);
                g.weather.render();
                if (i >= 45) {
                    ys.push(g.dragon.group.position.y);
                    pitches.push(g.pitch);
                    camYs.push(g.camera.position.y);
                    g.dragon.group.updateMatrixWorld(true);
                    g.dragon.rig.traverse((o) => {
                        if (o.isMesh && o.geometry?.attributes?.position) {
                            const arr = o.geometry.attributes.position;
                            for (let k = 0; k < arr.count; k += 7) {
                                tmpV.fromBufferAttribute(arr, k).applyMatrix4(o.matrixWorld);
                                if (tmpV.y < minWingWorldY) minWingWorldY = tmpV.y;
                            }
                        }
                    });
                }
            }
        } finally {
            g.renderer.setRenderTarget = origSetTarget;
            g.keys['KeyS'] = false;
            g.keys['Space'] = false;
        }

        const maxSecondDiff = (arr) => {
            let m = 0;
            for (let i = 1; i < arr.length - 1; i++) {
                m = Math.max(m, Math.abs(arr[i + 1] - 2 * arr[i] + arr[i - 1]));
            }
            return m;
        };
        return {
            reflUpdates,
            minWingAboveSea: minWingWorldY - g.terrain.seaLevel,
            pitchJitter: maxSecondDiff(pitches),
            dragonYJitter: maxSecondDiff(ys),
            camYJitter: maxSecondDiff(camYs),
        };
    });
    assert.equal(skimStability.reflUpdates, 90, 'Low flight over water must update planar reflection every single frame');
    assert(skimStability.minWingAboveSea > 0.05, 'Dragon wings must skim cleanly above water without clipping underwater');
    assert(skimStability.pitchJitter < 0.008 && skimStability.dragonYJitter < 0.025 && skimStability.camYJitter < 0.02, 'Low water skimming must be completely free of pitch/camera oscillation');

    await page.close();

    // 8. Mobile touch viewport
    const phone = await open({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
    await phone.fill('#rider-name-input', 'Mobil');
    await phone.selectOption('#breed', '9');
    await phone.tap('#start-btn');
    await phone.tap('#ultimate', { timeout: 4000 });
    await phone.waitForFunction(() => game.locomotionMode === 'flying' && game.ultimate.id === 9, null, { timeout: 4000 });
    assert.deepEqual(errors, []);
    console.log('Desktop, optimization, physics, shots, 10 ultimates, and mobile passed');
} finally {
    await browser.close();
}
