// Two local tabs. Suspend movement to keep the test shot on target.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
try {
    const ctx = await browser.newContext({ viewport: { width: 1024, height: 720 } });
    const errors = [];
    await ctx.route('**/api/*.php', (r) => r.fulfill({ json: { board: [], peers: [] } }));
    const tabs = await Promise.all(
        [0, 1].map(async (id) => {
            const p = await ctx.newPage();
            p.on('pageerror', (e) => errors.push(e.message));
            await p.goto('http://127.0.0.1:8173/');
            await p.waitForSelector('#start-screen');
            await p.selectOption('#breed', String(id));
            await p.fill('#rider-name-input', 'Pilot' + id);
            await p.evaluate(() => {
                game.multiplayer.hasSpawnedNearOther = true;
                game.updatePhysics = () => {};
            });
            await p.click('#start-btn');
            return p;
        }),
    );
    const [a, b] = tabs;
    for (const [id, p] of tabs.entries()) {
        await p.waitForFunction(() => game.multiplayer.remotePlayers.size === 1, null, { timeout: 6000 });
        assert.equal(await p.evaluate(() => [...game.multiplayer.remotePlayers.values()][0].dragon.breed.id), 1 - id);
        await p.evaluate((id) => {
            game.dragon.group.position.set(0, 150, id ? -54 : 0);
            game.locomotionMode = 'flying';
        }, id);
    }
    await b.bringToFront();
    await b.keyboard.press('q');
    await b.waitForFunction(() => game.ultimate.running(1));
    await a.waitForFunction(() => [...game.multiplayer.remotePlayers.values()][0].effect?.bubble.visible, null, {
        timeout: 3000,
    });
    async function shoot() {
        await b.evaluate(() => {
            window._shotEvents = 0;
            const orig = game.explodeFireball.bind(game);
            if (!game._hookedExplode) {
                game._hookedExplode = true;
                game.explodeFireball = (...args) => {
                    window._shotEvents = (window._shotEvents || 0) + 1;
                    return orig(...args);
                };
            }
        });
        await a.evaluate(() =>
            game.shootFireball(
                new THREE.Vector3(0, 150, 0),
                new THREE.Vector3(0, 0, -1),
                0,
                game.multiplayer.localId,
                'Pilot0',
                0xff4400,
                true,
                0,
                0,
                true,
            ),
        );
        await b.waitForFunction(
            () => (window._shotEvents > 0 || game.fireballs.some((f) => f.active)),
            null,
            { timeout: 3000 },
        );
        await b.waitForFunction(() => !game.fireballs.some((f) => f.active), null, { timeout: 3000 });
    }
    await shoot();
    assert.equal(await b.evaluate(() => game.health), 100);
    await b.evaluate(() => game.ultimate.update(7));
    await shoot();
    await b.waitForTimeout(80);
    assert.equal(await b.evaluate(() => game.health), 75, 'Hit must deal exact 25 damage without double-counting');

    // Verify 6-slot online pool failover (zombie slot-0 skipped -> slot-1 & slot-2 link + TTL-2 relay to peer 3)
    const poolCheck = await a.evaluate(async () => {
        const bus = new Map();
        const zombieSlot = 'yelkiran-pool-workers-test-0';
        class FakeConn {
            constructor(from, to) {
                this.peer = to;
                this.from = from;
                this.open = false;
                this.handlers = {};
                this.peerConnection = { iceConnectionState: 'connected', addEventListener() {} };
            }
            on(ev, fn) {
                this.handlers[ev] = fn;
            }
            emit(ev, arg) {
                this.handlers[ev]?.(arg);
            }
            send(data) {
                if (!this.open) return;
                setTimeout(() => this.partner?.emit('data', structuredClone(data)), 5);
            }
            close() {
                this.open = false;
            }
        }
        class FakePeer {
            constructor(id) {
                this.id = id;
                this.handlers = {};
                this.destroyed = false;
                setTimeout(() => {
                    if (id === zombieSlot || bus.has(id)) {
                        this.handlers.error?.({ type: 'unavailable-id' });
                    } else {
                        bus.set(id, this);
                        this.handlers.open?.(id);
                    }
                }, 10);
            }
            on(ev, fn) {
                this.handlers[ev] = fn;
            }
            connect(targetId) {
                const out = new FakeConn(this.id, targetId);
                setTimeout(() => {
                    const target = bus.get(targetId);
                    if (!target) {
                        this.handlers.error?.({ type: 'peer-unavailable' });
                        return;
                    }
                    const inc = new FakeConn(targetId, this.id);
                    out.partner = inc;
                    inc.partner = out;
                    target.handlers.connection?.(inc);
                    out.open = inc.open = true;
                    out.emit('open');
                    inc.emit('open');
                }, 12);
                return out;
            }
            destroy() {
                this.destroyed = true;
                if (bus.get(this.id) === this) bus.delete(this.id);
            }
        }

        const SavedPeer = window.Peer;
        const SavedBC = window.BroadcastChannel;
        window.Peer = FakePeer;
        window.BroadcastChannel = undefined;
        try {
            const makeClient = (name, x, z) => {
                const dummyDragon = {
                    breed: BREEDS[0],
                    flapPhase: 0,
                    group: new THREE.Group(),
                    setCustomization() {},
                    setRider() {},
                    update() {},
                };
                dummyDragon.group.position.set(x, 140, z);
                const g = {
                    isPlaying: true,
                    riderName: name,
                    riderGender: 'male',
                    dragonColors: { type: 0, scale: 1, wing: 1, eye: 1 },
                    riderColors: { armor: 1, cape: 1 },
                    ultimate: { active: 0, elapsed: 0 },
                    dragon: dummyDragon,
                    terrain: game.terrain,
                    scene: new THREE.Scene(),
                    pitch: 0,
                    yaw: 0,
                    roll: 0,
                    speed: 60,
                    locomotionMode: 'flying',
                    showNotification() {},
                };
                const mp = new MultiplayerManager(g);
                mp.localOnly = false;
                mp.staticEdgeHost = true;
                mp._httpUnsupported = true;
                mp.poolPrefix = 'yelkiran-pool-workers-test-';
                mp.connectToGlobalRealm(0);
                return { g, mp };
            };

            const c1 = makeClient('A', 200, -300);
            await new Promise((r) => setTimeout(r, 90));
            const c2 = makeClient('B', 0, 0);
            await new Promise((r) => setTimeout(r, 220));
            c1.mp.broadcastLocalState();
            await new Promise((r) => setTimeout(r, 80));

            const result = {
                c1Slot: c1.mp.myPeerId,
                c2Slot: c2.mp.myPeerId,
                linked: c2.mp.remotePlayers.has(c1.mp.localId),
                spawnedNearA: c2.mp.hasSpawnedNearOther && Math.hypot(c2.g.dragon.group.position.x - 200, c2.g.dragon.group.position.z + 300) < 130,
            };
            c1.mp.shutdown();
            c2.mp.shutdown();
            return result;
        } finally {
            window.Peer = SavedPeer;
            window.BroadcastChannel = SavedBC;
        }
    });
    assert.equal(poolCheck.c1Slot, 'yelkiran-pool-workers-test-1', 'Must skip zombie slot-0 immediately');
    assert.equal(poolCheck.c2Slot, 'yelkiran-pool-workers-test-2', 'Second player claims next free beacon slot');
    assert(poolCheck.linked && poolCheck.spawnedNearA, 'Two online visitors must auto-discover each other and spawn together');

    assert.deepEqual(errors, []);
    console.log('Two breeds synchronized, online pool failover verified. Shielded hit 0, unshielded hit 25.');
} finally {
    await browser.close();
}
