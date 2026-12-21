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
            this.permMod12[i] = this.perm[i] % 12;
        }
        this.grad3 = new Float32Array([
            1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0, 1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1, 0, 1, 1, 0, -1, 1, 0, 1, -1, 0,
            -1, -1,
        ]);
    }

    noise2D(xin, yin) {
        const F2 = 0.5 * (Math.sqrt(3.0) - 1.0);
        const G2 = (3.0 - Math.sqrt(3.0)) / 6.0;
        let n0 = 0,
            n1 = 0,
            n2 = 0;

        const s = (xin + yin) * F2;
        const i = Math.floor(xin + s);
        const j = Math.floor(yin + s);
        const t = (i + j) * G2;
        const X0 = i - t;
        const Y0 = j - t;
        const x0 = xin - X0;
        const y0 = yin - Y0;

        let i1, j1;
        if (x0 > y0) {
            i1 = 1;
            j1 = 0;
        } else {
            i1 = 0;
            j1 = 1;
        }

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
        this.chunkSegments = 44;
        this.viewDistance = 3; // 7x7 active chunk grid (49 chunks covering 3500m x 3500m for epic environmental scale)
        this.chunks = new Map();

        // Shared materials
        this.terrainMaterial = new THREE.MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.85,
            metalness: 0.1,
            flatShading: true,
        });

        this.forest = new Forest();
        this.treeOrigin = new THREE.Vector2(Infinity, Infinity);
        this.batches = this.forest.shapes.map((nearGeo, i) => {
            const farGeo = this.forest.farShapes[i];
            return [false, true].map((near) => {
                const batch = new THREE.InstancedMesh(near ? nearGeo : farGeo, this.forest.material, near ? 512 : 4606);
                batch.count = 0;
                batch.castShadow = near;
                batch.receiveShadow = true;
                batch.frustumCulled = false;
                scene.add(batch);
                return batch;
            });
        });
        this.crystalGeo = new THREE.OctahedronGeometry(2);
        this.crystalMat = new THREE.MeshBasicMaterial({ color: 0xfef6af });
        // Ring geometry & material for collectible flight rings
        this.ringGeo = new THREE.TorusGeometry(9.5, 1.3, 8, 20);
        this.ringMat = new THREE.MeshStandardMaterial({
            color: 0xffd700,
            emissive: 0xff9900,
            emissiveIntensity: 0.7,
            metalness: 0.9,
            roughness: 0.2,
        });

        this.rings = []; // Active collectible rings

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
            flatShading: true,
        });

        this.charredHeartMat = new THREE.MeshBasicMaterial({
            color: 0x4a1808, // Smoldering inner heartwood ember
        });

        this.scorchDecalMat = new THREE.MeshBasicMaterial({
            color: 0x100a08, // Dark ash scorch decal
            transparent: true,
            opacity: 0.85,
            depthWrite: false,
            side: THREE.DoubleSide,
        });
    }

    getBiomeAt(x, z, y = this.getHeight(x, z)) {
        if (y < 21) return { id: 'ocean', name: 'Ayna Körfezi' };
        if (y > 178) return { id: 'tundra', name: 'Kırık Zirveler' };
        const wet = this.noise.noise2D(x * 0.0011, z * 0.0011);
        if (wet > 0.32) return { id: 'valley', name: 'Meşe Vadisi' };
        if (wet < -0.32) return { id: 'autumn', name: 'Bakır Ormanı' };
        return { id: 'redwood', name: 'Sis Sedirleri' };
    }

    getHeight(x, z) {
        // Domain-warped ridges on either shore of a winding glacial inlet.
        const n = this.noise;
        const u = x + 118 * n.noise2D(x * 0.00091, z * 0.00091);
        const v = z + 97 * n.noise2D(z * 0.00117, x * 0.00117);
        const river = Math.abs(u - 174 * Math.sin(v * 0.0022));
        const shore = THREE.MathUtils.smoothstep(river, 145, 580);
        const ridge = 1 - Math.abs(n.noise2D(u * 0.00102 + 3, v * 0.00069 + 19));
        const strata = 1 - Math.abs(n.noise2D(u * 0.0033 - 22, v * 0.0025));
        const outcrop = n.noise2D(u * 0.007, v * 0.007) * 8 + n.noise2D(x * 0.018, z * 0.018) * 2.8;
        const range = (62 + ridge * ridge * (195 + 91 * strata) + strata * 63) * shore;
        const coast = n.noise2D(u * 0.0028, v * 0.0028) * 39;
        const d = Math.hypot(x, z);
        const island = 101 * (1 - THREE.MathUtils.smoothstep(d, 21, 139));
        let landH = -19 + range + coast + outcrop + island;
        landH = THREE.MathUtils.lerp(84, landH, THREE.MathUtils.smoothstep(d, 26, 77));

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

    getLaunchPoint() {
        return { x: 0, z: 0 };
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
        }
        geo.computeVertexNormals();
        const normal = geo.attributes.normal;
        const grass = new THREE.Color(0x4b733b),
            rock = new THREE.Color(0x484459);
        const col = new THREE.Color(),
            snow = new THREE.Color(0xf3f4fd),
            sand = new THREE.Color(0xe1b879);
        for (let i = 0; i < count; i++) {
            const y = pos.getY(i),
                slope = 1 - normal.getY(i);
            const grain = this.noise.noise2D((pos.getX(i) + worldOffsetX) * 0.014, (pos.getZ(i) + worldOffsetZ) * 0.014);
            col.copy(grass).multiplyScalar(0.84 + 0.25 * grain);
            col.lerp(sand, 1 - THREE.MathUtils.smoothstep(y, 19, 31));
            col.lerp(rock, THREE.MathUtils.smoothstep(y + slope * 384 + grain * 18, 103, 214));
            col.lerp(snow, THREE.MathUtils.smoothstep(y - slope * 150 + grain * 38, 192, 251));
            col.multiplyScalar(0.88 + 0.12 * Math.sin(y * 0.29 + grain) + grain * 0.09);
            col.toArray(colors, i * 3);
        }

        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        pos.needsUpdate = true;
        geo.computeVertexNormals();

        const mesh = new THREE.Mesh(geo, this.terrainMaterial);
        mesh.position.set(worldOffsetX, 0, worldOffsetZ);
        mesh.receiveShadow = true;
        this.scene.add(mesh);

        const chunkData = { mesh, decorations: [], trees: [], rings: [] };
        let seed = (Math.imul(cx, 726931) ^ Math.imul(cz, 669173) ^ 78419) >>> 0;
        const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
        for (let j = 0; j < 94; j++) {
            const x = worldOffsetX + (random() - 0.5) * size,
                z = worldOffsetZ + (random() - 0.5) * size;
            const y = this.getHeight(x, z);
            if (y < 23 || y > 192 || Math.hypot(x, z) < 65) continue;
            const gradient = Math.abs(this.getHeight(x + 6, z) - y) + Math.abs(this.getHeight(x, z + 6) - y);
            if (gradient > 8 || this.noise.noise2D(x * 0.007, z * 0.007) < -0.42) continue;
            const biome = this.getBiomeAt(x, z, y).id;
            const kind = y > 138 ? 1 : biome === 'autumn' ? 3 : biome === 'valley' ? 2 : 0;
            const height = (kind === 0 ? 55 : kind === 1 ? 27 : 35) * (0.54 + random() * 0.78);
            const variant = Math.floor(random() * 3);
            const tree = this.forest.plant(kind, height, variant);
            tree.position.set(x, y - 1, z);
            tree.rotation.y = random() * 6.283;
            tree.userData = {
                isTree: true,
                variety: kind * 3 + variant,
                height,
                trunkRadius: height * 0.057,
                canopyRadius: height * (kind < 2 ? 0.19 : 0.36),
                position: tree.position.clone(),
                destroyed: false,
                chunkData,
            };
            tree.updateMatrix();
            chunkData.decorations.push(tree);
            chunkData.trees.push(tree);
        }

        // A traversable line through the fjord and scattered rings in the hills.
        if (cx === 0 || random() < 0.82) {
            const ringX = cx === 0 ? 0 : worldOffsetX + (random() - 0.5) * (size * 0.7);
            const ringZ = cx === 0 ? worldOffsetZ - 182 : worldOffsetZ + (random() - 0.5) * (size * 0.7);
            const groundY = Math.max(this.seaLevel, this.getHeight(ringX, ringZ));
            const ringY = cx === 0 ? Math.max(groundY + 30, 106) : Math.max(groundY + 45, 65 + random() * 85);

            const ringMesh = new THREE.Mesh(this.ringGeo, this.ringMat);
            ringMesh.position.set(ringX, ringY, ringZ);
            ringMesh.rotation.y = random() * Math.PI;

            // Small glowing crystal in the center of the ring
            const crystalGeo = this.crystalGeo;
            const crystalMat = this.crystalMat;
            const crystal = new THREE.Mesh(crystalGeo, crystalMat);
            ringMesh.add(crystal);

            const ringObj = {
                mesh: ringMesh,
                crystal: crystal,
                x: ringX,
                y: ringY,
                z: ringZ,
                radius: 10.5,
                collected: false,
            };

            this.scene.add(ringMesh);
            this.rings.push(ringObj);
            chunkData.rings.push(ringObj);
        }

        this.chunks.set(key, chunkData);
        this.treeDirty=true;
    }

    removeChunk(key) {
        const chunk = this.chunks.get(key);
        if (!chunk) return;

        this.scene.remove(chunk.mesh);
        chunk.mesh.geometry.dispose();

        // Remove decorations
        chunk.decorations.forEach((dec) => {
            this.scene.remove(dec);
            if (!dec.userData.isTree) dec.traverse((o) => o.geometry?.dispose());
        });

        // Remove rings belonging to chunk
        chunk.rings.forEach((r) => {
            this.scene.remove(r.mesh);
            const idx = this.rings.indexOf(r);
            if (idx !== -1) this.rings.splice(idx, 1);
        });

        this.chunks.delete(key);
        this.treeDirty = true;
    }

    refreshForest(x, z) {
        if (!this.treeDirty && Math.hypot(x - this.treeOrigin.x, z - this.treeOrigin.y) < 55) return;
        this.treeDirty = false;
        this.treeOrigin.set(x, z);
        for (const layers of this.batches) for (const b of layers) b.count = 0;
        for (const chunk of this.chunks.values())
            for (const tree of chunk.trees) {
                if (tree.userData.destroyed) continue;
                const d = Math.hypot(tree.position.x - x, tree.position.z - z);
                if (d > 1280) continue;
                const layers = this.batches[tree.userData.variety];
                const batch = layers[d < 185 ? 1 : 0];
                if (batch.count < batch.instanceMatrix.count) {
                    batch.setMatrixAt(batch.count++, tree.matrix);
                }
            }
        for (const layers of this.batches)
            for (const b of layers) {
                b.visible = b.count > 0;
                if (b.visible) {
                    b.instanceMatrix.updateRange.count = b.count * 16;
                    b.instanceMatrix.needsUpdate = true;
                }
            }
    }
    update(playerX, playerZ, delta) {
        const curCX = Math.round(playerX / this.chunkSize);
        const curCZ = Math.round(playerZ / this.chunkSize);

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

        this.refreshForest(playerX,playerZ);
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
        const curCX = Math.round(playerX / this.chunkSize);
        const curCZ = Math.round(playerZ / this.chunkSize);
        for (let dx = -this.viewDistance; dx <= this.viewDistance; dx++) {
            for (let dz = -this.viewDistance; dz <= this.viewDistance; dz++) {
                this.createChunk(curCX + dx, curCZ + dz);
            }
        }
        this.refreshForest(playerX,playerZ);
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

        const cx = Math.round(fireballPos.x / this.chunkSize);
        const cz = Math.round(fireballPos.z / this.chunkSize);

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
                    if (dY >= tree.userData.height * 0.3 && distXZSq <= maxR * maxR) {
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
        this.treeDirty=true;
        this.scene.add(tree);

        // Spawn charred jagged tree stump in its place
        const stump = this.createTreeStump(tree.position, tree.userData.trunkRadius);
        this.scene.add(stump);
        if (tree.userData.chunkData && tree.userData.chunkData.decorations) {
            tree.userData.chunkData.decorations.push(stump);
        }

        // Smooth collapse animation: tree tilts and sinks into the earth while burning down
        const originalScale = tree.scale.x;
        const startRotX = tree.rotation.x;
        const startRotZ = tree.rotation.z;
        const fallDirX = (Math.random() - 0.5) * 1.4;
        const fallDirZ = (Math.random() - 0.5) * 1.4;
        let collapseTime = 0;
        const collapseDuration = 0.55;

        const started = performance.now();
        const animateCollapse = () => {
            collapseTime = (performance.now() - started) / 1000;
            const progress = Math.min(1.0, collapseTime / collapseDuration);
            const ease = progress * progress;

            tree.rotation.x = startRotX + fallDirX * ease * 0.85;
            tree.rotation.z = startRotZ + fallDirZ * ease * 0.85;
            tree.position.y = tree.userData.position.y - ease * 10;
            const s = Math.max(0.01, 1.0 - ease);
            tree.scale.setScalar(s * originalScale);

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
            depth: depth,
        });
        if (this.craters.length > 120) {
            this.craters.shift();
        }

        // Intersecting chunk coordinates
        const minCX = Math.round((hitX - radius) / this.chunkSize);
        const maxCX = Math.round((hitX + radius) / this.chunkSize);
        const minCZ = Math.round((hitZ - radius) / this.chunkSize);
        const maxCZ = Math.round((hitZ + radius) / this.chunkSize);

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
                            const newG = THREE.MathUtils.lerp(g * 0.1, 0.14, scorch * 0.25);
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
        const decalGeo = new THREE.RingGeometry(0.5, radius * 0.9, 24);
        decalGeo.rotateX(-Math.PI / 2);
        const decal = new THREE.Mesh(decalGeo, this.scorchDecalMat);
        decal.position.set(hitX, hitY + 0.15, hitZ);
        this.scene.add(decal);

        const curChunk = this.chunks.get(`${Math.round(hitX / this.chunkSize)},${Math.round(hitZ / this.chunkSize)}`);
        if (curChunk) {
            curChunk.decorations.push(decal);
        }
    }
}

window.TerrainManager = TerrainManager;
