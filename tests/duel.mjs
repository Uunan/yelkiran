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
    assert.equal(await b.evaluate(() => game.health), 75);
    assert.deepEqual(errors, []);
    console.log('Two breeds synchronized. Shielded hit 0, unshielded hit 25.');
} finally {
    await browser.close();
}
