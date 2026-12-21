// Each breed has its own horn profile, wingspan, girth and tail length.
const BREEDS = [
    ['Köz', 'Alev yelpazesi', 'Yedi ateş topunu yay şeklinde fırlatır.', 0xb23520, 0x551429, 0xffad42, 1, 1, 10],
    ['Kırağı', 'Buz fanusu', '6 saniye boyunca hasarı engeller.', 0x4c92bb, 0x214972, 0x93ffff, 1.08, 0.94, 11],
    ['Yıldırım', 'Şimşek adımı', 'Önündeki 160 metreyi tek hamlede aşar.', 0x49409a, 0x241b46, 0xffdc51, 1.18, 0.8, 12],
    ['Filiz', 'Can çiçeği', '8 saniyede 64 can yeniler.', 0x357452, 0x14392c, 0xb6ff64, 0.96, 1.04, 11],
    ['Bora', 'Kasırga', '5 saniye boyunca sınırsız turbo verir.', 0x237e8c, 0x1b445d, 0x69f5ff, 1.23, 0.85, 9],
    ['Obsidyen', 'Taş yağmuru', 'Önüne beş göktaşı düşürür.', 0x353347, 0x1a1828, 0xff6242, 0.86, 1.19, 8],
    [
        'Şafak',
        'Işık çekimi',
        '8 saniye boyunca 85 m içindeki halkaları toplar.',
        0xd08c34,
        0x964122,
        0xfff5a2,
        1.06,
        0.96,
        10,
    ],
    [
        'Girdap',
        'Gelgit',
        'Yakındaki düşman atışlarını söndürüp enerji kazanır.',
        0x156688,
        0x153153,
        0x56dfed,
        1.12,
        0.91,
        14,
    ],
    ['Diken', 'Diken çemberi', 'Çevresine 12 ateş topu saçar.', 0x70244d, 0x361830, 0xf67ebe, 0.93, 1.08, 12],
    ['Ayaz', 'Ay sıçrayışı', 'Havalanır ve 80 metre yükselir.', 0xa8b0d8, 0x4d447c, 0xe5cbff, 1.16, 0.87, 13],
].map(([name, ultimate, description, scale, wing, eye, span, girth, length], id) => ({
    id,
    name,
    ultimate,
    description,
    scale,
    wing,
    eye,
    span,
    girth,
    length,
}));

// Relative body length, level boost speed (m/s), handling, neck length, head profile, attack name, flame tint, flight path style.
const FORMS=[
    ['Orta',1,140,1,1,1,'Kor kuyruğu',0xff641e,'kıvrımlı alev'],
    ['İri',1.24,126,.86,1.14,.96,'Buz mızrağı',0x65ddff,'düz buz hattı'],
    ['Minik',.64,185,1.47,.8,.81,'Çatal şimşek',0x9f78ff,'zikzak şimşek'],
    ['Küçük',.82,160,1.22,1.32,.86,'Yaprak oku',0x8ad938,'sekiz çizen ok'],
    ['Hafif',.73,174,1.36,.89,1.13,'Rüzgâr burgusu',0x43efff,'dolanan burgu'],
    ['Dev',1.52,109,.69,.68,1.23,'Lav çekirdeği',0xff3c0b,'ağır havan yayı'],
    ['Heybetli',1.16,132,.93,1.18,1.05,'Güneş çarkı',0xffb617,'güneş lazeri'],
    ['Uzun',1.10,135,.96,1.49,.76,'Çift akıntı',0x238aff,'dalgalı sarmal'],
    ['Çevik',.91,151,1.12,.74,1.17,'Dikenli ok',0xff3586,'ivmeli kamçı'],
    ['Büyük',1.33,118,.78,1.22,.91,'Ay hilali',0xc0acff,'hilal yayı']
];
BREEDS.forEach((b,i)=>{
    const [frame,size,topSpeed,agility,neck,head,shot,flame,motion]=FORMS[i];
    Object.assign(b,{frame,size,topSpeed,agility,neck,head,shot,flame,motion});
});

