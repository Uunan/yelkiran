/**
 * terrain.js - Procedural Infinite Chunked Terrain System
 * Includes built-in Simplex Noise implementation for 100% offline reliability.
 */

// Lightweight 2D/3D Simplex Noise Implementation
class SimplexNoise {
    constructor(seed = 1337) {
        this.p = new Uint8Array(256);
        for (let i = 0; i < 256; i++) this.p[i] = i;
        let s = seed % 2147483647;
        if (s <= 0) s += 2147483646;
        for (let i = 255; i > 0; i--) {
            s = (s * 16807) % 2147483647;
            const j = s % (i + 1);
            const temp = this.p[i];
            this.p[i] = this.p[j];
            this.p[j] = temp;
        }
        this.perm = new Uint8Array(512);
        this.permMod12 = new Uint8Array(512);
        for (let i = 0; i < 512; i++) {
            this.perm[i] = this.p[i & 255];
            this.permMod12[i] = (this.perm[i] % 12);
        }
        this.grad3 = new Float32Array([
            1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0,
            1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1,
            0, 1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1
        ]);
    }

    noise2D(xin, yin) {
        const F2 = 0.5 * (Math.sqrt(3.0) - 1.0);
        const G2 = (3.0 - Math.sqrt(3.0)) / 6.0;
        let n0 = 0, n1 = 0, n2 = 0;

        const s = (xin + yin) * F2;
        const i = Math.floor(xin + s);
        const j = Math.floor(yin + s);
        const t = (i + j) * G2;
        const X0 = i - t;
        const Y0 = j - t;
        const x0 = xin - X0;
        const y0 = yin - Y0;

        let i1, j1;
        if (x0 > y0) { i1 = 1; j1 = 0; }
        else { i1 = 0; j1 = 1; }

        const x1 = x0 - i1 + G2;
        const y1 = y0 - j1 + G2;
        const x2 = x0 - 1.0 + 2.0 * G2;
        const y2 = y0 - 1.0 + 2.0 * G2;

        const ii = i & 255;
        const jj = j & 255;

        let t0 = 0.5 - x0 * x0 - y0 * y0;
        if (t0 >= 0) {
            const gi0 = this.permMod12[ii + this.perm[jj]] * 3;
            t0 *= t0;
            n0 = t0 * t0 * (this.grad3[gi0] * x0 + this.grad3[gi0 + 1] * y0);
        }

        let t1 = 0.5 - x1 * x1 - y1 * y1;
        if (t1 >= 0) {
            const gi1 = this.permMod12[ii + i1 + this.perm[jj + j1]] * 3;
            t1 *= t1;
            n1 = t1 * t1 * (this.grad3[gi1] * x1 + this.grad3[gi1 + 1] * y1);
        }

        let t2 = 0.5 - x2 * x2 - y2 * y2;
        if (t2 >= 0) {
            const gi2 = this.permMod12[ii + 1 + this.perm[jj + 1]] * 3;
            t2 *= t2;
            n2 = t2 * t2 * (this.grad3[gi2] * x2 + this.grad3[gi2 + 1] * y2);
        }

        return 70.0 * (n0 + n1 + n2);
    }
}

