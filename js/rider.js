class Rider {
    constructor({ name, gender } = {}) {
        this.name = name;
        this.gender = gender;
        this.group = new THREE.Group();
        this.clock = 0;
        this._mountGirth = 1;
        this._mountScale = 1;
        this.build();
    }
    build() {
        const { node, oval, paint, sweep, cloth } = Rig;
        const leather = paint(0x412321),
            brass = paint(0xe3ac54, 0.52, 0.29),
            dark = paint(0x101822);
        const armor = (this.armor = paint(0x263948, 0.44, 0.32)),
            fabric = (this.fabric = paint(0xad3220));
        fabric.side = THREE.DoubleSide;
        const w = this.gender === 'female' ? 0.88 : 1;
        this.saddle = oval(this.group, leather, 0, 0.05, 0, 0.91, 0.22, 1.12);
        const chest = (this.chest = node(this.group, 0, 0.21, 0));
        sweep(chest, armor, [
            [0, 0, 0, 0.39, 0.32],
            [0, 0.41, 0, 0.34, 0.27],
            [0, 0.87, -0.04, 0.49 * w, 0.33],
            [0, 1.1, -0.05, 0.32, 0.24],
        ]);
        oval(chest, brass, 0, 0.32, 0, 0.4, 0.075, 0.32);
        oval(chest, fabric, 0, 1.08, 0, 0.47, 0.17, 0.4);
        const head = (this.head = node(chest, 0, 1.12, -0.07));
        // Closed sallet, brow band, nasal guard and swept horsehair plume.
        oval(head, dark, 0, 0.31, 0, 0.337, 0.38, 0.35);
        oval(head, armor, 0, 0.48, 0.03, 0.382, 0.33, 0.405);
        oval(head, brass, 0, 0.43, -0.015, 0.4, 0.046, 0.43);
        sweep(head, brass, [
            [0, 0.52, -0.37, 0.052],
            [0, 0.34, -0.4, 0.048],
            [0, 0.16, -0.35, 0.012],
        ]);
        sweep(head, fabric, [
            [0, 0.74, 0, 0.09],
            [0, 0.96, 0.22, 0.105, 0.14],
            [0, 0.86, 0.56, 0.077],
            [0, 0.52, 0.82, 0.003],
        ]);
        this.legs = [];
        for (const s of [-1, 1]) {
            oval(head, armor, s * 0.23, 0.22, -0.17, 0.14, 0.21, 0.2);
            oval(head, brass, s * 0.35, 0.35, 0, 0.04, 0.112, 0.114);
            const x = s * w;
            sweep(chest, leather, [
                [0.43 * x, 0.91, 0, 0.18],
                [0.67 * x, 0.47, -0.14, 0.146],
                [0.43 * x, 0.47, -0.84, 0.102],
            ]);
            oval(chest, brass, 0.516 * x, 0.94, 0, 0.272, 0.176, 0.35);
            oval(chest, armor, 0.516 * x, 0.99, 0, 0.265, 0.179, 0.34);
            oval(chest, leather, 0.43 * x, 0.47, -0.88, 0.13, 0.125, 0.16);
            sweep(
                chest,
                leather,
                [
                    [0.43 * x, 0.46, -0.86, 0.023],
                    [0.69 * s, 0.18, -1.31, 0.021],
                    [0.74 * s, 0.69, -2.7, 0.024],
                ],
                6,
            );
            const leg = node(this.group, 0.26 * s, 0.26, 0.04);
            sweep(leg, leather, [
                [0, 0, 0, 0.24],
                [0.59 * s, -0.18, -0.51, 0.21],
                [0.84 * s, -0.55, -0.65, 0.19],
            ]);
            sweep(leg, armor, [
                [0.84 * s, -0.51, -0.65, 0.2],
                [1.1 * s, -0.88, -0.3, 0.16],
                [1.2 * s, -1.21, -0.19, 0.13],
            ]);
            oval(leg, leather, 1.2 * s, -1.23, -0.33, 0.16, 0.15, 0.28);
            this.legs.push({ node: leg, s });
        }
        this.cape = cloth(chest, fabric, 12, 14);
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 88;
        this.ctx = canvas.getContext('2d');
        const sprite = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthWrite: false });
        this.nameSprite = new THREE.Sprite(sprite);
        this.nameSprite.position.y = 3.5;
        this.nameSprite.scale.set(5, 0.86, 1);
        this.group.add(this.nameSprite);
        this.setName(this.name);
        this.fitMount(this._mountGirth, this._mountScale);
        this.update(0, 0, 0, 0, 0, 1);
    }
    // Adapt saddle width and rider leg splay so boots rest cleanly on tiny (0.64x) and giant (1.52x) flanks.
    fitMount(girth = 1, riderScale = 1) {
        this._mountGirth = girth;
        this._mountScale = riderScale;
        if (!this.saddle || !this.legs) return;
        const flankInRider = (1.34 * girth) / Math.max(0.4, riderScale);
        this.saddle.scale.set(THREE.MathUtils.clamp(flankInRider * 0.72, 0.64, 1.48), 0.22, 1.12);
        const hipX = THREE.MathUtils.clamp(flankInRider * 0.21, 0.22, 0.46);
        // Solve leg abduction angle around Z so the boot touches the mount's ribcage without clipping or floating.
        const desiredOffset = THREE.MathUtils.clamp(flankInRider + 0.12 - hipX, 0.56, 1.72);
        const splay = THREE.MathUtils.clamp((desiredOffset - 1.2) / 1.18, -0.48, 0.52);
        for (const { node: leg, s } of this.legs) {
            leg.position.x = hipX * s;
            leg.rotation.z = s * splay;
        }
    }
    setName(name) {
        this.name = name;
        const c = this.ctx;
        c.fillStyle = '#153232e6';
        c.fillRect(0, 0, 512, 88);
        c.fillStyle = '#fff3d9';
        c.font = 'bold 42px system-ui';
        c.textAlign = 'center';
        c.fillText(name || 'Süvari', 256, 59, 482);
        this.nameSprite.material.map.needsUpdate = true;
    }
    setCustomization({ gender, armorColor, capeColor, name }) {
        if (gender && this.gender !== gender) {
            this.gender = gender;
            Rig.dispose(this.group);
            this.build();
        }
        if (name && name !== this.name) this.setName(name);
        if (armorColor != null) this.armor.color.setHex(armorColor);
        if (capeColor != null) this.fabric.color.setHex(capeColor);
    }
    update(dt, speed, stroke, pitch, roll, ground) {
        const t = (this.clock += dt * (3 + Math.max(0, speed) * 6));
        const slip = (1 - ground) * Math.min(1, 0.6 + speed * 0.4);
        this.chest.rotation.set(-0.12 - slip * 0.38 + stroke * 0.035, 0, -roll * 0.27);
        this.head.rotation.set(0.09 + slip * 0.26 - pitch * 0.28, Math.sin(t * 0.37) * 0.11 * ground, roll * 0.14);
        this.cape((u, v) => {
            const x = 2 * u - 1,
                wave = Math.sin(t - v * 6 + x * 0.8);
            return [
                x * (0.34 + 0.43 * v) + v * v * (roll * 0.41 + 0.14 * wave),
                1.06 - v * (0.98 - 0.6 * slip) + v * (0.083 * Math.cos(12 * u) + 0.16 * wave),
                0.28 + v * (1.87 + slip + 0.26 * Math.abs(x)),
            ];
        });
    }
}
