// One vertex-coloured mesh per tree, shared among trees of the same variety.
// Near trees use full canopy whorls; distant trees switch to a lightweight silhouette LOD.
class Forest {
    constructor() {
        this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, flatShading: true });
        this.shapes = Array.from({ length: 12 }, (_, n) => this.grow(n, false));
        this.farShapes = Array.from({ length: 12 }, (_, n) => this.grow(n, true));
    }
    grow(n, lowDetail = false) {
        let seed = 981 + n * 331;
        const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
        const xyz = [],
            rgb = [],
            idx = [];
        const point = (x, y, z, c) => {
            xyz.push(x, y, z);
            rgb.push(c.r, c.g, c.b);
        };
        // Ragged whorls and offset rings give an irregular canopy silhouette.
        function rings(rows, color, sides, jitter) {
            const base = xyz.length / 3;
            rows.forEach(([x, y, z, r], j) => {
                for (let k = 0; k < sides; k++) {
                    const theta = (k * 2 * Math.PI) / sides;
                    const radius = r * (1 - jitter * rand());
                    point(
                        x + radius * Math.cos(theta),
                        y + jitter * r * (rand() - 0.5),
                        z + radius * Math.sin(theta),
                        new THREE.Color(color).multiplyScalar((0.55 + (0.55 * j) / rows.length) * (0.85 + rand() * 0.25)),
                    );
                    const a = base + j * sides + k,
                        b = base + j * sides + ((k + 1) % sides);
                    if (j) idx.push(a - sides, a, b, b, b - sides, a - sides);
                }
            });
        }
        const pine = n < 6,
            bark = 0x492f27,
            leaf = [
                0x16483e, 0x24503d, 0x1c544a, 0x346746, 0x376245, 0x205141, 0x54742f, 0x658237, 0x377450, 0xdb6227, 0xf59a2e,
                0xb84525,
            ][n];
        if (lowDetail) {
            rings(
                [
                    [0, -0.09, 0, 0.095],
                    [0, 0.26, 0, 0.048],
                    [0, pine ? 0.88 : 0.68, 0, 0.01],
                ],
                bark,
                4,
                0.1,
            );
            if (pine) {
                for (let i = 0; i < 3; i++) {
                    const y = 0.22 + i * 0.23,
                        r = (0.255 - 0.052 * i) * (n < 3 ? 0.82 : 1.02);
                    rings(
                        [
                            [0, y, 0, r],
                            [0, y + 0.14, 0, r * 0.66],
                            [0, y + 0.34, 0, 0.004],
                        ],
                        leaf,
                        5,
                        0.28,
                    );
                }
            } else {
                for (let i = 0; i < 3; i++) {
                    const a = i * 2.15 + n * 0.4,
                        r = i === 2 ? 0.03 : 0.15;
                    const x = Math.sin(a) * r,
                        z = Math.cos(a) * r,
                        y = 0.56 + i * 0.14,
                        size = 0.24 - i * 0.025 + 0.04 * rand();
                    rings(
                        [
                            [x, y - 0.13, z, 0.02],
                            [x, y, z, size],
                            [x, y + 0.13, z, size * 0.84],
                            [x, y + 0.24, z, 0.015],
                        ],
                        leaf,
                        5,
                        0.24,
                    );
                }
            }
        } else {
            rings(
                [
                    [0, -0.09, 0, 0.107],
                    [0, 0.11, 0, 0.058],
                    [0.024, 0.38, 0, 0.038],
                    [0, pine ? 0.97 : 0.78, 0, 0.007],
                ],
                bark,
                7,
                0.16,
            );
            if (pine) {
                for (let i = 0; i < 7; i++) {
                    const y = 0.23 + i * 0.097,
                        r = (0.25 - 0.024 * i) * (n < 3 ? 0.8 : 1);
                    rings(
                        [
                            [0, y + 0.05, 0, 0.02],
                            [0, y, 0, r],
                            [0.008, y + 0.081, 0, r * 0.74],
                            [0, y + 0.22, 0, 0.001],
                        ],
                        leaf,
                        13,
                        0.43,
                    );
                }
            } else {
                for (let i = 0; i < 10; i++) {
                    const a = i * 2.4,
                        r = i === 9 ? 0 : 0.24 * (1 - i * 0.06);
                    const x = Math.sin(a) * r,
                        z = Math.cos(a) * r,
                        y = 0.53 + i * 0.045;
                    rings(
                        [
                            [0, 0.23 + i * 0.027, 0, 0.035],
                            [x * 0.71, y - 0.16, z * 0.71, 0.022],
                            [x, y, z, 0.009],
                        ],
                        bark,
                        5,
                        0.2,
                    );
                    const size = 0.165 + 0.08 * rand();
                    rings(
                        [
                            [x, y - 0.081, z, 0.014],
                            [x, y, z, size],
                            [x, y + 0.09, z, size * 0.87],
                            [x, y + 0.171, z, 0.012],
                        ],
                        leaf,
                        9,
                        0.32,
                    );
                }
            }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        return geo;
    }
    plant(kind, height, variant) {
        const variety = kind * 3 + variant;
        const tree = new THREE.Mesh(this.shapes[variety], this.material);
        tree.scale.setScalar(height);
        tree.receiveShadow = true;
        return tree;
    }
}

// A single draw call for the wind-swept grass on the takeoff ledge.
function launchMeadow(scene, height, time) {
    const xyz = [],
        rgb = [];
    let state = 361;
    const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < 2600; i++) {
        const angle = random() * Math.PI * 2,
            r = 3 + random() * 18;
        const x = Math.cos(angle) * r,
            z = Math.sin(angle) * r;
        if (Math.abs(x) < 3 && Math.abs(z) < 7) continue;
        const h = (0.17 + random() * 0.43) * (r < 9 ? 0.47 : 1);
        const tone = random();
        for (let j = 0; j < 6; j++) {
            const a = random() * 6.283,
                w = 0.021 + random() * 0.032;
            const px = x + random() * 0.61,
                pz = z + random() * 0.61;
            const dx = Math.cos(a) * w,
                dz = Math.sin(a) * w;
            xyz.push(
                px - dx,
                height - 0.045,
                pz - dz,
                px + dx,
                height - 0.045,
                pz + dz,
                px + 0.08 + dx * 4,
                height + h * (0.42 + random() * 0.71),
                pz + dz * 4,
            );
            rgb.push(0.1, 0.24, 0.065, 0.1, 0.24, 0.065, 0.36 + tone * 0.48, 0.61 + tone * 0.15, 0.15 + tone * 0.08);
        }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    mat.onBeforeCompile = (shader) => {
        shader.uniforms.clock = time;
        shader.vertexShader =
            'uniform float clock;\n' +
            shader.vertexShader.replace(
                '#include <begin_vertex>',
                `
            vec3 transformed=position;
            transformed.x+=max(position.y-${height.toFixed(2)},0.)*.32*sin(clock*2.+position.x*.6+position.z*.38);
        `,
            );
    };
    const meadow = new THREE.Mesh(geo, mat);
    meadow.receiveShadow = true;
    scene.add(meadow);
    return meadow;
}