class TerrainManager {
    constructor(scene) {
        this.scene = scene;
        this.noise = new SimplexNoise(4242);
        this.seaLevel = 18.0;
        this.chunkSize = 500;
        this.chunkSegments = 36;
        this.viewDistance = 3; // 7x7 active chunk grid (49 chunks covering 3500m x 3500m for epic environmental scale)
        this.chunks = new Map();

        // Shared materials
        this.terrainMaterial = new THREE.MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.85,
            metalness: 0.1,
            flatShading: true
        });

        // Vast sparkling cerulean ocean water
        this.waterMaterial = new THREE.MeshStandardMaterial({
            color: 0x0c5885, // Deep cerulean-azure ocean
            roughness: 0.08,
            metalness: 0.85,
            transparent: true,
            opacity: 0.82
        });

        // Weathered sea stack & basalt cliff rock
        this.seaRockMat = new THREE.MeshStandardMaterial({
            color: 0x363a40,
            roughness: 0.90,
            metalness: 0.08,
            flatShading: true
        });

        // =========================================================================
        // 1. TOWERING REALISTIC GIANT TREE GEOMETRIES & SHARED MATERIALS
        // =========================================================================
        // Shared Bark Materials
        this.barkRedwoodMat = new THREE.MeshStandardMaterial({
            color: 0x4a2412, // Rich reddish-brown fibrous redwood bark
            roughness: 0.92,
            metalness: 0.04,
            flatShading: true
        });

        this.barkOakMat = new THREE.MeshStandardMaterial({
            color: 0x382819, // Deep weathered gnarled oak bark
            roughness: 0.88,
            metalness: 0.05,
            flatShading: true
        });

        this.barkBirchMat = new THREE.MeshStandardMaterial({
            color: 0xd8d3c8, // Silver-cream pale birch bark
            roughness: 0.72,
            metalness: 0.08,
            flatShading: true
        });

        this.barkPineMat = new THREE.MeshStandardMaterial({
            color: 0x2c1f17, // Rugged dark alpine pine bark
            roughness: 0.95,
            metalness: 0.03,
            flatShading: true
        });

        // Shared Foliage Materials
        this.redwoodFoliageMat = new THREE.MeshStandardMaterial({
            color: 0x113b1c, // Deep primordial evergreen conifer
            roughness: 0.78,
            metalness: 0.06,
            flatShading: true
        });

        this.oakFoliageMat = new THREE.MeshStandardMaterial({
            color: 0x27692e, // Lush radiant summer emerald canopy
            roughness: 0.75,
            metalness: 0.05,
            flatShading: true
        });

        this.autumnGoldMat = new THREE.MeshStandardMaterial({
            color: 0xd68d18, // Glowing radiant amber-gold autumn foliage
            roughness: 0.72,
            metalness: 0.05,
            flatShading: true
        });

        this.autumnCrimsonMat = new THREE.MeshStandardMaterial({
            color: 0x9b241c, // Deep rich scarlet crimson maple foliage
            roughness: 0.74,
            metalness: 0.05,
            flatShading: true
        });

        this.alpinePineFoliageMat = new THREE.MeshStandardMaterial({
            color: 0x18382c, // Cold slate-evergreen needles
            roughness: 0.82,
            metalness: 0.06,
            flatShading: true
        });

        this.mossyRockMat = new THREE.MeshStandardMaterial({
            color: 0x485244, // Forest boulder with moss patina
            roughness: 0.92,
            metalness: 0.08,
            flatShading: true
        });

        // Colossal Titan Redwood Geometries (110m - 165m Tall Titans!)
        this.titanRedwoodBaseGeo = new THREE.CylinderGeometry(3.6, 8.5, 26, 8);
        this.titanRedwoodMidGeo  = new THREE.CylinderGeometry(1.8, 3.6, 52, 7);
        this.titanRedwoodTopGeo  = new THREE.CylinderGeometry(0.8, 1.8, 42, 6);
        this.titanSkirt1Geo = new THREE.ConeGeometry(24.0, 16.0, 8);
        this.titanSkirt2Geo = new THREE.ConeGeometry(20.5, 15.5, 8);
        this.titanSkirt3Geo = new THREE.ConeGeometry(17.0, 15.0, 7);
        this.titanSkirt4Geo = new THREE.ConeGeometry(13.5, 14.5, 7);
        this.titanSkirt5Geo = new THREE.ConeGeometry(10.0, 14.0, 6);
        this.titanSkirt6Geo = new THREE.ConeGeometry(6.5, 13.5, 5);

        // Standard Primordial Redwood Geometries (65m - 100m Tall)
        this.redwoodBaseGeo   = new THREE.CylinderGeometry(2.2, 4.6, 16, 7);
        this.redwoodMidGeo    = new THREE.CylinderGeometry(1.1, 2.2, 34, 6);
        this.redwoodSkirt1Geo = new THREE.ConeGeometry(16.5, 11.5, 7);
        this.redwoodSkirt2Geo = new THREE.ConeGeometry(13.8, 10.5, 7);
        this.redwoodSkirt3Geo = new THREE.ConeGeometry(11.0, 10.0, 6);
        this.redwoodSkirt4Geo = new THREE.ConeGeometry(8.2, 9.5, 6);
        this.redwoodSkirt5Geo = new THREE.ConeGeometry(5.2, 9.5, 5);

        // Colossal Ancient World-Oak Geometries (80m - 140m Tall Titans, 65m Wide Canopy!)
        this.titanOakBaseGeo  = new THREE.CylinderGeometry(4.5, 8.5, 26, 8);
        this.titanOakBoughGeo = new THREE.CylinderGeometry(1.6, 3.0, 22, 6);
        this.titanOakDome1Geo = new THREE.DodecahedronGeometry(17.0, 1);
        this.titanOakDome2Geo = new THREE.DodecahedronGeometry(13.5, 1);
        this.titanOakDome3Geo = new THREE.DodecahedronGeometry(10.5, 1);

        // Ancient Sprawling Oak Geometries (55m - 90m Tall, 45m+ Canopy Spread)
        this.oakTrunkTitanGeo = new THREE.CylinderGeometry(2.4, 4.5, 18, 7);
        this.oakBoughGeo      = new THREE.CylinderGeometry(1.0, 1.8, 13, 5);
        this.oakCanopyDome1Geo = new THREE.DodecahedronGeometry(11.5, 1);
        this.oakCanopyDome2Geo = new THREE.DodecahedronGeometry(9.5, 1);
        this.oakCanopyDome3Geo = new THREE.DodecahedronGeometry(7.8, 1);

        // Autumn Birch & Maple Geometries (50m - 85m Tall)
        this.birchTrunkGeo    = new THREE.CylinderGeometry(1.3, 2.6, 22, 6);
        this.autumnCanopy1Geo = new THREE.DodecahedronGeometry(10.0, 1);
        this.autumnCanopy2Geo = new THREE.DodecahedronGeometry(8.2, 1);
        this.autumnCanopy3Geo = new THREE.DodecahedronGeometry(6.6, 1);

        // Alpine Mountain Pine Geometries (35m - 60m Tall)
        this.alpineTrunkGeo   = new THREE.CylinderGeometry(1.3, 2.8, 16, 6);
        this.alpineSkirt1Geo  = new THREE.ConeGeometry(11.5, 9.5, 6);
        this.alpineSkirt2Geo  = new THREE.ConeGeometry(9.0, 8.8, 6);
        this.alpineSkirt3Geo  = new THREE.ConeGeometry(6.2, 8.5, 5);

        // Ocean Sea Stack & Cliff Monoliths (40m - 85m Tall Coastal Pillars)
        this.seaStackBaseGeo = new THREE.CylinderGeometry(8.0, 15.0, 32, 7);
        this.seaStackTopGeo  = new THREE.ConeGeometry(9.5, 28.0, 6);
        this.seaStackScrubGeo = new THREE.DodecahedronGeometry(7.5, 1);

        // Forest Floor Props
        this.boulderGeo = new THREE.DodecahedronGeometry(4.0, 1);

        // Ring geometry & material for collectible flight rings
        this.ringGeo = new THREE.TorusGeometry(9.5, 1.3, 8, 20);
        this.ringMat = new THREE.MeshStandardMaterial({
            color: 0xffd700,
            emissive: 0xff9900,
            emissiveIntensity: 0.7,
            metalness: 0.9,
            roughness: 0.2
        });

        this.rings = []; // Active collectible rings
        this.waterPlanes = new Map();

        // Kare başına chunk inşa kotası (donmayı önler: eksikler kuyruğa girer)
        this.pendingChunks = []; // [{cx, cz}]
        this.pendingKeys = new Set();
        this.maxChunksPerFrame = 2;
        this.maxPrunePerFrame = 6;

        // Dynamic Impact Crater & Tree Demolition Engine ("Ağaçları patlatma & Yerleri aşındırma")
        this.craters = []; // Active impact craters

        this.charredWoodMat = new THREE.MeshStandardMaterial({
            color: 0x140e0b, // Burnt charred charcoal wood
            roughness: 0.95,
            metalness: 0.08,
            flatShading: true
        });

        this.charredHeartMat = new THREE.MeshBasicMaterial({
            color: 0x4a1808 // Smoldering inner heartwood ember
        });

        this.scorchDecalMat = new THREE.MeshBasicMaterial({
            color: 0x100a08, // Dark ash scorch decal
            transparent: true,
            opacity: 0.85,
            depthWrite: false,
            side: THREE.DoubleSide
        });
    }

    // =========================================================================
    // 2. PROCEDURAL 6-BIOME SIMULATION ENGINE ("Gerçek Biyomlar & Engin Okyanus")
    // =========================================================================
    getBiomeAt(x, z, y = null) {
        if (y === null) y = this.getHeight(x, z);

        const continental = this.noise.noise2D(x * 0.00013 + 500, z * 0.00013 + 500);
        const moisture = this.noise.noise2D(x * 0.00028 + 120, z * 0.00028 + 120);
        const temperature = this.noise.noise2D(x * 0.00024 - 250, z * 0.00024 - 250);

        // 1. Endless Ocean & Coastal Archipelagos (Below seaLevel + 3 or deep ocean continental zones)
        if (y <= 21.0 || (continental < -0.12 && y < 35.0)) {
            return {
                id: 'ocean',
                name: 'Engin Okyanus & Kıyı Adaları',
                colors: {
                    grass: [0.86, 0.78, 0.54], // Warm golden beach sand
                    rock:  [0.34, 0.36, 0.40], // Salt-weathered sea cliff basalt
                    snow:  [0.92, 0.95, 0.98]
                },
                treeType: 'coastal',
                treeChance: y > 18.5 ? 0.30 : 0.0
            };
        }

        // 2. Glacial Peaks & Alpine Tundra (Soaring elevations > 150m or freezing mountain ridges)
        if (y > 150 || (y > 95 && temperature < -0.22)) {
            return {
                id: 'tundra',
                name: 'Buzul Zirveler & Sisli Tundra',
                colors: {
                    grass: [0.28, 0.38, 0.34], // Frosted tundra moss
                    rock:  [0.42, 0.44, 0.48], // Cold slate-gray granite
                    snow:  [0.96, 0.98, 1.00]  // Gleaming perennial alpine snow
                },
                treeType: 'alpine',
                treeChance: y < 220 ? 0.35 : 0.08
            };
        }

        // 3. Colossal Titan Redwood Ancient Sanctuary (High moisture, temperate low-mid lands)
        if (moisture > 0.10 && temperature > -0.25) {
            return {
                id: 'redwood',
                name: 'Titan Sekoya Kadim Koruluğu',
                colors: {
                    grass: [0.10, 0.26, 0.12], // Deep rich mossy emerald loam
                    rock:  [0.30, 0.26, 0.22], // Mossy river boulder
                    snow:  [0.90, 0.92, 0.94]
                },
                treeType: 'titan_redwood',
                treeChance: 0.85
            };
        }

        // 4. Golden & Crimson Mythic Forest (Cool, moderate moisture)
        if (temperature < 0.14 && moisture > -0.22) {
            return {
                id: 'autumn',
                name: 'Altın & Kızıl Kadim Koruluk',
                colors: {
                    grass: [0.46, 0.34, 0.12], // Golden-amber fallen leaf loam
                    rock:  [0.46, 0.38, 0.28], // Warm sandstone crags
                    snow:  [0.92, 0.94, 0.96]
                },
                treeType: 'autumn',
                treeChance: 0.78
            };
        }

        // 5. Lush Emerald Valley & Riverlands (Fertile lowlands with giant World-Oaks)
        if (moisture > -0.18 && y < 75) {
            return {
                id: 'valley',
                name: 'Zümrüt Vadi & Nehir Çayırları',
                colors: {
                    grass: [0.18, 0.54, 0.16], // Vibrant fresh emerald meadow green
                    rock:  [0.36, 0.34, 0.30], // Smooth riverbank shale
                    snow:  [0.94, 0.96, 0.98]
                },
                treeType: 'titan_oak',
                treeChance: 0.70
            };
        }

        // 6. Whispering Steppe & Highland Plateau (Sunny, breeze-swept highlands & canyons)
        return {
            id: 'steppe',
            name: 'Rüzgarlı Bozkır & Kanyon Yaylası',
            colors: {
                grass: [0.42, 0.44, 0.18], // Sun-drenched golden highland steppe turf
                rock:  [0.48, 0.38, 0.28], // Weathered canyon sandstone
                snow:  [0.94, 0.96, 0.98]
            },
            treeType: 'mixed',
            treeChance: 0.38
        };
    }

    // =========================================================================
    // 3. COLOSSAL TITAN & REALISTIC GIANT TREE BUILDERS ("Çok Yüksek Ağaçlar")
    // =========================================================================
    // Colossal Titan Redwoods: 110m - 165m Tall World-Pillars!
    createTitanRedwoodTree(scale = 1.0) {
        const tree = new THREE.Group();

        // 1. Massive buttressed flared root bole (17m wide base, 26m high)
        const trunkBase = new THREE.Mesh(this.titanRedwoodBaseGeo, this.barkRedwoodMat);
        trunkBase.position.y = 13.0;
        tree.add(trunkBase);

        // 2. Soaring central trunk (52m high)
        const trunkMid = new THREE.Mesh(this.titanRedwoodMidGeo, this.barkRedwoodMat);
        trunkMid.position.y = 52.0;
        tree.add(trunkMid);

        // 3. Tapering crown spire trunk (42m high)
        const trunkTop = new THREE.Mesh(this.titanRedwoodTopGeo, this.barkRedwoodMat);
        trunkTop.position.y = 96.0;
        tree.add(trunkTop);

        // 4. 6 Colossal Drooping Needle Skirts (Height spans 140m+, width up to 48m)
        const skirtGeos = [
            this.titanSkirt1Geo,
            this.titanSkirt2Geo,
            this.titanSkirt3Geo,
            this.titanSkirt4Geo,
            this.titanSkirt5Geo,
            this.titanSkirt6Geo
        ];
        const skirtHeights = [52.0, 70.0, 87.0, 103.0, 117.0, 130.0];

        for (let i = 0; i < 6; i++) {
            const skirt = new THREE.Mesh(skirtGeos[i], this.redwoodFoliageMat);
            skirt.position.y = skirtHeights[i];
            skirt.rotation.y = i * 1.15 + (Math.random() - 0.5) * 0.25;
            tree.add(skirt);
        }

        tree.scale.set(scale, scale, scale);
        return tree;
    }

    // Colossal Ancient World-Oak: 80m - 140m Tall, 65m Wide Canopy!
    createTitanWorldOak(scale = 1.0) {
        const tree = new THREE.Group();

        // Massive ancient trunk
        const trunk = new THREE.Mesh(this.titanOakBaseGeo, this.barkOakMat);
        trunk.position.y = 13.0;
        tree.add(trunk);

        // 4 Colossal sprawling branch boughs
        const b1 = new THREE.Mesh(this.titanOakBoughGeo, this.barkOakMat);
        b1.position.set(5.0, 26.0, 3.0);
        b1.rotation.set(0.4, 0.3, -0.6);
        tree.add(b1);

        const b2 = new THREE.Mesh(this.titanOakBoughGeo, this.barkOakMat);
        b2.position.set(-5.0, 26.0, 2.0);
        b2.rotation.set(0.3, -0.4, 0.6);
        tree.add(b2);

        const b3 = new THREE.Mesh(this.titanOakBoughGeo, this.barkOakMat);
        b3.position.set(1.0, 27.0, -5.5);
        b3.rotation.set(-0.6, 0, 0);
        tree.add(b3);

        const b4 = new THREE.Mesh(this.titanOakBoughGeo, this.barkOakMat);
        b4.position.set(-2.0, 27.0, 5.5);
        b4.rotation.set(0.6, 0.2, 0.1);
        tree.add(b4);

        // Volumetric sprawling leafy canopy domes (spanning 65m across, 115m tall)
        const cCenter = new THREE.Mesh(this.titanOakDome1Geo, this.oakFoliageMat);
        cCenter.position.set(0, 48.0, 0);
        tree.add(cCenter);

        const c1 = new THREE.Mesh(this.titanOakDome2Geo, this.oakFoliageMat);
        c1.position.set(14.0, 38.0, 4.0);
        tree.add(c1);

        const c2 = new THREE.Mesh(this.titanOakDome2Geo, this.oakFoliageMat);
        c2.position.set(-14.0, 39.0, 3.0);
        tree.add(c2);

        const c3 = new THREE.Mesh(this.titanOakDome2Geo, this.oakFoliageMat);
        c3.position.set(2.0, 40.0, -14.0);
        tree.add(c3);

        const c4 = new THREE.Mesh(this.titanOakDome2Geo, this.oakFoliageMat);
        c4.position.set(-3.0, 40.0, 14.0);
        tree.add(c4);

        const c5 = new THREE.Mesh(this.titanOakDome3Geo, this.oakFoliageMat);
        c5.position.set(8.0, 34.0, 10.0);
        tree.add(c5);

        const c6 = new THREE.Mesh(this.titanOakDome3Geo, this.oakFoliageMat);
        c6.position.set(-8.0, 33.0, -10.0);
        tree.add(c6);

        tree.scale.set(scale, scale, scale);
        return tree;
    }

    // Coastal Sea Stack & Island Cliff Monolith: 40m - 85m Tall!
    createSeaStack(scale = 1.0) {
        const stack = new THREE.Group();

        // Massive ocean stone base
        const base = new THREE.Mesh(this.seaStackBaseGeo, this.seaRockMat);
        base.position.y = 16.0;
        base.rotation.y = Math.random() * Math.PI * 2;
        stack.add(base);

        // Craggy spire top
        const top = new THREE.Mesh(this.seaStackTopGeo, this.seaRockMat);
        top.position.y = 44.0;
        top.rotation.y = Math.random() * Math.PI * 2;
        stack.add(top);

        // Summit coastal greenery
        const scrub = new THREE.Mesh(this.seaStackScrubGeo, this.oakFoliageMat);
        scrub.position.y = 56.0;
        stack.add(scrub);

        stack.scale.set(scale, scale, scale);
        return stack;
    }

    createRedwoodTree(scale = 1.0) {
        const tree = new THREE.Group();

        // Flared buttressed root base
        const trunkBase = new THREE.Mesh(this.redwoodBaseGeo, this.barkRedwoodMat);
        trunkBase.position.y = 8.0;
        tree.add(trunkBase);

        // Soaring massive upper trunk
        const trunkMid = new THREE.Mesh(this.redwoodMidGeo, this.barkRedwoodMat);
        trunkMid.position.y = 33.0;
        tree.add(trunkMid);

        // 5 Staggered Drooping Needle Skirts (Height spans up to 85m)
        const s1 = new THREE.Mesh(this.redwoodSkirt1Geo, this.redwoodFoliageMat);
        s1.position.y = 28.0;
        tree.add(s1);

        const s2 = new THREE.Mesh(this.redwoodSkirt2Geo, this.redwoodFoliageMat);
        s2.position.y = 38.0;
        s2.rotation.y = 0.5;
        tree.add(s2);

        const s3 = new THREE.Mesh(this.redwoodSkirt3Geo, this.redwoodFoliageMat);
        s3.position.y = 48.0;
        s3.rotation.y = 1.0;
        tree.add(s3);

        const s4 = new THREE.Mesh(this.redwoodSkirt4Geo, this.redwoodFoliageMat);
        s4.position.y = 58.0;
        s4.rotation.y = 1.5;
        tree.add(s4);

        const s5 = new THREE.Mesh(this.redwoodSkirt5Geo, this.redwoodFoliageMat);
        s5.position.y = 68.0;
        s5.rotation.y = 2.0;
        tree.add(s5);

        tree.scale.set(scale, scale, scale);
        return tree;
    }

    createAncientOakTree(scale = 1.0) {
        const tree = new THREE.Group();

        // Gnarled massive oak trunk
        const trunk = new THREE.Mesh(this.oakTrunkTitanGeo, this.barkOakMat);
        trunk.position.y = 9.0;
        tree.add(trunk);

        // 3 Heavy sprawling branch boughs
        const b1 = new THREE.Mesh(this.oakBoughGeo, this.barkOakMat);
        b1.position.set(3.5, 18.0, 2.0);
        b1.rotation.set(0.4, 0.3, -0.6);
        tree.add(b1);

        const b2 = new THREE.Mesh(this.oakBoughGeo, this.barkOakMat);
        b2.position.set(-3.5, 18.0, 1.5);
        b2.rotation.set(0.3, -0.4, 0.6);
        tree.add(b2);

        const b3 = new THREE.Mesh(this.oakBoughGeo, this.barkOakMat);
        b3.position.set(0, 19.0, -3.8);
        b3.rotation.set(-0.6, 0, 0);
        tree.add(b3);

        // Volumetric sprawling leafy canopy domes (45m+ spread)
        const cCenter = new THREE.Mesh(this.oakCanopyDome1Geo, this.oakFoliageMat);
        cCenter.position.set(0, 32.0, 0);
        tree.add(cCenter);

        const c1 = new THREE.Mesh(this.oakCanopyDome2Geo, this.oakFoliageMat);
        c1.position.set(9.0, 27.0, 3.0);
        tree.add(c1);

        const c2 = new THREE.Mesh(this.oakCanopyDome2Geo, this.oakFoliageMat);
        c2.position.set(-9.0, 27.5, 2.0);
        tree.add(c2);

        const c3 = new THREE.Mesh(this.oakCanopyDome2Geo, this.oakFoliageMat);
        c3.position.set(1.5, 28.0, -9.0);
        tree.add(c3);

        const c4 = new THREE.Mesh(this.oakCanopyDome3Geo, this.oakFoliageMat);
        c4.position.set(-5.5, 23.5, 7.0);
        tree.add(c4);

        const c5 = new THREE.Mesh(this.oakCanopyDome3Geo, this.oakFoliageMat);
        c5.position.set(5.5, 23.0, 7.0);
        tree.add(c5);

        tree.scale.set(scale, scale, scale);
        return tree;
    }

    createAutumnTree(scale = 1.0) {
        const tree = new THREE.Group();

        // Pale silver-cream birch trunk
        const trunk = new THREE.Mesh(this.birchTrunkGeo, this.barkBirchMat);
        trunk.position.y = 11.0;
        tree.add(trunk);

        // Radiant golden-amber and crimson foliage clusters
        const isCrimson = Math.random() < 0.45;
        const primaryMat = isCrimson ? this.autumnCrimsonMat : this.autumnGoldMat;
        const secondaryMat = isCrimson ? this.autumnGoldMat : this.autumnCrimsonMat;

        const cTop = new THREE.Mesh(this.autumnCanopy1Geo, primaryMat);
        cTop.position.set(0, 30.0, 0);
        tree.add(cTop);

        const cMid1 = new THREE.Mesh(this.autumnCanopy2Geo, secondaryMat);
        cMid1.position.set(5.0, 24.0, 2.0);
        tree.add(cMid1);

        const cMid2 = new THREE.Mesh(this.autumnCanopy2Geo, primaryMat);
        cMid2.position.set(-4.5, 23.5, -2.5);
        tree.add(cMid2);

        const cLow = new THREE.Mesh(this.autumnCanopy3Geo, secondaryMat);
        cLow.position.set(2.0, 19.5, 4.5);
        tree.add(cLow);

        tree.scale.set(scale, scale, scale);
        return tree;
    }

    createAlpinePineTree(scale = 1.0) {
        const tree = new THREE.Group();

        // Rugged dark alpine trunk, slightly wind-twisted
        const trunk = new THREE.Mesh(this.alpineTrunkGeo, this.barkPineMat);
        trunk.position.y = 8.0;
        trunk.rotation.z = (Math.random() - 0.5) * 0.12;
        trunk.rotation.x = (Math.random() - 0.5) * 0.12;
        tree.add(trunk);

        const s1 = new THREE.Mesh(this.alpineSkirt1Geo, this.alpinePineFoliageMat);
        s1.position.y = 17.0;
        tree.add(s1);

        const s2 = new THREE.Mesh(this.alpineSkirt2Geo, this.alpinePineFoliageMat);
        s2.position.y = 24.0;
        s2.rotation.y = 0.6;
        tree.add(s2);

        const s3 = new THREE.Mesh(this.alpineSkirt3Geo, this.alpinePineFoliageMat);
        s3.position.y = 31.0;
        s3.rotation.y = 1.2;
        tree.add(s3);

        tree.scale.set(scale, scale, scale);
        return tree;
    }

    createBoulder(scale = 1.0) {
        const boulder = new THREE.Mesh(this.boulderGeo, this.mossyRockMat);
        boulder.position.y = 2.0 * scale;
        boulder.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
        boulder.scale.set(scale, scale * (0.6 + Math.random() * 0.5), scale);
        return boulder;
    }

    // Compatibility aliases
    createPineTree(scale = 1.0) {
        return this.createRedwoodTree(scale);
    }

    createOakTree(scale = 1.0) {
        return this.createAncientOakTree(scale);
    }

    // =========================================================================
    // 4. MASSIVE CONTINENTAL ELEVATION, WIDE VALLEYS & DEEP OCEANS
    // =========================================================================
    getHeight(x, z) {
        // 1. Continental Macro Noise (scale ~ 7500m wavelength)
        // Separates boundless oceans from soaring continents
        const continental = this.noise.noise2D(x * 0.00013 + 500, z * 0.00013 + 500);

        // 2. Wide Valley & River Basin System (channel width ~1200-2000 meters)
        const valleyCurve = Math.abs(this.noise.noise2D(x * 0.00030, z * 0.00030));
        const valleyFactor = Math.min(1.0, Math.max(0, (valleyCurve - 0.10) / 0.38));
        const valleySmooth = valleyFactor * valleyFactor * (3 - 2 * valleyFactor);

        // 3. Valley Floor & Lowlands (rolling base height 24m to 48m)
        const lowlandBase = 28 + this.noise.noise2D(x * 0.0012, z * 0.0012) * 14;

        // 4. Soaring Mountain Ranges & Alpine Knife-Edge Ridges (reaching 380m - 460m!)
        const ridgeVal = 1.0 - Math.abs(this.noise.noise2D(x * 0.00065 + 120, z * 0.00065 + 120));
        const mountains = Math.pow(Math.max(0, ridgeVal), 2.2) * 310;
        const crags = Math.abs(this.noise.noise2D(x * 0.0022, z * 0.0022)) * 60;

        // 5. Fine Surface Detail (rolling ground undulations)
        const micro = this.noise.noise2D(x * 0.007, z * 0.007) * 6;

        let landH = lowlandBase + valleySmooth * (mountains + crags) + micro;

        // 6. Continental Ocean Blending (seaLevel = 18.0)
        if (continental < -0.06) {
            const oceanFactor = Math.min(1.0, (-0.06 - continental) / 0.32);
            const oceanFloor = -45.0 + this.noise.noise2D(x * 0.0010, z * 0.0010) * 18.0;

            // Dramatic archipelago islands & ocean sea stacks
            const island = Math.pow(Math.max(0, this.noise.noise2D(x * 0.0016 + 70, z * 0.0016 + 70) - 0.18), 2.0) * 120;
            const seaStack = Math.pow(Math.max(0, this.noise.noise2D(x * 0.0040 - 80, z * 0.0040 - 80) - 0.40), 2.5) * 85;

            landH = THREE.MathUtils.lerp(landH, oceanFloor + island + seaStack, oceanFactor);
        }

        // 7. Dynamic Impact Craters Erosion ("Yerleri aşındırsın")
        if (this.craters && this.craters.length > 0) {
            for (let i = 0; i < this.craters.length; i++) {
                const c = this.craters[i];
                const dx = x - c.x;
                const dz = z - c.z;
                const d2 = dx * dx + dz * dz;
                if (d2 < c.radiusSq) {
                    const dist = Math.sqrt(d2);
                    const drop = c.depth * (1.0 - Math.pow(dist / c.radius, 2));
                    landH -= drop;
                }
            }
        }

        return landH;
    }

    getHighestPeak() {
        if (!this._cachedHighestPeak) {
            // Apex peak summit: x: 2104, z: -430 at elevation 389.2m in Glacial Tundra
            this._cachedHighestPeak = {
                x: 2104,
                z: -430,
                height: this.getHeight(2104, -430)
            };
        }
        return this._cachedHighestPeak;
    }

    createChunk(cx, cz) {
        const key = `${cx},${cz}`;
        if (this.chunks.has(key)) return;

        const size = this.chunkSize;
        const segs = this.chunkSegments;
        const geo = new THREE.PlaneGeometry(size, size, segs, segs);
        geo.rotateX(-Math.PI / 2);

        const pos = geo.attributes.position;
        const count = pos.count;
        const colors = new Float32Array(count * 3);

        const worldOffsetX = cx * size;
        const worldOffsetZ = cz * size;

        // Generate height and vertex colors adapted to active biome & elevation
        for (let i = 0; i < count; i++) {
            const vx = pos.getX(i) + worldOffsetX;
            const vz = pos.getZ(i) + worldOffsetZ;
            const vy = this.getHeight(vx, vz);
            pos.setY(i, vy);

            const vBiome = this.getBiomeAt(vx, vz, vy);
            const bg = vBiome.colors.grass;
            const br = vBiome.colors.rock;
            const bs = vBiome.colors.snow;

            let r, g, b;

            if (vy < 18.5) {
                // Underwater ocean seabed or shallow turquoise coral sand
                r = 0.82; g = 0.76; b = 0.54;
            } else if (vy < 25.0) {
                // Golden beach shoreline & coastal dunes
                const t = (vy - 18.5) / 6.5;
                r = 0.86 * (1 - t) + bg[0] * t;
                g = 0.78 * (1 - t) + bg[1] * t;
                b = 0.54 * (1 - t) + bg[2] * t;
            } else if (vy < 95.0) {
                // Lowland plains, riverbanks & lush forest floor
                const t = (vy - 25.0) / 70.0;
                r = bg[0] * (1.0 - t * 0.10);
                g = bg[1] * (1.0 - t * 0.08);
                b = bg[2] * (1.0 - t * 0.10);
            } else if (vy < 180.0) {
                // Mountain slope transition to rugged rock
                const t = (vy - 95.0) / 85.0;
                r = bg[0] * (1 - t) + br[0] * t;
                g = bg[1] * (1 - t) + br[1] * t;
                b = bg[2] * (1 - t) + br[2] * t;
            } else {
                // High glacial summits & perennial alpine snow
                const t = Math.min(1.0, (vy - 180.0) / 60.0);
                r = br[0] * (1 - t) + bs[0] * t;
                g = br[1] * (1 - t) + bs[1] * t;
                b = br[2] * (1 - t) + bs[2] * t;
            }

            colors[i * 3] = r;
            colors[i * 3 + 1] = g;
            colors[i * 3 + 2] = b;
        }

        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        pos.needsUpdate = true;
        geo.computeVertexNormals();

        const mesh = new THREE.Mesh(geo, this.terrainMaterial);
        mesh.position.set(worldOffsetX, 0, worldOffsetZ);
        mesh.receiveShadow = true;
        this.scene.add(mesh);

        // Sea level ocean water plane (Y = 18.0)
        const waterGeo = new THREE.PlaneGeometry(size, size);
        waterGeo.rotateX(-Math.PI / 2);
        const water = new THREE.Mesh(waterGeo, this.waterMaterial);
        water.position.set(worldOffsetX, this.seaLevel, worldOffsetZ);
        water.receiveShadow = true;
        this.scene.add(water);

        // Chunk object
        const chunkData = {
            mesh: mesh,
            water: water,
            decorations: [],
            trees: [],
            rings: []
        };

        // Populate Colossal Titan Forests, Ocean Sea Stacks & Mythic Groves
        const chunkBiome = this.getBiomeAt(worldOffsetX, worldOffsetZ);
        const forestNoise = this.noise.noise2D(worldOffsetX * 0.0020, worldOffsetZ * 0.0020);
        const isDenseGrove = forestNoise > -0.15;
        const baseTreeCount = isDenseGrove ? 22 : 9;
        const treeCount = Math.round(baseTreeCount * chunkBiome.treeChance);

        for (let t = 0; t < treeCount; t++) {
            let rx, rz;
            if (isDenseGrove && t > 2) {
                const angle = (t % 4) * (Math.PI * 0.5) + (Math.random() - 0.5) * 0.6;
                const dist = size * (0.16 + (t % 3) * 0.09);
                const gx = worldOffsetX + Math.cos(angle) * dist;
                const gz = worldOffsetZ + Math.sin(angle) * dist;
                rx = gx + (Math.random() - 0.5) * 80;
                rz = gz + (Math.random() - 0.5) * 80;
            } else {
                rx = worldOffsetX + (Math.random() - 0.5) * (size * 0.88);
                rz = worldOffsetZ + (Math.random() - 0.5) * (size * 0.88);
            }

            const ry = this.getHeight(rx, rz);
            const localBiome = this.getBiomeAt(rx, rz, ry);

            // Ocean biome: spawn coastal sea stacks on coastal shallows / island reefs
            if (localBiome.id === 'ocean') {
                if (ry >= 16.5 && ry <= 65.0 && Math.random() < 0.65) {
                    const stack = this.createSeaStack(0.85 + Math.random() * 0.6);
                    stack.position.set(rx, Math.min(ry, this.seaLevel), rz);
                    this.scene.add(stack);
                    chunkData.decorations.push(stack);
                }
                continue;
            }

            // Land trees thrive above sea level and below extreme alpine peaks
            if (ry > 19.5 && ry < 170) {
                let tree;
                const s = 0.90 + Math.random() * 0.45; // Scale variation
                let treeHeight = 55.0;
                let trunkR = 4.5;
                let canopyR = 18.0;

                if (localBiome.id === 'redwood') {
                    // Colossal Titan Redwoods (110m - 165m Tall Titans!)
                    if (Math.random() < 0.72) {
                        tree = this.createTitanRedwoodTree(s * 1.05);
                        treeHeight = 145.0 * s;
                        trunkR = 8.5 * s;
                        canopyR = 24.0 * s;
                    } else {
                        tree = this.createRedwoodTree(s * 1.15);
                        treeHeight = 85.0 * s;
                        trunkR = 5.5 * s;
                        canopyR = 18.0 * s;
                    }
                } else if (localBiome.id === 'valley') {
                    // Sprawling World Oaks (80m - 140m Tall!)
                    if (Math.random() < 0.65) {
                        tree = this.createTitanWorldOak(s * 1.05);
                        treeHeight = 115.0 * s;
                        trunkR = 9.0 * s;
                        canopyR = 32.0 * s;
                    } else {
                        tree = this.createAncientOakTree(s * 1.15);
                        treeHeight = 65.0 * s;
                        trunkR = 5.5 * s;
                        canopyR = 22.0 * s;
                    }
                } else if (localBiome.id === 'autumn') {
                    // Golden & Crimson Mythic Woods (55m - 95m Tall)
                    if (Math.random() < 0.70) {
                        tree = this.createAutumnTree(s * 1.15);
                        treeHeight = 75.0 * s;
                        trunkR = 4.5 * s;
                        canopyR = 18.0 * s;
                    } else {
                        tree = this.createAncientOakTree(s);
                        treeHeight = 55.0 * s;
                        trunkR = 4.8 * s;
                        canopyR = 19.0 * s;
                    }
                } else if (localBiome.id === 'tundra') {
                    // Windswept Alpine Storm Pines (35m - 65m Tall)
                    tree = this.createAlpinePineTree(s * 1.10);
                    treeHeight = 50.0 * s;
                    trunkR = 3.5 * s;
                    canopyR = 13.0 * s;
                } else {
                    // Steppe / Highland Mixed
                    const r = Math.random();
                    if (r < 0.45) {
                        tree = this.createAncientOakTree(s);
                        treeHeight = 55.0 * s;
                        trunkR = 4.8 * s;
                        canopyR = 18.0 * s;
                    } else if (r < 0.75) {
                        tree = this.createAlpinePineTree(s);
                        treeHeight = 48.0 * s;
                        trunkR = 3.5 * s;
                        canopyR = 12.0 * s;
                    } else {
                        tree = this.createAutumnTree(s);
                        treeHeight = 62.0 * s;
                        trunkR = 4.2 * s;
                        canopyR = 16.0 * s;
                    }
                }

                tree.position.set(rx, ry, rz);
                tree.rotation.y = Math.random() * Math.PI * 2;
                tree.userData = {
                    isTree: true,
                    height: treeHeight,
                    trunkRadius: trunkR,
                    canopyRadius: canopyR,
                    position: new THREE.Vector3(rx, ry, rz),
                    destroyed: false,
                    chunkData: chunkData
                };
                this.scene.add(tree);
                chunkData.decorations.push(tree);
                chunkData.trees.push(tree);

                // Add mossy forest boulders around giant trees
                if ((localBiome.id === 'redwood' || localBiome.id === 'autumn') && Math.random() < 0.50) {
                    const boulder = this.createBoulder(0.8 + Math.random() * 1.2);
                    boulder.position.set(rx + (Math.random() - 0.5) * 22, ry, rz + (Math.random() - 0.5) * 22);
                    this.scene.add(boulder);
                    chunkData.decorations.push(boulder);
                }
            }
        }

        // Add 1-2 floating magic rings in airspace above this chunk
        if (Math.random() < 0.65) {
            const ringX = worldOffsetX + (Math.random() - 0.5) * (size * 0.7);
            const ringZ = worldOffsetZ + (Math.random() - 0.5) * (size * 0.7);
            const groundY = Math.max(this.seaLevel, this.getHeight(ringX, ringZ));
            const ringY = Math.max(groundY + 45, 65 + Math.random() * 85);

            const ringMesh = new THREE.Mesh(this.ringGeo, this.ringMat);
            ringMesh.position.set(ringX, ringY, ringZ);
            ringMesh.rotation.y = Math.random() * Math.PI;

            // Small glowing crystal in the center of the ring
            const crystalGeo = new THREE.OctahedronGeometry(2);
            const crystalMat = new THREE.MeshBasicMaterial({ color: 0x00ffff });
            const crystal = new THREE.Mesh(crystalGeo, crystalMat);
            ringMesh.add(crystal);

            const ringObj = {
                mesh: ringMesh,
                crystal: crystal,
                x: ringX,
                y: ringY,
                z: ringZ,
                radius: 10.5,
                collected: false
            };

            this.scene.add(ringMesh);
            this.rings.push(ringObj);
            chunkData.rings.push(ringObj);
        }

        this.chunks.set(key, chunkData);
    }

    removeChunk(key) {
        const chunk = this.chunks.get(key);
        if (!chunk) return;

        this.scene.remove(chunk.mesh);
        chunk.mesh.geometry.dispose();

        this.scene.remove(chunk.water);
        chunk.water.geometry.dispose();

        // Remove decorations
        chunk.decorations.forEach(dec => {
            this.scene.remove(dec);
        });

        // Remove rings belonging to chunk
        chunk.rings.forEach(r => {
            this.scene.remove(r.mesh);
            const idx = this.rings.indexOf(r);
            if (idx !== -1) this.rings.splice(idx, 1);
        });

        this.chunks.delete(key);
    }

    update(playerX, playerZ, delta) {
        const curCX = Math.floor(playerX / this.chunkSize);
        const curCZ = Math.floor(playerZ / this.chunkSize);

        const neededKeys = new Set();

        // Gereken chunk'ları belirle; eksikleri kuyruğa ekle (kare başına en fazla N inşa)
        for (let dx = -this.viewDistance; dx <= this.viewDistance; dx++) {
            for (let dz = -this.viewDistance; dz <= this.viewDistance; dz++) {
                const cx = curCX + dx;
                const cz = curCZ + dz;
                const key = `${cx},${cz}`;
                neededKeys.add(key);
                if (!this.chunks.has(key) && !this.pendingKeys.has(key)) {
                    this.pendingKeys.add(key);
                    // Oyuncuya yakın olan önce inşa edilsin
                    this.pendingChunks.push({ cx, cz, d: dx * dx + dz * dz });
                }
            }
        }

        // Kuyruğu yakınlığa göre sırala (ucuz: genelde kısa liste)
        if (this.pendingChunks.length > 1) {
            this.pendingChunks.sort((a, b) => a.d - b.d);
        }

        let built = 0;
        while (built < this.maxChunksPerFrame && this.pendingChunks.length > 0) {
            const next = this.pendingChunks.shift();
            const key = `${next.cx},${next.cz}`;
            this.pendingKeys.delete(key);
            if (!this.chunks.has(key) && neededKeys.has(key)) {
                this.createChunk(next.cx, next.cz);
                built++;
            }
        }

        // Uzak chunk'ları buda (kare başına sınırlı sayıda)
        let pruned = 0;
        for (const [key, chunk] of this.chunks.entries()) {
            if (!neededKeys.has(key)) {
                this.removeChunk(key);
                if (++pruned >= this.maxPrunePerFrame) break;
            }
        }

        // Animate floating rings
        const time = Date.now() * 0.003;
        for (let i = 0; i < this.rings.length; i++) {
            const r = this.rings[i];
            if (!r.collected) {
                r.mesh.rotation.y += delta * 1.2;
                r.crystal.rotation.x += delta * 2.0;
                r.crystal.rotation.z += delta * 1.5;
                r.mesh.position.y = r.y + Math.sin(time + r.x * 0.05) * 2.5;
            }
        }
    }

    // Açılış yüklemesi için eşzamanlı tam inşa (yükleme ekranında bir kez çağrılır)
    warmup(playerX, playerZ) {
        const curCX = Math.floor(playerX / this.chunkSize);
        const curCZ = Math.floor(playerZ / this.chunkSize);
        for (let dx = -this.viewDistance; dx <= this.viewDistance; dx++) {
            for (let dz = -this.viewDistance; dz <= this.viewDistance; dz++) {
                this.createChunk(curCX + dx, curCZ + dz);
            }
        }
        this.pendingChunks.length = 0;
        this.pendingKeys.clear();
    }

    // =========================================================================
    // 5. CRATER EROSION & TREE DEMOLITION ENGINE ("Ağaçları Patlatma & Yerleri Aşındırma")
    // =========================================================================
    createTreeStump(pos, trunkRadius = 4.5) {
        const stump = new THREE.Group();
        const r = Math.max(2.8, trunkRadius * 0.85);
        const h = 3.8;
        const geo = new THREE.CylinderGeometry(r * 0.75, r * 1.15, h, 7);
        const mesh = new THREE.Mesh(geo, this.charredWoodMat);
        mesh.position.y = h * 0.5;
        stump.add(mesh);

        const capGeo = new THREE.CircleGeometry(r * 0.72, 7);
        capGeo.rotateX(-Math.PI / 2);
        const cap = new THREE.Mesh(capGeo, this.charredHeartMat);
        cap.position.y = h + 0.02;
        stump.add(cap);

        stump.position.copy(pos);
        return stump;
    }

    checkTreeHit(fireballPos, radius = 3.5) {
        // Quick rejection: trees only exist between sea level and timberline (max ~235m)
        if (fireballPos.y > 235 || fireballPos.y < this.seaLevel - 5) return null;

        const cx = Math.floor(fireballPos.x / this.chunkSize);
        const cz = Math.floor(fireballPos.z / this.chunkSize);

        for (let dx = -1; dx <= 1; dx++) {
            for (let dz = -1; dz <= 1; dz++) {
                const chunk = this.chunks.get(`${cx + dx},${cz + dz}`);
                if (!chunk || !chunk.trees) continue;

                for (let i = 0; i < chunk.trees.length; i++) {
                    const tree = chunk.trees[i];
                    if (!tree || tree.userData.destroyed) continue;

                    const tPos = tree.userData.position;
                    const dY = fireballPos.y - tPos.y;

                    // Fast vertical bounds check
                    if (dY < -1.0 || dY > tree.userData.height + 4.0) continue;

                    const dX = fireballPos.x - tPos.x;
                    const dZ = fireballPos.z - tPos.z;
                    const maxR = tree.userData.canopyRadius + radius;

                    // Fast bounding box rejection
                    if (Math.abs(dX) > maxR || Math.abs(dZ) > maxR) continue;

                    const distXZSq = dX * dX + dZ * dZ;

                    // Trunk direct hit
                    const trunkHitR = tree.userData.trunkRadius + radius;
                    if (distXZSq <= trunkHitR * trunkHitR) {
                        return tree;
                    }
                    // Canopy sprawling branches hit
                    if (dY >= tree.userData.height * 0.30 && distXZSq <= maxR * maxR) {
                        return tree;
                    }
                }
            }
        }
        return null;
    }

    destroyTree(tree, hitPos, colorHex) {
        if (!tree || tree.userData.destroyed) return;
        tree.userData.destroyed = true;

        // Spawn charred jagged tree stump in its place
        const stump = this.createTreeStump(tree.position, tree.userData.trunkRadius);
        this.scene.add(stump);
        if (tree.userData.chunkData && tree.userData.chunkData.decorations) {
            tree.userData.chunkData.decorations.push(stump);
        }

        // Smooth collapse animation: tree tilts and sinks into the earth while burning down
        const startRotX = tree.rotation.x;
        const startRotZ = tree.rotation.z;
        const fallDirX = (Math.random() - 0.5) * 1.4;
        const fallDirZ = (Math.random() - 0.5) * 1.4;
        let collapseTime = 0;
        const collapseDuration = 0.55;

        const animateCollapse = () => {
            collapseTime += 0.033;
            const progress = Math.min(1.0, collapseTime / collapseDuration);
            const ease = progress * progress;

            tree.rotation.x = startRotX + fallDirX * ease * 0.85;
            tree.rotation.z = startRotZ + fallDirZ * ease * 0.85;
            tree.position.y -= ease * 2.5;
            const s = Math.max(0.01, 1.0 - ease);
            tree.scale.set(s, s, s);

            if (progress < 1.0) {
                requestAnimationFrame(animateCollapse);
            } else {
                this.scene.remove(tree);
            }
        };
        requestAnimationFrame(animateCollapse);
    }

    applyCrater(hitX, hitY, hitZ, radius = 13.0, depth = 4.2) {
        // Record crater in array so getHeight immediately recognizes depression
        this.craters.push({
            x: hitX,
            z: hitZ,
            radius: radius,
            radiusSq: radius * radius,
            depth: depth
        });
        if (this.craters.length > 120) {
            this.craters.shift();
        }

        // Intersecting chunk coordinates
        const minCX = Math.floor((hitX - radius) / this.chunkSize);
        const maxCX = Math.floor((hitX + radius) / this.chunkSize);
        const minCZ = Math.floor((hitZ - radius) / this.chunkSize);
        const maxCZ = Math.floor((hitZ + radius) / this.chunkSize);

        for (let cx = minCX; cx <= maxCX; cx++) {
            for (let cz = minCZ; cz <= maxCZ; cz++) {
                const chunk = this.chunks.get(`${cx},${cz}`);
                if (!chunk || !chunk.mesh) continue;

                const geo = chunk.mesh.geometry;
                const posAttr = geo.attributes.position;
                const colAttr = geo.attributes.color;
                let modified = false;

                for (let i = 0; i < posAttr.count; i++) {
                    const vx = chunk.mesh.position.x + posAttr.getX(i);
                    const vz = chunk.mesh.position.z + posAttr.getZ(i);
                    const dx = vx - hitX;
                    const dz = vz - hitZ;
                    const d2 = dx * dx + dz * dz;

                    if (d2 < radius * radius) {
                        const dist = Math.sqrt(d2);
                        const factor = 1.0 - Math.pow(dist / radius, 2);
                        const drop = depth * factor;
                        const curY = posAttr.getY(i);
                        posAttr.setY(i, curY - drop);

                        // Scorch vertex colors into dark carbon ash with glowing magma rim
                        if (colAttr) {
                            const r = colAttr.getX(i);
                            const g = colAttr.getY(i);
                            const b = colAttr.getZ(i);
                            const scorch = Math.pow(factor, 0.7);
                            const newR = THREE.MathUtils.lerp(r * 0.12, 0.38, scorch * 0.45);
                            const newG = THREE.MathUtils.lerp(g * 0.10, 0.14, scorch * 0.25);
                            const newB = THREE.MathUtils.lerp(b * 0.08, 0.04, scorch * 0.12);
                            colAttr.setXYZ(i, newR, newG, newB);
                        }
                        modified = true;
                    }
                }

                if (modified) {
                    posAttr.needsUpdate = true;
                    if (colAttr) colAttr.needsUpdate = true;
                    geo.computeVertexNormals();
                }
            }
        }

        // Add charred ground scorch decal ring on the ground surface
        const decalGeo = new THREE.RingGeometry(0.5, radius * 0.90, 24);
        decalGeo.rotateX(-Math.PI / 2);
        const decal = new THREE.Mesh(decalGeo, this.scorchDecalMat);
        decal.position.set(hitX, hitY + 0.15, hitZ);
        this.scene.add(decal);

        const curChunk = this.chunks.get(`${Math.floor(hitX / this.chunkSize)},${Math.floor(hitZ / this.chunkSize)}`);
        if (curChunk) {
            curChunk.decorations.push(decal);
        }
    }
}

window.TerrainManager = TerrainManager;