class Dragon {
    constructor(type = 0) {
        this.group = new THREE.Group();
        this.group.userData.dragon = this;
        this.rig = Rig.node(this.group);
        this.time = this.flapPhase = this.stride = this.hit = this.roar = 0;
        this.dashTime = this.dashDuration = this.dashDist = 0;
        this.leapTime = this.leapDuration = 0;
        this.fold = 1;

        this.setBreed(type);
    }

    triggerDash(distance = 30, duration = 0.44) {
        this.dashDist = distance;
        this.dashDuration = duration;
        this.dashTime = 0.0001;
        if (this.rig && this.breed) {
            this.rig.position.z = distance / Math.max(0.5, this.breed.size);
        }
    }

    triggerLeap(duration = 1.6) {
        this.leapDuration = duration;
        this.leapTime = 0.0001;
    }

    setBreed(id) {
        const b = BREEDS[id] || BREEDS[0];
        if (this.breed === b) return;
        if (this.rider) this.rig.remove(this.rider.group);
        Rig.dispose(this.rig);
        this.breed = b;
        this.rig.scale.setScalar(b.size);
        this.hitRadiusSq=Math.pow(8*Math.sqrt(b.size),2);
        const { node, oval, sweep, paint } = Rig;
        const skin = (this.skin = paint(b.scale, 0.18, 0.43));
        const shield = (this.shield = paint(b.wing, 0.36, 0.33));
        const sail = (this.sail = paint(b.wing, 0.09, 0.64));
        sail.side = THREE.DoubleSide;
        const glow = (this.glow = new THREE.MeshBasicMaterial({ color: b.eye }));
        const ivory = (this.ivory = paint(0xf0d29a, 0.19)),
            horn = (this.horn = paint(0x302233, 0.36, 0.36));
        const dark = paint(0x100f1b);
        const torso = this.rig,
            g = b.girth;
        sweep(
            torso,
            skin,
            [
                [0, 0.15, -2.9, 0.83, 0.91],
                [0, 0.01, -1.64, 1.56 * g, 1.34],
                [0, 0, -0.6, 1.52 * g, 1.23],
                [0, 0.05, 0.57, 1.26 * g, 1.04],
                [0, -0.06, 1.71, 1.36 * g, 1.11],
                [0, 0, 2.86, 0.83, 0.77],
            ],
            18,
        );
        for (let i = 0; i < 8; i++) {
            const z = i * 0.57 - 2.3;
            oval(torso, ivory, 0, -0.87 - 0.18 * Math.exp(-Math.pow(z + 1.6, 2)), z, g * (1.1 - 0.035 * i), 0.29, 0.48);
        }
        this.neck = node(torso, 0, 0.18, -1.97);
        sweep(
            this.neck,
            skin,
            [
                [0, 0, 0.35, 1.27],
                [0, 0.56, -1, 1.08],
                [0, 1.43, -1.9, 0.82],
                [0, 2.05, -2.52, 0.68],
                [0, 2.2, -3.32, 0.62],
            ],
            16,
        );
        sweep(this.neck, ivory, [
            [0, -0.86, 0.1, 0.68, 0.32],
            [0, -0.35, -1.46, 0.62, 0.25],
            [0, 0.93, -2.54, 0.42, 0.21],
            [0, 1.69, -3.29, 0.35, 0.16],
        ]);
        for (let i = 0; i < 6; i++) {
            const y = 1.09 + i * 0.3,
                z = -i * 0.45;
            sweep(this.neck, i % 2 ? horn : sail, [
                [0, y - 0.26, z, 0.17, 0.32],
                [0, y + 0.42, z + 0.34, 0.13, 0.2],
                [0, y + 0.72, z + 0.72, 0.006],
            ]);
        }
        // Paired overlapping throat scutes, with a different crest for each family.
        for (const s of [-1, 1]) {
            for (let i = 0; i < 5; i++) {
                const x = s * (1.02 - 0.094 * i),
                    y = 0.48 + i * 0.37,
                    z = -0.94 - i * 0.47;
                sweep(
                    this.neck,
                    shield,
                    [
                        [x * 0.85, y - 0.12, z - 0.35, 0.107, 0.07],
                        [x, y, z, 0.14, 0.23],
                        [x + s * 0.09, y + 0.29, z + 0.52, 0.007],
                    ],
                    7,
                );
            }
        }
        const h = (this.headGroup = node(this.neck, 0, 2.19, -3.07));
        this.neck.scale.set(1,Math.sqrt(b.neck),b.neck);
        h.scale.set(b.head,1/Math.sqrt(b.neck),1/(b.neck*b.head));
        sweep(
            h,
            skin,
            [
                [0, 0, 0.72, 0.52, 0.56],
                [0, 0.15, 0.07, 1, 0.92],
                [0, 0.15, -0.86, 0.93, 0.71],
                [0, 0.02, -1.54, 0.6, 0.4],
                [0, 0.04, -2.37, 0.65, 0.37],
                [0, -0.03, -2.73, 0.45, 0.22],
            ],
            16,
        );
        this.jaw = node(h, 0, -0.34, -0.43);
        sweep(this.jaw, ivory, [
            [0, 0, 0.22, 0.63, 0.32],
            [0, -0.13, -0.84, 0.58, 0.23],
            [0, -0.07, -1.86, 0.55, 0.17],
            [0, 0.04, -2.23, 0.35, 0.07],
        ]);
        this.mouthPoint = node(h, 0, -0.31, -2.8);
        this.mouthPoint.name = 'mouth';
        this.wings = [];
        this.legs = [];
        for (const s of [-1, 1]) {
            oval(h, dark, s * 0.855, 0.23, -0.93, 0.185, 0.26, 0.417).rotation.y = s * 0.42;
            oval(h, glow, s * 0.948, 0.24, -0.99, 0.145, 0.164, 0.322).rotation.y = s * 0.42;
            oval(h, dark, s * 1.072, 0.23, -1.01, 0.025, 0.14, 0.055);
            oval(h, dark, s * 0.36, 0.31, -2.45, 0.13, 0.056, 0.16);
            sweep(h, skin, [
                [s * 0.5, 0.38, -1.49, 0.07],
                [s * 0.91, 0.5, -0.88, 0.185],
                [s * 1.27, 0.69, 0.18, 0.016],
            ]);
            for (let i = 0; i < 4; i++) {
                const z = -2.32 + i * 0.37;
                sweep(
                    h,
                    ivory,
                    [
                        [s * 0.48, -0.18, z, 0.093],
                        [s * 0.5, -0.5 - 0.09 * (i % 2), z + 0.06, 0.003],
                    ],
                    6,
                );
            }
            this.crown(s);
            const cheek = oval(h, shield, s * 0.85, 0.02, -0.23, 0.175, 0.38, 0.64);
            cheek.rotation.x = -0.32;
            oval(h, ivory, s * 1.01, 0.07, -0.3, 0.045, 0.104, 0.12);
            oval(h, ivory, s * 1.048, 0.32, -1.17, 0.052, 0.039, 0.056);
            if (b.id === 7 || b.id === 4) {
                for (let j = 0; j < 3; j++)
                    sweep(h, sail, [
                        [s * 0.77, 0.1 - j * 0.16, -0.4, 0.14],
                        [s * 1.38, 0.21 - j * 0.3, 0.72, 0.22, 0.28],
                        [s * (1.46 + j * 0.21), 0.21 - j * 0.51, 1.85, 0.005],
                    ]);
            }
            if (b.id === 5 || b.id === 8) {
                sweep(h, horn, [
                    [s * 0.47, -0.34, -1.7, 0.18],
                    [s * 0.71, -0.17, -2.31, 0.13],
                    [s * 0.85, 0.44, -2.58, 0.002],
                ]);
                for (let i = 0; i < 3; i++)
                    sweep(torso, horn, [
                        [s * 1.38, 0.19, -1.37 + i, 0.32],
                        [s * 2.24, 0.57, -0.73 + i, 0.15],
                        [s * 2.55, 0.84, -0.07 + i, 0.003],
                    ]);
            }
            for (let i = 0; i < 4; i++) {
                oval(torso, skin, s * g * (1.26 - 0.05 * i), 0.25, -1.52 + i * 0.5, 0.35, 0.61, 0.63).rotation.x = 0.52;
            }
            this.wings.push(this.wing(s));
            for (const front of [true, false]) {
                const hip = node(torso, s * g * 1.06, -0.38, front ? -1.5 : 1.65);
                const bend = front ? 0.38 : -0.48;
                sweep(hip, skin, [
                    [0, 0.27, 0, 0.51],
                    [s * 0.16, -0.31, bend * 0.48, 0.46],
                    [s * 0.24, -0.84, bend, 0.26],
                ]);
                const knee = node(hip, s * 0.24, -0.84, bend);
                sweep(knee, skin, [
                    [0, 0.1, 0, 0.265],
                    [0, -0.37, -bend * 0.37, 0.22],
                    [0, -0.68, -bend, 0.155],
                ]);
                const foot = node(knee, 0, -0.68, -bend);
                oval(foot, skin, 0, -0.02, -0.14, 0.31, 0.18, 0.44);
                for (let i = -1; i <= 1; i++)
                    sweep(
                        foot,
                        horn,
                        [
                            [i * 0.16, 0, -0.28, 0.107],
                            [i * 0.2, 0, -0.53, 0.077],
                            [i * 0.24, -0.135, -0.75, 0.003],
                        ],
                        6,
                    );
                this.legs.push({ hip, knee, foot, front, s });
            }
        }
        this.tail = [];
        let pivot = torso;
        for (let i = 0; i < b.length; i++) {
            const k = 1 - i / b.length,
                r = 0.74 * k + 0.105;
            pivot = node(pivot, 0, 0, i ? 0.93 : 2.48);
            sweep(pivot, skin, [
                [0, 0, -0.14, r],
                [0, 0, 0.51, r - 0.026],
                [0, 0, 1.05, r - 0.74 / b.length],
            ]);
            sweep(
                pivot,
                i % 3 ? horn : glow,
                [
                    [0, r * 0.72, 0.11, 0.16 * k + 0.04, 0.23 * k + 0.04],
                    [0, r + 0.34 * k, 0.47, 0.082 * k],
                    [0, r + 0.6 * k, 0.85, 0.004],
                ],
                7,
            );
            const style = b.id;
            if (i > 1 && (style === 1 || style === 8 || style === 3 || style === 7)) {
                for (const s of [-1, 1]) {
                    const size = (style === 8 ? 1.4 : style === 1 ? 1.12 : 0.9) * k;
                    const fin = style === 7 || style === 3;
                    sweep(
                        pivot,
                        fin ? sail : style === 8 ? horn : ivory,
                        [
                            [s * r * 0.58, 0, 0, 0.14],
                            [s * (r + size * 0.46), size * 0.31, 0.57, fin ? 0.28 : 0.13, 0.12],
                            [s * (r + size), fin ? 0.03 : size * 0.7, 1.27, 0.005],
                        ],
                        7,
                    );
                }
            }
            if (style === 5 && i === b.length - 1) {
                oval(pivot, horn, 0, 0, 1.23, 0.86, 0.77, 1.09);
                for (let j = 0; j < 6; j++) {
                    const a = (j * Math.PI) / 3;
                    sweep(pivot, ivory, [
                        [0.66 * Math.cos(a), 0.66 * Math.sin(a), 1.12, 0.22],
                        [1.34 * Math.cos(a), 1.34 * Math.sin(a), 1.4, 0.003],
                    ]);
                }
            }
            if (style === 6 || style === 9) {
                const band = Rig.mesh(
                    pivot,
                    new THREE.TorusGeometry(r, 0.037, 5, 16),
                    style === 6 ? glow : ivory,
                    0,
                    0,
                    0.05,
                );
                band.scale.y = 0.99;
            }
            this.tail.push(pivot);
        }
        if (b.id !== 5)
            for (const s of [-1, 1])
                sweep(pivot, sail, [
                    [0, 0, 0.4, 0.135, 0.11],
                    [s * 0.54, 0, 1.29, 0.46, 0.09],
                    [s * (b.id === 7 ? 1.91 : 1), 0.09, 2.34, 0.005],
                ]);
        // Distinct silhouettes: ice plates, extra flight fins, leaf fans and a heavy carapace.
        for(const side of [-1,1]) {
            const n=[2,5,2,6,4,6,5,7,6,3][b.id];
            for(let j=0;j<n;j++){
                const k=j/n;
                if(b.id===5) oval(torso,shield,side*1.51,.31,-1.65+j*.64,.68,.83,.65);
                else if([3,4,6,9].includes(b.id)){
                    const leaf=oval(torso,j%2?skin:sail,side*(1.24+k*1.5),.65+k*.64,1+k*2,.54,.14,1.55);
                    leaf.rotation.set(-.36,side*(.33+k*.57),side*.4);
                } else sweep(torso,b.id===1?ivory:b.id===8?horn:shield,[[side*1,.48,1+k,.32],[side*(1.5+k),.82,1.5+k,.22],[side*(2+k),b.id===7?.2:1.9-k,2+k*2,.004]]);
            }
        }
        Rig.batch(this.rig);
        if (this.rider) this.setRider(this.rider);
        this.update(0, 0, false, 0, 0, false, 0, 'ground');
    }

