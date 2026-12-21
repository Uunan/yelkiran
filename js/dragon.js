/**
 * dragon.js - Procedural 3D Animated Dragon Model
 * Built with Three.js geometries, articulated wings, animated tail, horns, and fire mouth point.
 */

const _V_UP = (typeof THREE !== 'undefined') ? new THREE.Vector3(0, 1, 0) : null;
const _V_TEMP1 = (typeof THREE !== 'undefined') ? new THREE.Vector3() : null;
const _V_TEMP2 = (typeof THREE !== 'undefined') ? new THREE.Vector3() : null;
const _V_TEMP3 = (typeof THREE !== 'undefined') ? new THREE.Vector3() : null;
const _V_TEMP4 = (typeof THREE !== 'undefined') ? new THREE.Vector3() : null;
const _V_BONE = (typeof THREE !== 'undefined') ? new THREE.Vector3() : null;
const _V_TIP = (typeof THREE !== 'undefined') ? new THREE.Vector3() : null;
const _V_FWD = (typeof THREE !== 'undefined') ? new THREE.Vector3() : null;
const _V_MOUTH = (typeof THREE !== 'undefined') ? new THREE.Vector3() : null;
const _Q_HEAD = (typeof THREE !== 'undefined') ? new THREE.Quaternion() : null;

class Dragon {
    constructor() {
        this.group = new THREE.Group();
        this.flapPhase = 0;
        this.tailPhase = 0;
        this.lastFlapSign = 1;

        // Gliding & Flap Mechanics ("Hiç gaz vermeyince süzülsün, arada bir kanat çırpsın, smooth olsun")
        this.glideWeight = 1.0; // 0 = full continuous boost flap, 1 = majestic glide
        this.autoFlapPhase = 0;
        this.lastAutoFlapSign = 1;

        // Aerodynamic Bullet Dive Folding ("Mermi gibi dalış")
        this.bulletTuck = 0; // 0 = fully spread wings, 1 = tightly folded bullet/falcon stoop

        // Neck & Head look damping
        this.neckYaw = 0;
        this.neckPitch = 0;

        // Air micro-turbulence phase
        this.airTime = 0;

        // Locomotion state machine & Ground posture ("Yerde yürüyebilme, zıplama, uçma")
        this.locomotionMode = 'flying'; // 'flying' or 'ground'
        this.groundFoldWeight = 0;      // 0 = in flight, 1 = grounded resting wings
        this.walkCycle = 0;
        this.lastStepIdx = 0;
        this.legs = {};

        // Terrain reference & Dynamic Wing Ground Drag Physics ("Yerde sürünsün kanadı fizik motoruyla")
        this.terrain = null;
        this.leftWingPhysicsLift = 0;
        this.rightWingPhysicsLift = 0;
        this.leftWingPhysicsDrag = 0;
        this.rightWingPhysicsDrag = 0;
        this.wingGroundContacts = []; // Array of { position: THREE.Vector3, speed: number } for trailing ground dust

        // Materials with rich specular & faceted low-poly dragon scales
        this.scaleMat = new THREE.MeshStandardMaterial({
            color: 0x8b1e1e, // Crimson dragon scales
            roughness: 0.42,
            metalness: 0.32,
            flatShading: true
        });

        this.bellyMat = new THREE.MeshStandardMaterial({
            color: 0xd4af37, // Golden ivory ventral dragon armor plates
            roughness: 0.48,
            metalness: 0.25,
            flatShading: true
        });

        this.wingSkinMat = new THREE.MeshStandardMaterial({
            color: 0x5a1010, // Leathery double-sided wing membrane
            roughness: 0.65,
            metalness: 0.12,
            side: THREE.DoubleSide,
            flatShading: true
        });

        this.hornMat = new THREE.MeshStandardMaterial({
            color: 0x1f1917, // Polished obsidian bone horns & talons
            roughness: 0.25,
            metalness: 0.52,
            flatShading: true
        });

        this.eyeMat = new THREE.MeshStandardMaterial({
            color: 0xffaa00, // Fiery glowing dragon eyes
            emissive: 0xff7700,
            emissiveIntensity: 0.95,
            roughness: 0.2,
            metalness: 0.8
        });

        // Independent materials per dragon instance
        this.scaleMat = this.scaleMat.clone();
        this.wingSkinMat = this.wingSkinMat.clone();
        this.eyeMat = this.eyeMat.clone();
        this.hornMat = this.hornMat.clone();
        this.bellyMat = this.bellyMat.clone();

        this.rider = null;
        this.customColors = {
            scale: 0x8b1e1e,
            wing: 0x5a1010,
            eye: 0xffaa00
        };

        this.buildModel();
    }

    setCustomization(options = {}) {
        if (options.scale !== undefined) {
            this.scaleMat.color.set(options.scale);
            this.customColors.scale = options.scale;
        }
        if (options.wing !== undefined) {
            this.wingSkinMat.color.set(options.wing);
            this.customColors.wing = options.wing;
        }
        if (options.eye !== undefined) {
            this.eyeMat.color.set(options.eye);
            this.eyeMat.emissive.set(options.eye);
            this.customColors.eye = options.eye;
        }
    }

    flashHit() {
        if (!this.scaleMat) return;
        this.scaleMat.emissive.setHex(0xff3333);
        this.scaleMat.emissiveIntensity = 0.85;
        setTimeout(() => {
            if (this.scaleMat) {
                this.scaleMat.emissive.setHex(0x000000);
                this.scaleMat.emissiveIntensity = 0;
            }
        }, 180);
    }

    // Elliptical sections [z, centre height, half width, half height].
    loft(sections, material = this.scaleMat) {
        const xyz = [], faces = [], sides = 10;
        sections.forEach(([z, y, w, h], row) => {
            for (let i = 0; i < sides; i++) {
                const angle = i * 2 * Math.PI / sides;
                xyz.push(w*Math.cos(angle), y+h*Math.sin(angle), z);
                const a = row*sides+i, b = row*sides+(i+1)%sides;
                if (row) faces.push(a-sides,b-sides,b, a-sides,b,a);
            }
        });
        const end = (sections.length-1)*sides;
        for (let i=1; i<sides-1; i++) faces.push(0,i+1,i, end,end+i,end+i+1);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
        geo.setIndex(faces);
        geo.computeVertexNormals();
        return new THREE.Mesh(geo,material);
    }

