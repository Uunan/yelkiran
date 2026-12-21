/**
 * rider.js - 3D Procedural Human Dragon Rider (Male / Female)
 * Includes saddle, reins, gender-specific styling, flowing dynamic cape, and 3D floating nameplate.
 */

class Rider {
    constructor(options = {}) {
        this.name = options.name || "Süvari";
        this.gender = options.gender || "male"; // 'male' or 'female'
        this.group = new THREE.Group();
        this.capeTime = 0;
        this.capePhase = 0; // kuyruk-tipi yürüyen dalga fazı

        this.initMaterials();
        this.buildSaddle();
        this.buildBody();
        this.buildHeadAndHair();
        this.buildLimbsAndReins();
        this.buildCape();
        this.buildNameplate();
    }

    initMaterials() {
        this.skinMat = new THREE.MeshStandardMaterial({
            color: 0xe0a886,
            roughness: 0.6,
            metalness: 0.1
        });

        // Armor & Clothes based on gender
        if (this.gender === 'female') {
            this.armorMat = new THREE.MeshStandardMaterial({
                color: 0x1e3a5f, // Azure dragon knight tunic
                roughness: 0.4,
                metalness: 0.5,
                flatShading: true
            });
            this.accentMat = new THREE.MeshStandardMaterial({
                color: 0xd4af37, // Golden trims
                roughness: 0.3,
                metalness: 0.8
            });
            this.hairMat = new THREE.MeshStandardMaterial({
                color: 0x8b4513, // Auburn chestnut hair
                roughness: 0.8,
                metalness: 0.1
            });
            this.capeMat = new THREE.MeshStandardMaterial({
                color: 0x0f52ba, // Sapphire flowing cape
                roughness: 0.6,
                metalness: 0.2,
                side: THREE.DoubleSide
            });
        } else {
            this.armorMat = new THREE.MeshStandardMaterial({
                color: 0x2b2b2b, // Dark steel / obsidian warrior armor
                roughness: 0.4,
                metalness: 0.6,
                flatShading: true
            });
            this.accentMat = new THREE.MeshStandardMaterial({
                color: 0xa83232, // Crimson warrior accents
                roughness: 0.5,
                metalness: 0.4
            });
            this.hairMat = new THREE.MeshStandardMaterial({
                color: 0x1c1917, // Raven black hair
                roughness: 0.7,
                metalness: 0.1
            });
            this.capeMat = new THREE.MeshStandardMaterial({
                color: 0x8b0000, // Deep crimson warrior cape
                roughness: 0.6,
                metalness: 0.2,
                side: THREE.DoubleSide
            });
        }

        this.leatherMat = new THREE.MeshStandardMaterial({
            color: 0x3d2314, // Saddle leather
            roughness: 0.7,
            metalness: 0.1
        });
    }