    crown(s) {
        const h = this.headGroup,
            id = this.breed.id;
        const spike = (rows, mat = this.ivory) =>
            Rig.sweep(
                h,
                mat,
                rows.map(([x, y, z, r]) => [x * s, y, z, r]),
                8,
            );
        const base = [0.56, 0.57, 0.02, 0.285];
        const tip = (x, y, z) => [x, y, z, 0.005];
        switch (id) {
            case 0:
                spike([base, [1.12, 1.09, 1.09, 0.18], tip(1.21, 1.98, 2.03)]);
                break;
            case 1:
                for (let i = 0; i < 4; i++)
                    spike([base, tip(0.65 + i * 0.42, 2.52 - i * 0.41, 0.8 + i * 0.3)], i % 2 ? this.glow : this.ivory);
                break;
            case 2:
                spike([base, [1.36, 1.1, 0.97, 0.18], [0.95, 1.3, 1.12, 0.14], tip(1.85, 2.09, 2.13)], this.glow);
                break;
            case 3:
                spike([base, [1.08, 1.28, 0.6, 0.18], tip(1.7, 2.47, 0.91)]);
                for (let i = 0; i < 3; i++)
                    spike([
                        [0.89 + i * 0.21, 1 + i * 0.39, 0.4 + i * 0.18, 0.127],
                        tip(1.73 + i * 0.19, 1.47 + i * 0.49, 0.5),
                    ]);
                break;
            case 4:
                for (let i = 0; i < 3; i++)
                    spike(
                        [[0.81, 0.63 - i * 0.23, 0, 0.21], tip(1.32 + i * 0.34, 1.12 - i * 0.38, 3.24 - i * 0.71)],
                        i ? this.sail : this.ivory,
                    );
                break;
            case 5:
                spike(
                    [
                        base,
                        [1.21, 1, 0.43, 0.41],
                        [1.71, 0.46, 0.43, 0.34],
                        [1.68, -0.15, -0.36, 0.23],
                        tip(1.27, 0.34, -0.78),
                    ],
                    this.horn,
                );
                break;
            case 6:
                for (let i = 0; i < 5; i++)
                    spike([base, tip(0.24 + i * 0.42, 2.06 - 0.086 * i * i, 0.61)], i === 2 ? this.glow : this.ivory);
                break;
            case 7:
                spike([[0.75, 0.35, -1, 0.18], [1.82, 0.16, -1.72, 0.07], tip(2.93, 0.73, -0.17)]);
                spike([base, tip(1.02, 0.9, 2.18)], this.sail);
                break;
            case 8:
                for (let i = 0; i < 4; i++)
                    spike([[0.76, 0.48 - i * 0.2, 0, 0.235], tip(2.25 - i * 0.21, 1.52 - i * 0.69, 0.84)], this.horn);
                break;
            case 9:
                spike([base, [1.31, 1.21, 0.48, 0.21], [1.05, 1.94, 0.49, 0.15], tip(0.21, 2.43, 0.18)]);
                break;
        }
    }

