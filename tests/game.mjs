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
    for (const light of ['night', 'dawn', 'noon', 'dusk', 'auto']) {
        await page.selectOption('#light', light);
        await page.waitForFunction((mode) => game.weather.mode.value === mode && game.weather.frame > 2, light);
        await page.waitForTimeout(170);
        console.log(light, await page.evaluate(() => game.weather.uniforms.sun.value.y));
    }
    for (let i = 0; i < 10; i++) {
        await page.selectOption('#breed', String(i));
        await page.waitForTimeout(80);
        const state = await page.evaluate(() => {
            const d = game.dragon;
            d.group.updateMatrixWorld(true);
            let finite = true;
            d.group.traverse((obj) => {
                if (!obj.matrixWorld.elements.every(Number.isFinite)) finite = false;
            });
            return [d.breed.id, finite, d.rider.group.parent === d.rig];
        });
        assert.deepEqual(state, [i, true, true]);
    }
    await page.selectOption('#breed', '0');
    await page.click('#start-btn');
    await page.keyboard.press('q');
    assert(await page.evaluate(() => game.ultimate.cooldown > 0));
    await page.keyboard.press('p');
    const frozen = await page.evaluate(() => game.ultimate.cooldown);
    await page.waitForTimeout(240);
    assert.equal(await page.evaluate(() => game.ultimate.cooldown), frozen);
    await page.click('#resume-btn');
    // Exercise every effect with a controlled initial state and advance the simulation clock.
    const results = await page.evaluate(() => {
        const g = game,
            u = g.ultimate,
            d = g.dragon,
            results = [];
        const count = () => g.fireballs.filter((f) => f.active).length;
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
            let effect = false;
            switch (id) {
                case 0:
                    effect = count() === 7;
                    break;
                case 1:
                    g.takeDamage(10);
                    effect = g.health === 20;
                    break;
                case 2:
                    effect = d.group.position.z === -160;
                    break;
                case 3:
                    u.update(8);
                    effect = g.health === 84;
                    break;
                case 4:
                    g.updatePhysics(0.04);
                    effect = g.isBoosting && g.stamina === 100;
                    break;
                case 5:
                    effect = count() === 5 && g.fireballs.filter((f) => f.active).every((f) => f.velocity.y < 0);
                    break;
                case 6:
                    effect = ring.collected;
                    g.terrain.rings.pop();
                    break;
                case 7:
                    effect = count() === 0 && g.stamina === 45;
                    break;
                case 8:
                    effect = count() === 12;
                    break;
                case 9:
                    u.update(1.6);
                    effect = d.group.position.y === 265;
                    break;
            }
            results.push([d.breed.name, ok, effect]);
            u.update(25);
        }
        return results;
    });
    console.table(results);
    assert(results.every(([, ok, effect]) => ok && effect));
    await page.close();
    const phone = await open({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
    await phone.fill('#rider-name-input', 'Mobil');
    await phone.selectOption('#breed', '9');
    await phone.tap('#start-btn');
    await phone.tap('#ultimate', { timeout: 4000 });
    await phone.waitForFunction(() => game.locomotionMode === 'flying' && game.ultimate.id === 9, null, { timeout: 4000 });
    assert.deepEqual(errors, []);
    console.log('Desktop and mobile passed');
} finally {
    await browser.close();
}