    buildSaddle() {
        // Saddle resting on dragon back
        const saddleGeo = new THREE.BoxGeometry(1.5, 0.4, 2.2);
        const saddle = new THREE.Mesh(saddleGeo, this.leatherMat);
        saddle.position.set(0, 0.2, 0);
        this.group.add(saddle);

        // Saddle pommel (front) & cantle (back)
        const pommel = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.6, 5), this.accentMat);
        pommel.position.set(0, 0.5, -0.9);
        this.group.add(pommel);

        const cantle = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.5, 0.3), this.leatherMat);
        cantle.position.set(0, 0.5, 0.9);
        this.group.add(cantle);
    }

    buildBody() {
        this.torsoGroup = new THREE.Group();
        this.torsoGroup.position.set(0, 0.4, 0);

        // Torso proportions
        const torsoWidth = this.gender === 'female' ? 0.9 : 1.15;
        const torsoDepth = 0.7;
        const torsoHeight = 1.3;
        this.shoulderX = torsoWidth * 0.65; // omuz pivoları (kollar buradan çıkar)

        const torsoGeo = new THREE.BoxGeometry(torsoWidth, torsoHeight, torsoDepth);
        const torso = new THREE.Mesh(torsoGeo, this.armorMat);
        torso.position.set(0, 0.8, 0);
        this.torsoGroup.add(torso);

        // Armor Breastplate / Chest details
        const chestGeo = new THREE.BoxGeometry(torsoWidth * 0.9, 0.6, 0.25);
        const chest = new THREE.Mesh(chestGeo, this.accentMat);
        chest.position.set(0, 0.95, -0.32);
        this.torsoGroup.add(chest);

        // Pauldrons (Shoulder guards)
        const pSize = this.gender === 'female' ? 0.35 : 0.45;
        const pGeo = new THREE.SphereGeometry(pSize, 5, 5);
        const pauldronL = new THREE.Mesh(pGeo, this.accentMat);
        pauldronL.position.set(-torsoWidth * 0.65, 1.25, 0);
        pauldronL.scale.set(1.2, 0.8, 1);
        this.torsoGroup.add(pauldronL);

        const pauldronR = new THREE.Mesh(pGeo, this.accentMat);
        pauldronR.position.set(torsoWidth * 0.65, 1.25, 0);
        pauldronR.scale.set(1.2, 0.8, 1);
        this.torsoGroup.add(pauldronR);

        this.group.add(this.torsoGroup);
    }

    buildHeadAndHair() {
        this.headGroup = new THREE.Group();
        this.headGroup.position.set(0, 1.5, -0.05);

        // Neck
        const neckGeo = new THREE.CylinderGeometry(0.2, 0.25, 0.4, 6);
        const neck = new THREE.Mesh(neckGeo, this.skinMat);
        neck.position.set(0, 0.15, 0);
        this.headGroup.add(neck);

        // Head
        const headGeo = new THREE.CylinderGeometry(0.36, 0.28, 0.65, 9);
        const head = new THREE.Mesh(headGeo, this.skinMat);
        head.position.set(0, 0.55, 0);
        this.headGroup.add(head);

        // Eyes
        const eyeMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
        const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.05), eyeMat);
        eyeL.position.set(-0.16, 0.58, -0.33);
        const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.05), eyeMat);
        eyeR.position.set(0.16, 0.58, -0.33);
        this.headGroup.add(eyeL);
        this.headGroup.add(eyeR);

        // Hair styling based on gender
        if (this.gender === 'female') {
            // Long flowing braided hair / ponytail
            const hairTop = new THREE.Mesh(new THREE.SphereGeometry(0.38, 9, 6), this.hairMat);
            hairTop.scale.y = 0.6;
            hairTop.position.set(0, 0.82, -0.02);
            this.headGroup.add(hairTop);

            // Flowing ponytail trailing behind (+Z = geri)
            this.ponytail = new THREE.Group();
            this.ponytail.position.set(0, 0.7, 0.35);

            for (let i = 0; i < 4; i++) {
                const segRadius = 0.15 * (1 - i * 0.18);
                const seg = new THREE.Mesh(new THREE.CylinderGeometry(segRadius, segRadius * 0.9, 0.4, 5), this.hairMat);
                seg.position.set(0, -i * 0.3, i * 0.15);
                seg.rotation.x = -0.3; // geriye yatır (pelerinle aynı yön)
                this.ponytail.add(seg);
            }
            this.headGroup.add(this.ponytail);
        } else {
            // Male short swept heroic hair
            const hairTop = new THREE.Mesh(new THREE.SphereGeometry(0.39, 9, 6), this.hairMat);
            hairTop.scale.y = 0.6;
            hairTop.position.set(0, 0.84, 0.02);
            this.headGroup.add(hairTop);

            const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.4, 0.2), this.hairMat);
            hairBack.position.set(0, 0.6, 0.35);
            this.headGroup.add(hairBack);
        }

        this.torsoGroup.add(this.headGroup);
    }

    buildLimbsAndReins() {
        const shoulderX = this.shoulderX || 0.7;

        // Arms: köken omuzda, uç ele uzanır (aşağı-öne, -Z ileri)
        const armLen = 1.15;
        const armGeo = new THREE.CylinderGeometry(0.14, 0.17, armLen, 5);
        armGeo.translate(0, -armLen * 0.5, 0); // kol omuzdan sarkar

        [-1, 1].forEach(side => {
            const arm = new THREE.Mesh(armGeo, this.armorMat);
            arm.position.set(side * shoulderX, 1.22, -0.05);
            arm.rotation.x = 0.95;         // öne uzan, uç ele varsın
            arm.rotation.z = -side * 0.15; // hafif içe
            this.torsoGroup.add(arm);

            // Hand (kolun ucunda)
            const hand = new THREE.Mesh(new THREE.SphereGeometry(0.12, 4, 4), this.skinMat);
            hand.position.set(side * (shoulderX - 0.2), 0.55, -0.9);
            this.torsoGroup.add(hand);

            // Leather Reins: elden ejderha boynuna (aşağı-öne)
            const reinGeo = new THREE.CylinderGeometry(0.03, 0.03, 3.0, 3);
            reinGeo.translate(0, -1.5, 0); // köken elde
            const rein = new THREE.Mesh(reinGeo, this.leatherMat);
            rein.position.set(side * (shoulderX - 0.2), 0.55, -0.9);
            rein.rotation.x = 1.05;
            this.torsoGroup.add(rein);
        });

        // Legs: kalça -> diz -> çizme zinciri, ejderha böğrünü kavrar
        const thighLen = 1.1;
        const shinLen = 1.05;
        const thighGeo = new THREE.CylinderGeometry(0.2, 0.23, thighLen, 5);
        thighGeo.translate(0, -thighLen * 0.5, 0);
        const shinGeo = new THREE.CylinderGeometry(0.16, 0.2, shinLen, 5);
        shinGeo.translate(0, -shinLen * 0.5, 0);

        [-1, 1].forEach(side => {
            // Hip pivot (kalça)
            const hip = new THREE.Group();
            hip.position.set(side * 0.5, 0.45, 0.25);
            hip.rotation.x = 0.8;         // diz öne
            hip.rotation.z = side * 0.5;  // dışa açıl, böğrü kavra
            this.group.add(hip);

            const thigh = new THREE.Mesh(thighGeo, this.armorMat);
            hip.add(thigh);

            // Knee pivot (dizden geriye katlanır)
            const knee = new THREE.Group();
            knee.position.set(0, -thighLen, 0);
            knee.rotation.x = -1.05;
            knee.rotation.z = side * 0.1;
            hip.add(knee);

            const shin = new THREE.Mesh(shinGeo, this.leatherMat);
            knee.add(shin);

            // Boot (ayak, öne bakar)
            const foot = new THREE.Group();
            foot.position.set(0, -shinLen, 0);
            knee.add(foot);

            const boot = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.7), this.leatherMat);
            boot.position.set(0, -0.05, -0.12);
            foot.add(boot);

            const toeCap = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, 0.3), this.accentMat);
            toeCap.position.set(0, -0.05, -0.45);
            foot.add(toeCap);
        });
    }

    buildCape() {
        // Multi-segment dynamic flowing cape
        this.capeSegments = [];
        const capeWidth = this.gender === 'female' ? 1.0 : 1.25;
        const segmentCount = 5;
        const segLength = 0.55;

        let parent = this.torsoGroup;
        let attachY = 1.35;
        let attachZ = 0.42;

        for (let i = 0; i < segmentCount; i++) {
            const joint = new THREE.Group();
            joint.position.set(0, attachY, attachZ);

            const segGeo = new THREE.PlaneGeometry(1, 1, 6, 1);
            const pos = segGeo.attributes.position;
            for (let v = 0; v < pos.count; v++) {
                const x = pos.getX(v), row = v < 7 ? 0 : 1;
                const hem = i + row === segmentCount ? 0.38 * Math.abs(x) : 0;
                pos.setXYZ(v, x * capeWidth * (1 + (i+row)*0.08),
                    -row*segLength - hem, 0.055 * Math.cos(x*6*Math.PI));
            }
            segGeo.computeVertexNormals();
            const segMesh = new THREE.Mesh(segGeo, this.capeMat);
            joint.add(segMesh);

            parent.add(joint);
            this.capeSegments.push(joint);

            parent = joint;
            attachY = -segLength;
            attachZ = 0;
        }
    }

    buildNameplate() {
        // Floating 3D Name Tag Canvas Sprite
        const canvas = document.createElement('canvas');
        canvas.width = 384;
        canvas.height = 96;
        const ctx = canvas.getContext('2d');

        // Draw badge background
        ctx.fillStyle = 'rgba(12, 10, 18, 0.75)';
        if (ctx.roundRect) {
            ctx.roundRect(12, 12, 360, 72, 18);
        } else {
            ctx.rect(12, 12, 360, 72);
        }
        ctx.fill();

        // Border glow
        ctx.strokeStyle = this.gender === 'female' ? 'rgba(70, 150, 255, 0.9)' : 'rgba(255, 120, 50, 0.9)';
        ctx.lineWidth = 4;
        ctx.stroke();

        // Gender icon & Name text
        ctx.font = 'bold 36px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
        ctx.shadowBlur = 8;
        ctx.fillText(this.name, 192, 48, 365);

        const texture = new THREE.CanvasTexture(canvas);
        const spriteMat = new THREE.SpriteMaterial({
            map: texture,
            transparent: true,
            depthTest: false
        });

        this.nameSprite = new THREE.Sprite(spriteMat);
        this.nameSprite.position.set(0, 3.8, 0);
        this.nameSprite.scale.set(4.5, 1.15, 1);
        this.group.add(this.nameSprite);
    }

    setName(newName, newGender) {
        if (newName) this.name = newName;
        if (newGender) this.gender = newGender;
        if (this.nameSprite) {
            this.group.remove(this.nameSprite);
            this.nameSprite.material.map.dispose();
            this.nameSprite.material.dispose();
            this.buildNameplate();
        }
    }

    setCustomization(options = {}) {
        let rebuildNeeded = false;
        if (options.gender && options.gender !== this.gender) {
            this.gender = options.gender;
            rebuildNeeded = true;
        }

        if (rebuildNeeded) {
            while (this.group.children.length > 0) {
                this.group.remove(this.group.children[0]);
            }
            this.initMaterials();
            if (options.armorColor) this.armorMat.color.set(options.armorColor);
            if (options.capeColor) this.capeMat.color.set(options.capeColor);
            this.buildSaddle();
            this.buildBody();
            this.buildHeadAndHair();
            this.buildLimbsAndReins();
            this.buildCape();
            this.buildNameplate();
        } else {
            if (options.armorColor) this.armorMat.color.set(options.armorColor);
            if (options.capeColor) this.capeMat.color.set(options.capeColor);
            if (options.name) this.setName(options.name, this.gender);
        }
    }

    update(delta, speedRatio, flapSin, pitchAngle, rollAngle, groundFold = 0) {
        // Rider leans with turns and pitch
        this.torsoGroup.rotation.z = rollAngle * 0.4;
        this.torsoGroup.rotation.x = -pitchAngle * 0.35 + Math.sin(this.capeTime * 2) * 0.04;

        // Animate hair ponytail if female (rüzgârla GERİYE eser, pelerinle aynı yön)
        if (this.ponytail) {
            this.ponytail.rotation.x = -(0.35 + speedRatio * 0.7) + Math.sin(this.capeTime * 5) * 0.1;
            this.ponytail.rotation.y = -rollAngle * 0.3;
        }

        // Pelerin: ejderha kuyruğu gibi eklemli süzülüş (kökten uca yürüyen dalga)
        this.capeTime += delta * (8 + speedRatio * 18);
        this.capePhase += delta * (3.5 + speedRatio * 9.0);

        const slip = Math.min(1.0, speedRatio); // hava akımı şiddeti
        const rootBlowback = -(0.18 + slip * 1.0); // kök, rüzgâra karşı yönü tutar

        for (let i = 0; i < this.capeSegments.length; i++) {
            const phaseOffset = (i + 1) * 0.55; // dalga kökten uca gezer (tıpkı kuyruk)
            const wave = Math.sin(this.capePhase - phaseOffset) * (0.06 + i * 0.035) * (0.35 + slip);
            const sway = Math.cos(this.capePhase - phaseOffset * 0.8) * (0.02 + i * 0.015) * (0.35 + slip);
            const turnDrag = -rollAngle * (0.10 + i * 0.05); // dönüşte uca doğru gecikmeli savrulma
            const pitchLag = -pitchAngle * (0.08 + i * 0.04); // tırmanışta yapış, dalışta kabar
            const buffet = flapSin * 0.05 * Math.max(0, 1 - i * 0.2); // kanat çırpıntısı kökü döver

            const flightX = (i === 0 ? rootBlowback : rootBlowback * 0.12) + wave + pitchLag + buffet;
            const drapeX = -0.08 - i * 0.02; // yerde: sade aşağı sarkma
            const flightZ = turnDrag + sway;
            const drapeZ = -rollAngle * 0.05;

            this.capeSegments[i].rotation.x = THREE.MathUtils.lerp(flightX, drapeX, groundFold);
            this.capeSegments[i].rotation.z = THREE.MathUtils.lerp(flightZ, drapeZ, groundFold);
        }
    }
}

window.Rider = Rider;