    buildModel() {
        this.body = this.loft([[-3.7,0.6,1,1],[-2.35,0.18,1.85,1.48],[-1,0,2,1.55],
            [0.6,0,1.66,1.32],[1.9,0,1.75,1.26],[3.6,0,1.04,0.94]]);
        this.body.position.set(0, 0, 0);
        this.group.add(this.body);

        // Segmented ventral belly armor plates (strictly under the belly, Y < -0.4, NEVER clips back)
        for (let b = 0; b < 5; b++) {
            const bz = -2.2 + b * 1.0;
            const bRadius = 1.3 - Math.abs(b - 2) * 0.15;
            const plateGeo = new THREE.BoxGeometry(bRadius * 1.4, 0.35, 0.75);
            const plate = new THREE.Mesh(plateGeo, this.bellyMat);
            plate.position.set(0, -0.95 + Math.sin(b * 0.6) * 0.08, bz);
            plate.rotation.x = 0.08 * (b - 2);
            this.group.add(plate);
        }

        // Spine spikes along dorsal back (+Y top)
        for (const i of [-2,-1,2]) {
            const h = 1.3 - Math.abs(i) * 0.18;
            const spikeGeo = new THREE.ConeGeometry(0.3, h, 4);
            const spike = new THREE.Mesh(spikeGeo, this.hornMat);
            spike.position.set(0, 1.25, i * 1.1);
            spike.rotation.x = -0.25;
            this.group.add(spike);
        }

        // --- 2. SOLID ARTICULATED NECK & HEAD ---
        this.neckGroup = new THREE.Group();
        this.neckGroup.position.set(0, 0.35, -3.0);

        this.neckGroup.add(this.loft([[-2.95,2.46,0.68,0.68],[-2.1,2,0.85,0.94],
            [-1.48,1.3,1.02,1.12],[-0.65,0.7,1.19,1.3],[0.6,0.14,1.44,1.26]]));

        // Neck crest spikes
        for (let n = 0; n < 2; n++) {
            const nSpike = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.85, 4), this.hornMat);
            nSpike.position.set(0, 1.3 + n * 0.9, -0.8 - n * 0.8);
            nSpike.rotation.x = -0.3;
            this.neckGroup.add(nSpike);
        }

        // Head Group (solidly mounted on neckGroup)
        this.headGroup = new THREE.Group();
        this.headGroup.position.set(0, 2.5, -2.5);

        this.headGroup.add(this.loft([[-3.12,-0.08,0.42,0.27],[-2.74,-0.04,0.64,0.38],
            [-1.8,0,0.64,0.39],[-1.12,0.12,1,0.66],[-0.35,0.16,1.12,0.84],[0.66,0.04,0.74,0.63]]));
        this.jawGroup = new THREE.Group();
        this.jawGroup.position.set(0,-0.36,-0.65);
        this.jawGroup.add(this.loft([[-2.4,0,0.39,0.09],[-1.8,-0.07,0.58,0.17],
            [0,-0.1,0.76,0.29]],this.bellyMat));
        this.headGroup.add(this.jawGroup);
        for (const side of [-1, 1]) {
            const detail = (x,y,z,w,h,d,mat) => {
                const mesh = new THREE.Mesh(new THREE.SphereGeometry(1,8,6),mat);
                mesh.position.set(side*x,y,z);
                mesh.scale.set(w,h,d);
                mesh.rotation.y = side*0.28;
                mesh.rotation.x = -0.24;
                this.headGroup.add(mesh);
            };
            detail(0.92,0.24,-1.04,0.165,0.23,0.39,this.hornMat);
            detail(1.01,0.24,-1.08,0.14,0.155,0.28,this.eyeMat);
            detail(1.14,0.24,-1.1,0.035,0.13,0.045,this.hornMat);
            detail(0.42,0.2,-2.82,0.12,0.07,0.16,this.hornMat);
            detail(0.84,0.47,-1,0.24,0.14,0.58,this.scaleMat);
        }

        // 4-Horn Crown (sweeping backward gracefully)
        const hornL = this.createHorn(-0.75);
        const hornR = this.createHorn(0.75);
        this.headGroup.add(hornL);
        this.headGroup.add(hornR);

        // Mouth emitter anchor (for fireball shooting & flame effects)
        this.mouthPoint = new THREE.Object3D();
        this.mouthPoint.position.set(0, -0.15, -3.2);
        this.headGroup.add(this.mouthPoint);

        this.neckGroup.add(this.headGroup);
        this.group.add(this.neckGroup);

        // --- 3. MAJESTIC SCALLOPED DRAGON WINGS ---
        this.leftWing = this.createWing(1);
        this.rightWing = this.createWing(-1);
        this.leftWing.position.set(1.4, 0.8, -0.7);
        this.rightWing.position.set(-1.4, 0.8, -0.7);
        this.group.add(this.leftWing);
        this.group.add(this.rightWing);

        // --- 4. 5-SEGMENTED ARTICULATED TAIL ---
        this.tailSegments = [];
        let parentJoint = this.group;
        let attachZ = 3.2;

        for (let i = 0; i < 5; i++) {
            const joint = new THREE.Group();
            joint.position.set(0, 0, attachZ);

            const segRadius = 1.3 * (1 - (i / 5) * 0.72);
            const segLength = 1.95;
            const segGeo = new THREE.CylinderGeometry(segRadius - 0.18, segRadius, segLength + 0.20, 9);
            segGeo.rotateX(Math.PI / 2);

            const segMesh = new THREE.Mesh(segGeo, this.scaleMat);
            segMesh.position.set(0, 0, segLength * 0.5);
            joint.add(segMesh);

            // Tail spine
            const tailSpike = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.8, 4), this.hornMat);
            tailSpike.position.set(0, segRadius * 0.85, segLength * 0.4);
            tailSpike.rotation.x = 0.62;
            tailSpike.scale.setScalar(1 - i * 0.13);
            joint.add(tailSpike);

            parentJoint.add(joint);
            this.tailSegments.push(joint);
            parentJoint = joint;
            attachZ = segLength;
        }

        // Tail tip blade (flat horizontal aerodynamic elevator fin)
        const spadeGeo = new THREE.ConeGeometry(0.9, 2.2, 4);
        spadeGeo.rotateX(Math.PI / 2);
        const spade = new THREE.Mesh(spadeGeo, this.hornMat);
        spade.scale.set(1.5, 0.12, 1.0);
        spade.position.set(0, 0, 2.55);
        parentJoint.add(spade);

        // 4 Articulated quadruped legs for walking, jumping, and predatory flight tuck
        this.buildArticulatedLegs();
    }

    createHorn(xOffset) {
        const hornGroup = new THREE.Group();
        const side = Math.sign(xOffset);
        hornGroup.position.set(xOffset * 0.84, 0.5, 0);
        const base = new THREE.Vector3(), bend = new THREE.Vector3(side*0.44,0.68,1.08);
        const tip = new THREE.Vector3(side*0.55,1.52,2.2);
        hornGroup.add(this.createBoneBetween(base,bend,0.36,0.205,this.hornMat));
        hornGroup.add(this.createBoneBetween(bend,tip,0.205,0.008,this.hornMat));
        hornGroup.add(this.createBoneBetween(new THREE.Vector3(side*0.25,-0.46,-0.48),
            new THREE.Vector3(side*0.93,-0.05,0.96),0.24,0.01,this.hornMat));
        return hornGroup;
    }

    createBoneBetween(pA, pB, rStart, rEnd, mat) {
        const dir = new THREE.Vector3().subVectors(pB, pA);
        const len = dir.length();
        if (len < 0.001) return new THREE.Group();
        const geo = new THREE.CylinderGeometry(rEnd, rStart, len, 6);
        geo.translate(0, len * 0.5, 0);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.copy(pA);
        mesh.quaternion.setFromUnitVectors(_V_UP || new THREE.Vector3(0, 1, 0), dir.clone().normalize());
        mesh.userData.baseLen = len;
        return mesh;
    }

    updateBone(mesh, pA, pB) {
        if (!mesh) return;
        const dir = (_V_BONE || new THREE.Vector3()).subVectors(pB, pA);
        const len = dir.length();
        if (len < 0.001) {
            mesh.visible = false;
            return;
        }
        mesh.visible = true;
        mesh.position.copy(pA);
        const baseLen = mesh.userData.baseLen || len;
        mesh.scale.set(1, Math.max(0.01, len / baseLen), 1);
        mesh.quaternion.setFromUnitVectors(_V_UP || new THREE.Vector3(0, 1, 0), dir.normalize());
    }

    updateMembraneGeometry(membrane, landmarks) {
        if (!membrane || !membrane.geometry) return;
        const pos = membrane.geometry.attributes.position;
        if (!pos) return;

        pos.setXYZ(0, landmarks.shoulder.x, landmarks.shoulder.y, landmarks.shoulder.z);
        pos.setXYZ(1, landmarks.elbow.x,    landmarks.elbow.y,    landmarks.elbow.z);
        pos.setXYZ(2, landmarks.tip.x,      landmarks.tip.y,      landmarks.tip.z);
        pos.setXYZ(3, landmarks.d1.x,       landmarks.d1.y,       landmarks.d1.z);
        pos.setXYZ(4, landmarks.d2.x,       landmarks.d2.y,       landmarks.d2.z);
        pos.setXYZ(5, landmarks.d3.x,       landmarks.d3.y,       landmarks.d3.z);
        pos.setXYZ(6, landmarks.flank.x,    landmarks.flank.y,    landmarks.flank.z);

        // Scallops follow the moving ribs as the wing folds.
        for (let i = 0; i < 3; i++) {
            const a = i + 3, b = a + 1;
            pos.setXYZ(7+i, (pos.getX(a)+pos.getX(b))*0.5,
                (pos.getY(a)+pos.getY(b))*0.5 + 0.18,
                (pos.getZ(a)+pos.getZ(b))*0.4 + pos.getZ(1)*0.2);
        }
        pos.needsUpdate = true;
        membrane.geometry.computeVertexNormals();
        membrane.geometry.computeBoundingSphere();
    }

    createWing(side) {
        // side: 1 for left (+X), -1 for right (-X)
        const wingRoot = new THREE.Group();

        // 3D Anatomical Landmarks (strictly locked in flight plane)
        const pShoulder = new THREE.Vector3(0, 0, 0);
        const pElbow    = new THREE.Vector3(side * 4.6, 0.35, -0.2);
        const pTip      = new THREE.Vector3(side * 11.2, 0.10, 0.8);
        const pD1       = new THREE.Vector3(side * 9.8, -0.15, 3.8);
        const pD2       = new THREE.Vector3(side * 6.6, -0.15, 4.4);
        const pD3       = new THREE.Vector3(side * 3.4, -0.15, 3.6);
        const pFlank    = new THREE.Vector3(0, -0.10, 2.2);

        // 1. Muscular Leading Edge Bones (Cylinder joints locked to 3D landmarks)
        const upperArm = this.createBoneBetween(pShoulder, pElbow, 0.55, 0.38, this.scaleMat);
        const foreArm  = this.createBoneBetween(pElbow, pTip, 0.38, 0.22, this.scaleMat);
        wingRoot.add(upperArm);
        wingRoot.add(foreArm);

        // Hooked Thumb Claw at elbow bend
        const claw = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.0, 4), this.hornMat);
        claw.position.copy(pElbow);
        claw.rotation.set(Math.PI / 2.5, 0, -side * 0.3);
        wingRoot.add(claw);

        // Wing tip talon
        const tipClaw = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.8, 4), this.hornMat);
        tipClaw.position.copy(pTip);
        tipClaw.rotation.set(Math.PI / 3, 0, side * 0.4);
        wingRoot.add(tipClaw);

        // 2. Wing Struts / Rib Digits (Authentic bat-wing skeletal struts)
        const rib1 = this.createBoneBetween(pTip, pD1, 0.16, 0.08, this.scaleMat);
        const rib2 = this.createBoneBetween(pElbow, pD2, 0.20, 0.08, this.scaleMat);
        const rib3 = this.createBoneBetween(pElbow, pD3, 0.18, 0.08, this.scaleMat);
        wingRoot.add(rib1);
        wingRoot.add(rib2);
        wingRoot.add(rib3);

        // 3. Majestic Scalloped Bat-Wing Membrane (Built directly from 3D landmarks)
        const positions = new Float32Array([
            pShoulder.x, pShoulder.y, pShoulder.z, // 0
            pElbow.x,    pElbow.y,    pElbow.z,    // 1
            pTip.x,      pTip.y,      pTip.z,      // 2
            pD1.x,       pD1.y,       pD1.z,       // 3
            pD2.x,       pD2.y,       pD2.z,       // 4
            pD3.x,       pD3.y,       pD3.z,       // 5
            pFlank.x, pFlank.y, pFlank.z,
            0,0,0, 0,0,0, 0,0,0
        ]);
        const indices = [0,1,6, 1,5,9, 1,9,6, 1,4,8, 1,8,5, 1,3,7, 1,7,4, 1,2,3];
        if (side < 0) indices.reverse();

        const memGeo = new THREE.BufferGeometry();
        memGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        memGeo.setIndex(indices);
        memGeo.computeVertexNormals();

        const membrane = new THREE.Mesh(memGeo, this.wingSkinMat);
        this.updateMembraneGeometry(membrane, {shoulder:pShoulder, elbow:pElbow,
            tip:pTip, d1:pD1, d2:pD2, d3:pD3, flank:pFlank});
        wingRoot.add(membrane);

        // Landmarks and simulation state for Wing Ground Physics Engine ("Yerde sürünsün fizik motoruyla")
        wingRoot.userData = {
            side: side,
            upperArm: upperArm,
            foreArm: foreArm,
            claw: claw,
            tipClaw: tipClaw,
            rib1: rib1,
            rib2: rib2,
            rib3: rib3,
            membrane: membrane,
            baseLandmarks: {
                shoulder: pShoulder.clone(),
                elbow: pElbow.clone(),
                tip: pTip.clone(),
                d1: pD1.clone(),
                d2: pD2.clone(),
                d3: pD3.clone(),
                flank: pFlank.clone()
            },
            foldedLandmarks: {
                shoulder: pShoulder.clone(),
                elbow: new THREE.Vector3(side * 2.65, 1.55, 0.35),
                tip: new THREE.Vector3(side * 4.8, 0.48, 3.2),
                d1: new THREE.Vector3(side * 4.2, -1.1, 4.55),
                d2: new THREE.Vector3(side * 3.2, -1.3, 4.2),
                d3: new THREE.Vector3(side * 2.0, -1.0, 3.6),
                flank: new THREE.Vector3(0, -0.10, 2.0)
            },
            currentLandmarks: {
                shoulder: pShoulder.clone(),
                elbow: pElbow.clone(),
                tip: pTip.clone(),
                d1: pD1.clone(),
                d2: pD2.clone(),
                d3: pD3.clone(),
                flank: pFlank.clone()
            },
            isFolded: false,
            groundContactAmount: 0
        };

        return wingRoot;
    }

    // Procedural Wing Ground Collision & Dynamic Terrain Drag Physics Engine
    updateWingGroundPhysics(wing, side, delta, walkSpeed, terrain) {
        if (!wing || !wing.userData) return;
        const u = wing.userData;
        const base = u.baseLandmarks;
        const fold = u.foldedLandmarks;
        const curr = u.currentLandmarks;
        const foldWeight = this.groundFoldWeight || 0;

        // In full flight (airborne, foldWeight ~ 0): restore base landmarks cleanly
        if (foldWeight < 0.005) {
            if (u.isFolded) {
                u.isFolded = false;
                u.groundContactAmount = 0;
                for (const k in base) {
                    curr[k].copy(base[k]);
                }
                this.updateBone(u.upperArm, curr.shoulder, curr.elbow);
                this.updateBone(u.foreArm, curr.elbow, curr.tip);
                this.updateBone(u.rib1, curr.tip, curr.d1);
                this.updateBone(u.rib2, curr.elbow, curr.d2);
                this.updateBone(u.rib3, curr.elbow, curr.d3);
                if (u.claw) u.claw.position.copy(curr.elbow);
                if (u.tipClaw) {
                    u.tipClaw.position.copy(curr.tip);
                    const tipDir = (_V_TIP || new THREE.Vector3()).subVectors(curr.tip, curr.elbow).normalize();
                    if (tipDir.lengthSq() > 0.001) u.tipClaw.quaternion.setFromUnitVectors(_V_UP || new THREE.Vector3(0, 1, 0), tipDir);
                }
                this.updateMembraneGeometry(u.membrane, curr);
            }
            if (side > 0) {
                this.leftWingPhysicsLift = THREE.MathUtils.damp(this.leftWingPhysicsLift, 0, 10.0, delta);
                this.leftWingPhysicsDrag = THREE.MathUtils.damp(this.leftWingPhysicsDrag, 0, 10.0, delta);
            } else {
                this.rightWingPhysicsLift = THREE.MathUtils.damp(this.rightWingPhysicsLift, 0, 10.0, delta);
                this.rightWingPhysicsDrag = THREE.MathUtils.damp(this.rightWingPhysicsDrag, 0, 10.0, delta);
            }
            return;
        }

        u.isFolded = true;

        // 1. Calculate Target Folded Landmarks in wing local space
        for (const k in base) {
            curr[k].lerpVectors(base[k], fold[k], foldWeight);
        }

        // Ensure wing world matrix is up to date for world space queries
        wing.updateMatrixWorld(true);

        // 2. Sample world positions of trailing tips to detect terrain contact/penetration
        // (Elbow and shoulder are high on dragon torso, only tip, d1, d2, d3 reach down to terrain)
        const wTip = wing.localToWorld((_V_TEMP1 || new THREE.Vector3()).copy(curr.tip));
        const wD1  = wing.localToWorld((_V_TEMP2 || new THREE.Vector3()).copy(curr.d1));
        const wD2  = wing.localToWorld((_V_TEMP3 || new THREE.Vector3()).copy(curr.d2));
        const wD3  = wing.localToWorld((_V_TEMP4 || new THREE.Vector3()).copy(curr.d3));

        const sea = (terrain && terrain.seaLevel !== undefined) ? terrain.seaLevel : -999;
        const hTip = terrain ? Math.max(sea, terrain.getHeight(wTip.x, wTip.z)) : 0;
        const hD1  = terrain ? Math.max(sea, terrain.getHeight(wD1.x,  wD1.z))  : 0;
        const hD2  = terrain ? Math.max(sea, terrain.getHeight(wD2.x,  wD2.z))  : 0;
        const hD3  = terrain ? Math.max(sea, terrain.getHeight(wD3.x,  wD3.z))  : 0;

        const margin = 0.16; // Maintain clearance above terrain polygons to prevent clipping
        const penTip = (hTip + margin) - wTip.y;
        const penD1  = (hD1  + margin) - wD1.y;
        const penD2  = (hD2  + margin) - wD2.y;
        const penD3  = (hD3  + margin) - wD3.y;

        const maxPen = Math.max(0, penTip, penD1, penD2, penD3);
        const isTouching = (maxPen > 0 || penTip > -0.22 || penD1 > -0.22 || penD2 > -0.22);
        const moving = Math.abs(walkSpeed) > 0.35;

        // 3. Whole-Wing Kinematic IK Lift: Elevates the wing root rotation to keep tips skimming terrain
        const targetLift = Math.min(0.65, maxPen * 0.28) * foldWeight;
        // Ground Drag Sweep: Pulls wings backward with ground friction when walking
        const targetDrag = (isTouching && moving)
            ? Math.min(0.24, Math.abs(walkSpeed) * 0.007) * Math.sign(walkSpeed) * foldWeight
            : 0;

        if (side > 0) {
            this.leftWingPhysicsLift = THREE.MathUtils.damp(this.leftWingPhysicsLift, targetLift, 14.0, delta);
            this.leftWingPhysicsDrag = THREE.MathUtils.damp(this.leftWingPhysicsDrag, targetDrag, 12.0, delta);
        } else {
            this.rightWingPhysicsLift = THREE.MathUtils.damp(this.rightWingPhysicsLift, targetLift, 14.0, delta);
            this.rightWingPhysicsDrag = THREE.MathUtils.damp(this.rightWingPhysicsDrag, targetDrag, 12.0, delta);
        }

        u.groundContactAmount = isTouching ? 1.0 : 0.0;

        // 4. Subtle Trailing Tip Flex & Ground Crawl ("Yerde sürünsün fizik motoruyla")
        // Flexible membrane tips curl gently upward & backward as they drag along terrain
        if (isTouching) {
            const contactAmount = Math.min(1.0, Math.max(0, (maxPen + 0.22) / 0.45));
            const flexUp = contactAmount * 0.35 * foldWeight;
            const flexBack = (moving ? Math.min(0.32, Math.abs(walkSpeed) * 0.011) : 0) * contactAmount * foldWeight;

            curr.tip.y += flexUp * 0.55;
            curr.d1.y  += flexUp * 0.75;
            curr.d2.y  += flexUp * 0.45;

            curr.tip.z += flexBack * 0.50;
            curr.d1.z  += flexBack * 0.70;
            curr.d2.z  += flexBack * 0.40;

            // Emit dynamic ground dust trails where wing tips drag on the terrain
            // (havuzlu obje: kare-başı tahsis yok)
            if (moving && Math.abs(walkSpeed) > 4.5 && this.wingGroundContacts.length < 4) {
                let slot = null;
                for (let k = 0; k < this.wingGroundContacts.length; k++) {
                    if (this.wingGroundContacts[k].used !== true) { slot = this.wingGroundContacts[k]; break; }
                }
                if (!slot) {
                    slot = { position: new THREE.Vector3(), speed: 0, used: false };
                    this.wingGroundContacts.push(slot);
                }
                slot.position.copy(wD1);
                slot.speed = Math.abs(walkSpeed);
                slot.used = true;
            }
        }

        // 5. Update skeletal bones & membrane mesh
        this.updateBone(u.upperArm, curr.shoulder, curr.elbow);
        this.updateBone(u.foreArm, curr.elbow, curr.tip);
        this.updateBone(u.rib1, curr.tip, curr.d1);
        this.updateBone(u.rib2, curr.elbow, curr.d2);
        this.updateBone(u.rib3, curr.elbow, curr.d3);

        if (u.claw) u.claw.position.copy(curr.elbow);
        if (u.tipClaw) {
            u.tipClaw.position.copy(curr.tip);
            const tipDir = (_V_TIP || new THREE.Vector3()).subVectors(curr.tip, curr.elbow).normalize();
            if (tipDir.lengthSq() > 0.001) u.tipClaw.quaternion.setFromUnitVectors(_V_UP || new THREE.Vector3(0, 1, 0), tipDir);
        }

        this.updateMembraneGeometry(u.membrane, curr);
    }

    buildArticulatedLegs() {
        this.legs = {};

        const legConfigs = [
            { key: 'fl', side: 1,  isFront: true,  x: 1.4,  y: -0.3, z: -1.2 },
            { key: 'fr', side: -1, isFront: true,  x: -1.4, y: -0.3, z: -1.2 },
            { key: 'rl', side: 1,  isFront: false, x: 1.5,  y: -0.2, z: 1.6 },
            { key: 'rr', side: -1, isFront: false, x: -1.5, y: -0.2, z: 1.6 }
        ];

        legConfigs.forEach(cfg => {
            const root = new THREE.Group();
            root.position.set(cfg.x, cfg.y, cfg.z);

            const thighLen = cfg.isFront ? 1.35 : 1.55;
            const thighGeo = new THREE.CylinderGeometry(0.24, 0.44, thighLen, 6);
            thighGeo.translate(0, -thighLen * 0.5, 0);
            const thighMesh = new THREE.Mesh(thighGeo, this.scaleMat);
            root.add(thighMesh);

            const knee = new THREE.Group();
            knee.position.set(0, -thighLen, 0);
            root.add(knee);

            const shinLen = cfg.isFront ? 1.25 : 1.45;
            const shinGeo = new THREE.CylinderGeometry(0.20, 0.32, shinLen, 6);
            shinGeo.translate(0, -shinLen * 0.5, 0);
            const shinMesh = new THREE.Mesh(shinGeo, this.scaleMat);
            knee.add(shinMesh);

            const foot = new THREE.Group();
            foot.position.set(0, -shinLen, 0);
            knee.add(foot);

            // Paw / Foot pad
            const padGeo = new THREE.BoxGeometry(0.48, 0.20, 0.65);
            const pad = new THREE.Mesh(padGeo, this.hornMat);
            pad.position.set(0, -0.10, -0.12);
            foot.add(pad);

            // 3 sharp talons
            [-0.15, 0, 0.15].forEach(tx => {
                const talonGeo = new THREE.ConeGeometry(0.08, 0.42, 4);
                talonGeo.rotateX(-Math.PI / 2.3);
                const talon = new THREE.Mesh(talonGeo, this.hornMat);
                talon.position.set(tx, -0.10, -0.45);
                foot.add(talon);
            });

            this.group.add(root);

            this.legs[cfg.key] = {
                root,
                knee,
                foot,
                side: cfg.side,
                isFront: cfg.isFront
            };
        });
    }

    update(delta, speedRatio, isBoosting, rollAngle, pitchAngle, isAutoFlapping = false, autoFlapProgress = 0, locomotionMode = 'flying', walkSpeed = 0, terrain = null) {
        this.airTime += delta;
        const activeTerrain = terrain || this.terrain;

        // Locomotion & Ground Wing Fold Transition
        this.locomotionMode = locomotionMode;
        const targetFold = (locomotionMode === 'ground') ? 1.0 : 0.0;
        this.groundFoldWeight = THREE.MathUtils.damp(this.groundFoldWeight || 0, targetFold, 4.0, delta);

        // Ground proximity calculation for low-altitude aerodynamics ("İrtifa 80'in altındaysa yere yakın varsayalım, kanat çırpmayı ona göre arttıralım")
        let groundProximity = 0;
        if (locomotionMode === 'flying' && activeTerrain) {
            const groundH = activeTerrain.getHeight(this.group.position.x, this.group.position.z);
            const effectiveFloor = Math.max(activeTerrain.seaLevel || 0, groundH);
            const currentAlt = Math.max(0, this.group.position.y - effectiveFloor);
            // 0 at altitude >= 80m, smoothly scaling up to 1.0 as altitude reaches surface (<= 5m)
            groundProximity = (currentAlt < 80.0) ? THREE.MathUtils.clamp((80.0 - currentAlt) / 75.0, 0, 1.0) : 0;
        }

        // 1. Determine Target Gliding Weight
        // If boosting: 0.0 (active powerful propulsion flap)
        // If climbing hard: 0.25 (flaps to gain height)
        // If low over terrain: blends toward power flapping to generate ground cushion lift!
        // Otherwise (cruising / coasting / auto-flapping): 1.0 (smoothly controlled via slowFlapStroke)
        let targetGlide = 1.0;
        if (isBoosting) {
            targetGlide = 0.0;
        } else if (pitchAngle > 0.42) {
            targetGlide = 0.35;
        } else if (groundProximity > 0.02) {
            // As altitude drops below 80, gliding decreases and continuous flapping increases
            targetGlide = THREE.MathUtils.lerp(1.0, 0.05, Math.pow(groundProximity, 0.75));
        }

        // Smooth easing between manual power flap and gliding
        this.glideWeight = THREE.MathUtils.damp(this.glideWeight, targetGlide, 2.8, delta);

        // 2. Active Power Flap Phase (frequency boosted near ground & during boost)
        const groundFreqBoost = groundProximity * 2.2;
        const flapFreq = (2.2 + speedRatio * 1.8 + groundFreqBoost) * (Math.PI * 2);
        this.flapPhase += delta * flapFreq;
        const powerFlapSin = Math.sin(this.flapPhase);

        // Play wing flap sound on downstroke (amplified frequency and volume when near ground)
        if (this.glideWeight < 0.65 && this.groundFoldWeight < 0.4) {
            if (powerFlapSin < -0.2 && this.lastFlapSign >= -0.2) {
                if (window.soundSystem) {
                    const flapVol = isBoosting ? 1.3 : (0.92 + groundProximity * 0.45);
                    window.soundSystem.playWingFlap(flapVol);
                }
            }
        }
        this.lastFlapSign = powerFlapSin;

        // 3. Smooth Natural Flap Engine ("İrtifa 80'in altındaysa kanat çırpması hem daha sık hem daha derin")
        let slowFlapStroke = 0;

        if (isAutoFlapping && autoFlapProgress > 0 && autoFlapProgress <= 1.0) {
            const freqMultiplier = 1.0 + groundProximity * 0.85;
            const currentFreq = THREE.MathUtils.lerp(1.45, 0.85, autoFlapProgress) * (Math.PI * 2) * freqMultiplier;
            this.autoFlapPhase += delta * currentFreq;

            const envelope = Math.sin(autoFlapProgress * Math.PI);
            // Flap stroke amplitude boosted when near ground (< 80m)
            const strokeAmp = 0.72 + groundProximity * 0.32;
            slowFlapStroke = Math.sin(this.autoFlapPhase) * envelope * strokeAmp;

            if (slowFlapStroke < -0.22 && this.lastAutoFlapSign >= -0.22 && this.groundFoldWeight < 0.4) {
                if (window.soundSystem) {
                    window.soundSystem.playWingFlap(0.88 + groundProximity * 0.48);
                }
            }
            this.lastAutoFlapSign = slowFlapStroke;
        } else {
            this.autoFlapPhase = 0;
            this.lastAutoFlapSign = 1;
        }

        // 4. Bullet Dive Aerodynamics ("Aşağı doğru dümdüz inince mermi gibi olcak")
        const diveDepth = Math.max(0, -pitchAngle);
        const normalizedDive = Math.min(1.0, diveDepth / 0.72);
        const boostMultiplier = isBoosting ? 1.45 : 1.0;
        const targetBulletTuck = (locomotionMode === 'ground') ? 0 : Math.min(1.0, normalizedDive * boostMultiplier);

        this.bulletTuck = THREE.MathUtils.damp(this.bulletTuck || 0, targetBulletTuck, 3.8, delta);

        // Aerodynamics & Posture
        const airTurbulence = Math.sin(this.airTime * 2.2) * 0.035;
        const glideDihedral = 0.07 + airTurbulence;

        // Normal gliding wing angles (when not in bullet tuck)
        const glideLeftZ = -(glideDihedral + slowFlapStroke) - (rollAngle * 0.32);
        const glideRightZ = (glideDihedral + slowFlapStroke) - (rollAngle * 0.32);

        // Manual Power Flapping angles (amplitude boosted when near ground for aerodynamic cushion)
        const groundAmpBoost = groundProximity * 0.32;
        const powerAmp = 0.60 + groundAmpBoost;
        const flapSuppression = 1.0 - this.bulletTuck * 0.85;
        const powerLeftZ = -powerFlapSin * powerAmp * flapSuppression;
        const powerRightZ = powerFlapSin * powerAmp * flapSuppression;

        // Base Wing Z Rotation (blend between boost flap and glide)
        const baseWingLeftZ = THREE.MathUtils.lerp(powerLeftZ, glideLeftZ, this.glideWeight);
        const baseWingRightZ = THREE.MathUtils.lerp(powerRightZ, glideRightZ, this.glideWeight);

        // Flight wing angles
        const flightWingLeftZ = THREE.MathUtils.lerp(baseWingLeftZ, -0.32, this.bulletTuck);
        const flightWingRightZ = THREE.MathUtils.lerp(baseWingRightZ, 0.32, this.bulletTuck);

        const bulletSweep = this.bulletTuck * 1.35;
        const baseSweep = isBoosting ? 0.12 : 0.0;
        const flightWingLeftY = THREE.MathUtils.lerp(-baseSweep, -bulletSweep, this.bulletTuck);
        const flightWingRightY = THREE.MathUtils.lerp(baseSweep, bulletSweep, this.bulletTuck);

        const normalAoA = pitchAngle * 0.12;
        const bulletAoA = 0.15;
        const flightWingLeftX = THREE.MathUtils.lerp(normalAoA, bulletAoA, this.bulletTuck);
        const flightWingRightX = THREE.MathUtils.lerp(normalAoA, bulletAoA, this.bulletTuck);

        const spanCompress = 1.0 - this.bulletTuck * 0.32;
        const streamElongate = 1.0 + this.bulletTuck * 0.18;
        const flightSpanX = spanCompress;
        const flightSpanY = 1.0 - this.bulletTuck * 0.12;
        const flightSpanZ = streamElongate;

        // Ground resting wing pose: wings fold vertically down along flanks and sweep backwards
        // leftWingPhysicsLift / rightWingPhysicsLift provide whole-wing terrain clearance
        // leftWingPhysicsDrag / rightWingPhysicsDrag provide ground friction trailing sweep
        const groundWingLeftZ = 0.48 + this.leftWingPhysicsLift;
        const groundWingRightZ = -0.48 - this.rightWingPhysicsLift;
        const groundWingLeftY = -0.62 - this.leftWingPhysicsDrag;
        const groundWingRightY = 0.62 + this.rightWingPhysicsDrag;
        const groundWingX = 0.18;
        const groundSpanX = 1.0;
        const groundSpanY = 1.0;
        const groundSpanZ = 1.0;

        this.leftWing.rotation.z = THREE.MathUtils.lerp(flightWingLeftZ, groundWingLeftZ, this.groundFoldWeight);
        this.rightWing.rotation.z = THREE.MathUtils.lerp(flightWingRightZ, groundWingRightZ, this.groundFoldWeight);
        this.leftWing.rotation.y = THREE.MathUtils.lerp(flightWingLeftY, groundWingLeftY, this.groundFoldWeight);
        this.rightWing.rotation.y = THREE.MathUtils.lerp(flightWingRightY, groundWingRightY, this.groundFoldWeight);
        this.leftWing.rotation.x = THREE.MathUtils.lerp(flightWingLeftX, groundWingX, this.groundFoldWeight);
        this.rightWing.rotation.x = THREE.MathUtils.lerp(flightWingRightX, groundWingX, this.groundFoldWeight);

        this.leftWing.scale.set(
            THREE.MathUtils.lerp(flightSpanX, groundSpanX, this.groundFoldWeight),
            THREE.MathUtils.lerp(flightSpanY, groundSpanY, this.groundFoldWeight),
            THREE.MathUtils.lerp(flightSpanZ, groundSpanZ, this.groundFoldWeight)
        );
        this.rightWing.scale.copy(this.leftWing.scale);

        // 5. 4 Articulated Quadruped Legs & Walking Gait
        if (this.legs) {
            const isGrounded = (locomotionMode === 'ground');
            const moving = Math.abs(walkSpeed) > 0.4;

            if (isGrounded && moving) {
                this.walkCycle += delta * Math.abs(walkSpeed) * 0.28;

                // Play footstep sound on step phase transition
                if (this.groundFoldWeight > 0.6) {
                    const stepIdx = Math.floor((this.walkCycle / Math.PI) * 2);
                    if (stepIdx !== this.lastStepIdx) {
                        this.lastStepIdx = stepIdx;
                        if (window.soundSystem && window.soundSystem.playFootstep) {
                            window.soundSystem.playFootstep();
                        }
                    }
                }
            }

            const legKeys = ['fl', 'fr', 'rl', 'rr'];
            for (let k = 0; k < legKeys.length; k++) {
                const key = legKeys[k];
                const leg = this.legs[key];
                if (!leg) continue;

                // Flight tucked angles (predatory bird / dragon flight tuck)
                const flightRootX = leg.isFront ? 0.88 : 1.05;
                const flightKneeX = leg.isFront ? -1.15 : -1.25;
                const flightFootX = leg.isFront ? 0.45 : 0.50;
                const flightRootZ = leg.side * (leg.isFront ? 0.16 : 0.22);
                const groundRootZ = leg.side * (leg.isFront ? 0.12 : 0.15);

                // Ground quadruped diagonal walk angles
                // FL & RR in sync (phase 0), FR & RL in sync (phase PI)
                const phase = (key === 'fl' || key === 'rr') ? 0 : Math.PI;
                const cycle = this.walkCycle + phase;
                const strideIntensity = moving ? Math.min(0.55, Math.abs(walkSpeed) * 0.032) * Math.sign(walkSpeed) : 0;
                const liftIntensity = moving ? Math.max(0, -Math.sin(cycle)) * 0.35 : 0;
                const stride = Math.sin(cycle) * strideIntensity;

                let targetRootX, targetKneeX, targetFootX;
                if (leg.isFront) {
                    targetRootX = 0.22 + stride;
                    targetKneeX = -0.55 + liftIntensity;
                    targetFootX = 0.33 - stride * 0.5;
                } else {
                    targetRootX = -0.18 - stride;
                    targetKneeX = 0.55 + liftIntensity;
                    targetFootX = -0.37 + stride * 0.5;
                }

                // Smooth blend between flight tuck and ground standing/walking
                leg.root.rotation.x = THREE.MathUtils.lerp(flightRootX, targetRootX, this.groundFoldWeight);
                leg.root.rotation.z = THREE.MathUtils.lerp(flightRootZ, groundRootZ, this.groundFoldWeight);
                leg.knee.rotation.x = THREE.MathUtils.lerp(flightKneeX, targetKneeX, this.groundFoldWeight);
                leg.foot.rotation.x = THREE.MathUtils.lerp(flightFootX, targetFootX, this.groundFoldWeight);
            }
        }

        // 6. Body Aerodynamic Lift & Ground Walking Bob (%20 more lift bobbing)
        const powerBob = Math.sin(this.flapPhase) * 0.22;
        const autoFlapBob = -slowFlapStroke * 0.42 + Math.sin(this.airTime * 2.0) * 0.05;
        const baseBob = THREE.MathUtils.lerp(powerBob, autoFlapBob, this.glideWeight);
        const flightBodyY = THREE.MathUtils.lerp(baseBob, 0, this.bulletTuck * 0.7);
        const groundBodyBob = Math.abs(Math.cos(this.walkCycle)) * 0.14 * Math.min(1.0, Math.abs(walkSpeed) * 0.06);
        this.body.position.y = THREE.MathUtils.lerp(flightBodyY, groundBodyBob, this.groundFoldWeight);

        // 7. Articulated Neck & Responsive Head
        this.neckYaw = THREE.MathUtils.damp(this.neckYaw, rollAngle * 0.42 * (1.0 - this.bulletTuck * 0.6), 4.5, delta);
        this.neckPitch = THREE.MathUtils.damp(this.neckPitch, -pitchAngle * 0.32 + (isAutoFlapping ? 0.04 : 0), 4.0, delta);

        if (this.neckGroup) {
            const groundNeckBob = Math.sin(this.walkCycle) * 0.08 * Math.min(1.0, Math.abs(walkSpeed) * 0.06);
            const flightNeckPitch = this.neckPitch * 0.45 + Math.sin(this.airTime * 1.8) * 0.02;
            const flightNeckPitchFinal = THREE.MathUtils.lerp(flightNeckPitch, 0.05, this.bulletTuck);
            const groundNeckPitch = -0.12 + groundNeckBob;

            this.neckGroup.rotation.y = this.neckYaw * 0.65;
            this.neckGroup.rotation.x = THREE.MathUtils.lerp(flightNeckPitchFinal, groundNeckPitch, this.groundFoldWeight);
        }

        // Head looks forward and tilts into turns
        if (this.headGroup) {
            this.headGroup.rotation.y = this.neckYaw * 0.35;
            this.headGroup.rotation.x = THREE.MathUtils.lerp(-this.neckPitch * 0.25, -0.05, this.bulletTuck);
        }

        // Subtle jaw opening during dive or roar
        if (this.jawGroup) {
            const targetJaw = -Math.max(0.035, -pitchAngle * 0.32);
            this.jawGroup.rotation.x = THREE.MathUtils.lerp(this.jawGroup.rotation.x, targetJaw, delta * 4);
        }

        // 8. Articulated Tail Kinematics & Ground Sway
        this.tailPhase += delta * (3.5 + this.bulletTuck * 4.0);
        const tailWaggleDamping = 1.0 - this.bulletTuck * 0.82;
        for (let i = 0; i < this.tailSegments.length; i++) {
            const phaseOffset = (i + 1) * 0.55;
            const turnDrag = -rollAngle * (0.18 + i * 0.08) * (1.0 - this.bulletTuck * 0.5);
            const pitchLag = -pitchAngle * (0.10 + i * 0.04) * (1.0 - this.bulletTuck * 0.5);
            const wave = Math.sin(this.tailPhase - phaseOffset) * (0.15 + i * 0.02) * tailWaggleDamping;

            const groundTailSway = Math.sin(this.walkCycle - phaseOffset * 0.8) * 0.12 * Math.min(1.0, Math.abs(walkSpeed) * 0.06);
            const flightTailY = wave * (1.0 - this.glideWeight * 0.4) + turnDrag;

            this.tailSegments[i].rotation.y = THREE.MathUtils.lerp(flightTailY, groundTailSway + turnDrag, this.groundFoldWeight);
            this.tailSegments[i].rotation.x = THREE.MathUtils.lerp(
                Math.cos(this.tailPhase - phaseOffset) * 0.05 * tailWaggleDamping + pitchLag,
                -0.08,
                this.groundFoldWeight
            );
        }

        // 9. Rider Animation in Smooth Sync
        if (this.rider) {
            const effectiveFlapSin = THREE.MathUtils.lerp(
                powerFlapSin * (1.0 - this.bulletTuck * 0.8),
                slowFlapStroke * 1.4 + Math.sin(this.airTime * 2.0) * 0.08,
                this.glideWeight
            );
            const riderGroundedBounce = Math.sin(this.walkCycle * 2) * 0.4 * Math.min(1.0, Math.abs(walkSpeed) * 0.05);
            const blendedPitch = THREE.MathUtils.lerp(pitchAngle, 0, this.groundFoldWeight);
            const blendedRoll = THREE.MathUtils.lerp(rollAngle, 0, this.groundFoldWeight);
            const blendedFlap = THREE.MathUtils.lerp(effectiveFlapSin, riderGroundedBounce, this.groundFoldWeight);
            this.rider.update(delta, speedRatio, blendedFlap, blendedPitch, blendedRoll, this.groundFoldWeight || 0);
        }

        // 10. Wing Ground Collision & Dynamic Drag Physics Simulation ("Yerde sürünsün fizik motoruyla")
        // Havuzu sıfırla (tahsis etmeden): slotlar used=false olur
        for (let k = 0; k < this.wingGroundContacts.length; k++) {
            this.wingGroundContacts[k].used = false;
        }
        this.updateWingGroundPhysics(this.leftWing, 1, delta, walkSpeed, activeTerrain);
        this.updateWingGroundPhysics(this.rightWing, -1, delta, walkSpeed, activeTerrain);
    }

    setRider(rider) {
        if (this.rider) {
            this.group.remove(this.rider.group);
        }
        this.rider = rider;
        if (rider) {
            this.group.add(rider.group);
            // Süvari sırtın ÜSTÜNDE oturur (gövde yarıçapı ~1.1 sırt hizası)
            rider.group.position.set(0, 1.28, 0.25);
        }
    }

    getMouthWorldPosition(out) {
        if (this.mouthPoint) {
            this.mouthPoint.updateMatrixWorld(true);
            const pos = out || new THREE.Vector3();
            this.mouthPoint.getWorldPosition(pos);
            return pos;
        }
        return (out || new THREE.Vector3()).copy(this.group.position);
    }

    getForwardDirection(out) {
        const dir = out || new THREE.Vector3();
        dir.set(0, 0, -1);
        dir.applyQuaternion(this.group.quaternion);
        return dir.normalize();
    }

    // Exact forward direction ray that the dragon's head/snout is facing in world space
    getHeadForwardDirection(out) {
        if (!this.headGroup) return this.getForwardDirection(out);
        this.headGroup.updateMatrixWorld(true);
        const headWorldQuat = _Q_HEAD || new THREE.Quaternion();
        this.headGroup.getWorldQuaternion(headWorldQuat);
        const dir = out || new THREE.Vector3();
        dir.set(0, 0, -1);
        dir.applyQuaternion(headWorldQuat);
        return dir.normalize();
    }

    // 3D aim point along the invisible ray projected from dragon's mouth
    // (paylaşılan temp döner; çağıran klonlamalı — updateCrosshair öyle yapar)
    getHeadAimPoint(distance = 160) {
        const mouthPos = this.getMouthWorldPosition(_V_MOUTH);
        const headFwd = this.getHeadForwardDirection(_V_FWD);
        return mouthPos.add(headFwd.multiplyScalar(distance));
    }
}

window.Dragon = Dragon;