    wing(s) {
        const { node, sweep, cloth } = Rig;
        const mount = node(this.rig, s * 1.02, 0.54, -1.34);
        mount.scale.x = s * this.breed.span;
        const root = node(mount);
        const wrist = node(root, 3.64, 0.46, -0.92);
        sweep(root, this.skin, [
            [0, 0, 0, 0.53],
            [1.62, 0.18, -0.25, 0.4],
            [3.64, 0.46, -0.92, 0.29],
        ]);
        sweep(wrist, this.ivory, [
            [0, 0, 0, 0.26],
            [0.14, 0.33, -0.42, 0.16],
            [0.1, 0.67, -0.8, 0.003],
        ]);
        const fingers = [
            [8.46, 0, 1.25],
            [7.04, -0.43, 4.73],
            [4.26, -0.69, 6.26],
            [1.18, -0.73, 6.16],
            [-1.66, -0.6, 4.84],
        ];
        const id = this.breed.id;
        // Narrow swept wings for speed, rounded fans for lift and scalloped fins for water.
        const depth = [1, 1.11, 0.68, 1.18, 0.75, 1.2, 1.05, 0.9, 0.85, 1.11][id];
        fingers.forEach((p, i) => {
            p[2] *= depth;
            if (id === 2 || id === 4) p[2] += Math.max(0, 3 - i) * 0.63;
            if (id === 3 || id === 6) p[0] += Math.sin((i * Math.PI) / 4) * 0.89;
            if (id === 8 || id === 1) p[1] += i % 2 ? 0.48 : -0.18;
        });
        const panels = [];
        fingers.forEach(([x, y, z], i) => {
            sweep(
                wrist,
                this.skin,
                [
                    [0, 0, 0, i ? 0.145 : 0.275],
                    [x * 0.54, y * 0.54 + 0.18, z * 0.54, i ? 0.086 : 0.17],
                    [x, y, z, 0.021],
                ],
                7,
            );
            const extension = [0.36, 1.07, 0.76, 0.31, 0.95, 0.37, 0.57, 0.48, 1.08, 0.47][id];
            sweep(
                wrist,
                id === 2 || id === 6 ? this.glow : this.ivory,
                [
                    [x * 0.97, y, z * 0.97, 0.07],
                    [x + x * 0.13 * extension, y + 0.19, z + z * 0.14 * extension, 0.005],
                ],
                6,
            );
            if (i) panels.push(cloth(wrist, this.sail, 8, 10));
        });
        const inner = cloth(root, this.sail, 6, 6);
        return (fold, beat, t, bank, dive, skimFlat = 0) => {
            root.rotation.set(
                0.07 * fold,
                -1.14 * fold - 0.32 * dive,
                fold * 0.68 + (1 - fold) * (0.13 + beat * 0.7 + s * bank * 0.21),
                'YXZ',
            );
            const rawWrist = Math.sin(t - 1.09);
            const wristWave = rawWrist < 0 ? rawWrist * (1 - 0.92 * skimFlat) : rawWrist;
            wrist.rotation.set(
                -0.06,
                -0.47 * fold - 0.18 * dive,
                -1.24 * fold + (1 - fold) * (0.42 * wristWave + 0.08 * skimFlat),
                'YXZ',
            );
            wrist.scale.set(1 - fold * 0.43, 1, 1 - fold * 0.58);
            const end = new THREE.Vector3(...fingers[4])
                .multiply(wrist.scale)
                .applyQuaternion(wrist.quaternion)
                .add(wrist.position);
            inner((u, v) => [
                3.64 * u + v * u * (end.x - 3.64),
                u * (0.46 + v * (end.y - 0.46)) - 0.35 * v * (1 - u),
                -0.92 * u + v * (u * (end.z + 0.92) + (1 - u) * 3.15),
            ]);
            panels.forEach((panel, i) => {
                const a = fingers[i],
                    b = fingers[i + 1];
                panel((u, v) => {
                    const arc = Math.sin(u * Math.PI),
                        f = v * (1 - (id === 8 ? 0.24 : id === 3 ? 0.035 : 0.105) * v * v * arc);
                    return [
                        (a[0] + u * (b[0] - a[0])) * f,
                        (a[1] + u * (b[1] - a[1])) * f + Math.sin(Math.PI * f) * (0.18 + arc * (0.33 + beat * 0.16)),
                        (a[2] + u * (b[2] - a[2])) * f,
                    ];
                });
            });
        };
    }
    setRider(rider) {
        this.rider = rider;
        this.rig.add(rider.group);
        const s = 1 / Math.pow(this.breed.size, 0.78);
        const lift = this.breed.id === 5 ? 0.14 : 0;
        rider.group.position.set(0, 1.12 + 0.06 * this.breed.girth + lift, 0.04);
        rider.group.scale.setScalar(s);
        rider.fitMount?.(this.breed.girth + lift * 1.1, s);
    }
    setCustomization({ type, scale, wing, eye }) {
        if (Number.isInteger(type) && BREEDS[type]) this.setBreed(type);
        if (scale != null) this.skin.color.setHex(scale);
        if (wing != null) {
            this.sail.color.setHex(wing);
            this.shield.color.setHex(wing);
        }
        if (eye != null) this.glow.color.setHex(eye);
    }
    flashHit() {
        this.hit = 0.26;
    }
    update(dt, speed, boost, bank, pitch, flap, progress, mode, walk = 0, terrain = null) {
        const { sin, cos, abs } = Math;
        const t = (this.time += dt),
            ground = mode === 'ground';
        if (terrain) this.terrain = terrain;

        // Advance forward-lunge (dash) and skyward-jump (leap) biomechanical phases.
        let dashTuck = 0,
            dashFlare = 0,
            dashZ = 0;
        if (this.dashTime > 0 && this.dashDuration > 0) {
            this.dashTime += dt;
            const p = this.dashTime / this.dashDuration;
            if (p >= 1) {
                this.dashTime = this.dashDuration = 0;
            } else {
                // First half: aerodynamic falcon tuck + supersonic streak into arrival point; second half: wide wing-brake flare.
                const streak = Math.max(0, 1 - p / 0.52);
                dashZ = (this.dashDist / Math.max(0.5, this.breed.size)) * Math.pow(streak, 2.8);
                dashTuck = p < 0.46 ? Math.sin((p / 0.46) * Math.PI * 0.85) : 0;
                dashFlare = p >= 0.38 ? Math.sin(((p - 0.38) / 0.62) * Math.PI) : 0;
            }
        }

        let leapThrust = 0,
            leapClimb = 0;
        if (this.leapTime > 0 && this.leapDuration > 0) {
            this.leapTime += dt;
            const p = this.leapTime / this.leapDuration;
            if (p >= 1) {
                this.leapTime = this.leapDuration = 0;
            } else {
                leapThrust = p < 0.24 ? Math.sin((p / 0.24) * Math.PI) : 0;
                leapClimb = Math.sin(Math.pow(p, 0.72) * Math.PI);
            }
        }

        this.fold = THREE.MathUtils.damp(this.fold, ground ? 1 : 0, 5.7, dt);
        const f = Math.min(1, Math.max(0, this.fold * (1 - leapClimb) + dashTuck * 0.34 - dashFlare * 0.25)),
            run = f * Math.min(1, abs(walk) / 8);
        this.stride += walk * dt * 1.04;
        const flapTempo = boost || leapClimb > 0.15 ? 13.2 : flap ? 5.6 : 1.65;
        this.flapPhase += dt * Math.sqrt(this.breed.agility) * flapTempo * (1 - dashTuck * 0.75);
        const targetPower = boost || flap || leapClimb > 0.1 || dashFlare > 0.1 || (!ground && f > 0.12) ? 1 : 0.16;
        this.power = THREE.MathUtils.damp(this.power ?? 0.16, targetPower, 5, dt);
        const power = this.power;
        let beat =
            sin(this.flapPhase) * power * (1 - dashTuck * 0.8) -
            1.15 * leapThrust -
            0.78 * dashFlare;

        // Surface-skimming wing clearance: shallow the downward stroke & wrist flex near water/ground so wingtips glide cleanly above the surface.
        let bankLimited = bank;
        let skimFlat = 0;
        const surfTerrain = terrain || this.terrain;
        if (!ground && surfTerrain) {
            const surfY = Math.max(surfTerrain.seaLevel, surfTerrain.getHeight(this.group.position.x, this.group.position.z));
            const localAlt = (this.group.position.y - surfY) / Math.max(0.5, this.breed.size);
            skimFlat = 1 - THREE.MathUtils.smoothstep(localAlt, 2.6, 7.5);
            if (skimFlat > 0.001) {
                const minBeat = THREE.MathUtils.lerp(-1.0, -0.02, skimFlat);
                if (beat < minBeat) beat = minBeat;
                const maxBank = THREE.MathUtils.lerp(1.2, 0.14, skimFlat);
                bankLimited = THREE.MathUtils.clamp(bank, -maxBank, maxBank);
            }
        }

        this.rig.position.z = dashZ;
        this.rig.position.y =
            0.027 * sin(t * 2.3) +
            abs(sin(this.stride)) * 0.074 * run -
            0.25 * beat * (1 - f) +
            0.35 * leapThrust;
        this.rig.rotation.x =
            0.025 * sin(2 * t) +
            beat * 0.045 * (1 - f) -
            0.14 * dashTuck +
            0.24 * dashFlare +
            0.44 * leapClimb;
        this.neck.rotation.set(
            0.042 * cos(t * 2.3) + 0.1 * f - 0.13 * beat * (1 - f) - 0.18 * dashTuck + 0.22 * leapClimb,
            0.145 * f * sin(t * 0.89) - bank * 0.22,
            bank * 0.12,
        );
        this.headGroup.rotation.set(
            -this.neck.rotation.x * (1 - 0.45 * leapClimb) + 0.018 * sin(t * 3),
            -0.42 * this.neck.rotation.y,
            bank * 0.1,
        );
        this.jaw.rotation.x = -0.052 - 0.41 * this.roar;
        this.roar = Math.max(0, this.roar - dt * 3);
        this.hit = Math.max(0, this.hit - dt);
        this.skin.emissive.setRGB(this.hit * 3, 0, 0);
        const wingSweep = Math.max(-0.42, Math.max(0, -pitch) + dashTuck * 1.05 - dashFlare * 0.48 - leapThrust * 0.25);
        this.wings.forEach((pose) => pose(f, beat, this.flapPhase, bankLimited, wingSweep, skimFlat));
        for (const { hip, knee, foot, front, s } of this.legs) {
            const phase = this.stride + (front ? 0 : Math.PI) + (s === 1 ? 0 : Math.PI);
            const lift = run * Math.max(0, cos(phase));
            hip.rotation.x = 0.61 * run * sin(phase) - (1 - f) * (1.48 + 0.25 * dashTuck - 0.35 * dashFlare) + 0.35 * lift;
            knee.rotation.x = -0.85 * lift + (1 - f) * 0.86;
            foot.rotation.x = -hip.rotation.x - knee.rotation.x - (1 - f) * 1.36;
            // Absorb idle chest motion at the ankle while the paw is planted.
            foot.position.y = -0.68 - this.rig.position.y * f * (1 - lift) - 0.022 * f;
        }
        this.tail.forEach((joint, i) => {
            joint.rotation.y =
                (1 - dashTuck * 0.7) * 0.084 * sin(t * (2.1 - f * 0.9) - i * 0.41) +
                bank * 0.097 +
                run * 0.06 * cos(this.stride - i * 0.46);
            joint.rotation.x =
                0.033 * cos(3 * t - i * 0.47) +
                0.039 * (pitch + leapClimb * 0.7 - dashFlare * 0.8) +
                (i === 0 ? 0.12 * f : -0.021 * f);
        });
        this.rider?.update(dt, speed + dashTuck * 1.2 + leapClimb * 0.6, beat, pitch + leapClimb * 0.35, bank, f);
    }
    getMouthWorldPosition(out = new THREE.Vector3()) {
        return this.mouthPoint.getWorldPosition(out);
    }
    getForwardDirection(out = new THREE.Vector3()) {
        return out.set(0, 0, -1).applyQuaternion(this.group.quaternion);
    }
    getHeadForwardDirection(out = new THREE.Vector3()) {
        return this.headGroup.getWorldDirection(out).negate();
    }
    getHeadAimPoint(distance = 160) {
        return this.getMouthWorldPosition().addScaledVector(this.getHeadForwardDirection(), distance);
    }
}
