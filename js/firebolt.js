// The head, wake and collision samples all follow one distance-based path.
// Each breed has its own flight kinematics (coiling corkscrew, piercing solar laser, zig-zag lightning, mortar arc, etc.).
const _FB_Z = typeof THREE !== 'undefined' ? new THREE.Vector3(0, 0, 1) : null;
const _FB_DIR = typeof THREE !== 'undefined' ? new THREE.Vector3() : null;
const _FB_TAN = typeof THREE !== 'undefined' ? new THREE.Vector3() : null;
const _FB_AHEAD = typeof THREE !== 'undefined' ? new THREE.Vector3() : null;

// Triangle wave in [-1, 1] for sharp cornered lightning zig-zags.
function triWave(x) {
    const p = ((x % 4) + 4) % 4;
    return p < 1 ? p : p < 3 ? 2 - p : p - 4;
}

// Deterministic 32-bit FNV-1a string hash + splitmix step so local and remote peers share identical per-shot randomness.
function hashShotSeed(str) {
    let h = 2166136261 >>> 0;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619) >>> 0;
    }
    return h || 0x9e3779b9;
}
function nextRand(state) {
    let z = (state + 0x9e3779b9) >>> 0;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    z = (z ^ (z >>> 16)) >>> 0;
    return [z, z / 4294967296];
}

let _BEAM_CORE_GEO = null;
let _BEAM_HALO_GEO = null;
function beamGeometries() {
    if (!_BEAM_CORE_GEO) {
        _BEAM_CORE_GEO = new THREE.CylinderGeometry(0.46, 0.3, 1, 8, 1, false);
        _BEAM_CORE_GEO.translate(0, -0.5, 0);
        _BEAM_CORE_GEO.rotateX(Math.PI / 2);
        _BEAM_HALO_GEO = new THREE.CylinderGeometry(1.38, 0.78, 1, 10, 1, true);
        _BEAM_HALO_GEO.translate(0, -0.5, 0);
        _BEAM_HALO_GEO.rotateX(Math.PI / 2);
    }
    return { core: _BEAM_CORE_GEO, halo: _BEAM_HALO_GEO };
}

class Firebolt {
    static speed = 455;
    static sections = 52;
    static embers = 34;
    // Per-breed base muzzle speeds (m/s): Bora/Obsidyen/Girdap visible coiling/mortar (~285-300) up to Şafak solar laser (980).
    static breedSpeeds = [390, 620, 540, 330, 285, 295, 980, 300, 460, 370];

    static glowMap() {
        if (this.texture) return this.texture;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 128;
        const ctx = canvas.getContext('2d');
        const glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
        for (const [r, a] of [
            [0, 1],
            [0.12, 0.86],
            [0.28, 0.43],
            [0.52, 0.14],
            [0.76, 0.035],
            [1, 0],
        ])
            glow.addColorStop(r, 'rgba(255,255,255,' + a + ')');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, 128, 128);
        return (this.texture = new THREE.CanvasTexture(canvas));
    }

    constructor(parent) {
        this.group = Rig.node(parent);
        this.group.visible = this.active = false;
        this.origin = new THREE.Vector3();
        this.forward = new THREE.Vector3(0, 0, -1);
        this.velocity = new THREE.Vector3();
        this.side = new THREE.Vector3();
        this.lift = new THREE.Vector3();
        this.sample = new THREE.Vector3();
        this.life = 0;
        this.ulti = false;
        this.gravity = 4.9;
        const count = Firebolt.sections + Firebolt.embers;
        const geometry = new THREE.BufferGeometry(),
            idx = [],
            corners = [],
            fractions = [];
        this.centers = new THREE.BufferAttribute(new Float32Array(count * 12), 3);
        this.centers.setUsage(THREE.DynamicDrawUsage);
        for (let i = 0; i < count; i++) {
            const base = i * 4;
            idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
            corners.push(-1, -1, 1, -1, 1, 1, -1, 1);
            // Draw rear layers first. Negative fractions identify free sparks.
            const f = i < Firebolt.sections ? 1 - i / (Firebolt.sections - 1) : -(i - Firebolt.sections + 1);
            fractions.push(f, f, f, f);
        }
        geometry.setIndex(idx);
        geometry.setAttribute('position', this.centers);
        geometry.setAttribute('corner', new THREE.Float32BufferAttribute(corners, 2));
        geometry.setAttribute('fraction', new THREE.Float32BufferAttribute(fractions, 1));
        this.uniforms = {
            age: { value: 0 },
            tint: { value: new THREE.Color() },
            width: { value: 1 },
            reach: { value: 0 },
            phase: { value: 0 },
            beamMode: { value: 0 },
        };
        const mat = new THREE.ShaderMaterial({
            uniforms: this.uniforms,
            transparent: true,
            depthWrite: false,
            clipping: true,
            vertexShader: `
                #include <clipping_planes_pars_vertex>
                attribute vec2 corner;
                attribute float fraction;
                uniform float age,reach,phase,width,beamMode;
                varying vec2 local;
                varying float tail;
                void main() {
                    local=corner;
                    tail=fraction;
                    vec4 mvPosition=modelViewMatrix*vec4(position,1.);
                    float f=max(0.,fraction);
                    float rot=phase+f*8.+age*4.;
                    mat2 turn=mat2(cos(rot),sin(rot),-sin(rot),cos(rot));
                    float taper=mix(1.-.67*f, 1.-.22*f, beamMode);
                    float pulse=mix(sin(f*26.-age*34.)*.33, sin(f*40.-age*75.)*.08, beamMode);
                    float radius=(3.5+pulse)*taper;
                    if (fraction<0.) {
                        float k=fract(-fraction*.618+age*2.7);
                        mvPosition.xy+=turn*(corner*vec2(.095,.32))*(1.2-k)*(1.-beamMode*.55);
                    } else {
                        mvPosition.xy+=turn*corner*radius*width*step(f,reach);
                    }
                    gl_Position=projectionMatrix*mvPosition;
                    #include <clipping_planes_vertex>
                }`,
            fragmentShader: `
                #include <clipping_planes_pars_fragment>
                varying vec2 local;
                varying float tail;
                uniform float age,phase,beamMode;
                uniform vec3 tint;
                float hash(vec2 p) {
                    vec3 q=fract(p.xyx*vec3(.1031,.11369,.13787));
                    q+=dot(q,q.yzx+19.19);
                    return fract((q.x+q.y)*q.z);
                }
                float noise(vec2 p){
                    vec2 cell=floor(p), f=fract(p);
                    f=f*f*(3.-2.*f);
                    return mix(mix(hash(cell),hash(cell+vec2(1,0)),f.x),
                        mix(hash(cell+vec2(0,1)),hash(cell+vec2(1)),f.x),f.y);
                }
                void main() {
                    #include <clipping_planes_fragment>
                    float r=length(local);
                    if(r>1.) discard;
                    if(tail<0.){
                        gl_FragColor=vec4(mix(tint,vec3(1.,.95,.65),.5),1.-smoothstep(.1,1.,r));
                        return;
                    }
                    vec2 p=local*2.9+vec2(phase+tail*9.,age*-6.+tail*3.);
                    float turbulence=.56*noise(p)+.30*noise(p*2.5+age*3.)+.14*noise(p*5.6);
                    float jag=mix(.93,.18,beamMode);
                    float edge=1.-r+(turbulence-.51)*jag;
                    float hot=clamp(edge-mix(.69,.18,beamMode)*tail,0.,1.);
                    vec3 outer=tint*tint*vec3(1.,.59,.54);
                    vec3 fire=mix(outer,tint,smoothstep(.08,.51,hot));
                    fire=mix(fire,vec3(1.,.98,.84),smoothstep(mix(.41,.22,beamMode),.88,hot));
                    float fadeTail=1.-smoothstep(mix(.46,.82,beamMode),1.,tail);
                    float alpha=smoothstep(.14+tail*mix(.42,.12,beamMode),.84,edge)*fadeTail;
                    gl_FragColor=vec4(fire,alpha*(1.-smoothstep(.66,.99,r)));
                }`,
        });
        const fire = new THREE.Mesh(geometry, mat);
        fire.frustumCulled = false;
        fire.renderOrder = 3;
        this.group.add(fire);

        // Coherent 3D laser / lance beam core for laser-like breeds (6 Şafak, 1 Kırağı).
        const bg = beamGeometries();
        this.beam = new THREE.Group();
        this.beamCoreMat = new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.96,
            depthWrite: false,
            toneMapped: false,
        });
        this.beamHaloMat = new THREE.MeshBasicMaterial({
            color: 0xff9d00,
            transparent: true,
            opacity: 0.52,
            depthWrite: false,
            side: THREE.DoubleSide,
            toneMapped: false,
        });
        const coreMesh = new THREE.Mesh(bg.core, this.beamCoreMat);
        const haloMesh = new THREE.Mesh(bg.halo, this.beamHaloMat);
        coreMesh.frustumCulled = haloMesh.frustumCulled = false;
        coreMesh.renderOrder = 3;
        haloMesh.renderOrder = 3;
        this.beam.add(haloMesh, coreMesh);
        this.beam.visible = false;
        this.group.add(this.beam);

        this.glow = new THREE.Sprite(
            new THREE.SpriteMaterial({
                map: Firebolt.glowMap(),
                transparent: true,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
            }),
        );
        this.glow.renderOrder = 4;
        this.group.add(this.glow);
    }

    launch(origin, direction, speed, shooterId, name, color, hand, type, ulti = false, shotSeed = '') {
        const shapeKey = (ulti ? 'u' : 'n') + type;
        if (this.shapeKey !== shapeKey) {
            if (this.shape) this.group.remove(this.shape);
            this.shapeKey = shapeKey;
            this.shape = ulti ? ultiShape(type) : elementShape(type);
            this.group.add(this.shape);
        }
        this.type = type;
        this.ulti = !!ulti;
        this.active = this.group.visible = true;
        this.shooterId = shooterId;
        this.shooterName = name;
        this.color = color;
        this.life = 0;
        this.origin.copy(origin);

        // Derive 6 deterministic per-shot random numbers [0, 1) from shotId (or counter fallback).
        const seedKey = shotSeed || String(++Firebolt._autoSeed || (Firebolt._autoSeed = 1));
        let st = hashShotSeed(seedKey);
        let r0, r1, r2, r3, r4, r5;
        [st, r0] = nextRand(st);
        [st, r1] = nextRand(st);
        [st, r2] = nextRand(st);
        [st, r3] = nextRand(st);
        [st, r4] = nextRand(st);
        [, r5] = nextRand(st);

        this.rPhase = r0 * Math.PI * 2;
        this.rPhase2 = r1 * Math.PI * 2;
        this.ampJitter = ulti ? 1 : 0.84 + 0.34 * r1;
        this.freqJitter = ulti ? 1 : 0.88 + 0.25 * r2;
        this.flutterAmp = ulti || type === 6 ? 0 : (0.35 + 0.75 * r3) * (type === 1 ? 0.35 : 1);
        this.flutterFreq = 0.055 + 0.065 * r4;
        this.spinJitter = (0.74 + 0.66 * r3) * (r4 < 0.35 && ![1, 3, 8].includes(type) ? -1 : 1);
        this.wobbleRate = 11 + 14 * r2;
        this.wobbleAmp = type === 6 ? 0.03 : type === 5 ? 0.32 : 0.11 + 0.09 * r5;
        this.pulseRate = 16 + 22 * r0;
        this.flickerA = 29 + 24 * r1;
        this.flickerB = 51 + 31 * r3;
        this.wakeJitter = 0.88 + 0.26 * r5;
        this.swirlRate = (0.36 + 0.26 * r4) * (r2 < 0.5 ? -1 : 1);
        this.scaleJitter = 0.9 + 0.22 * r5;

        const baseSpeed = Firebolt.breedSpeeds[type] || Firebolt.speed;
        const carry = Math.min(230, Math.max(0, speed));
        const speedVar = ulti ? 1 : type === 6 ? 1 + 0.08 * r0 : type === 5 ? 0.97 + 0.06 * r0 : 0.93 + 0.14 * r0;
        this.speed = (ulti ? (type === 5 ? 195 : Firebolt.speed + carry) : baseSpeed + carry) * speedVar;
        this.gravity = ulti ? (type === 5 ? 14 : 4.9) : [4.9, 1.5, 0, 1.8, 1.2, 28.0, 0, 2.2, 2.4, 0.5][type];
        const maxRange = ulti && type === 5 ? 950 : type === 6 && !ulti ? 1280 : 1020;
        this.maxLife = maxRange / this.speed;

        this.forward.copy(direction).normalize();
        this.velocity.copy(this.forward).multiplyScalar(this.speed);
        this.shape.quaternion.setFromUnitVectors(_FB_Z, this.forward);
        this.side.set(-this.forward.z, 0, this.forward.x);
        if (this.side.lengthSq() < 0.001) this.side.set(1, 0, 0);
        this.side.normalize();
        this.lift.crossVectors(this.side, this.forward).normalize();
        // Tilt the banking plane slightly per shot so consecutive bolts weave at varied 3D angles instead of one flat rail.
        if (!ulti && ![4, 5, 6].includes(type)) {
            const rollAngle = (r5 - 0.5) * (type === 2 ? 1.05 : 0.72);
            const c = Math.cos(rollAngle),
                s = Math.sin(rollAngle);
            _FB_DIR.copy(this.side);
            this.side.multiplyScalar(c).addScaledVector(this.lift, s).normalize();
            this.lift.multiplyScalar(c).addScaledVector(_FB_DIR, -s).normalize();
        }
        this.hand = ulti ? 0 : hand || 1;

        const isLaser = !ulti && type === 6;
        const isLance = !ulti && type === 1;
        this.uniforms.beamMode.value = isLaser ? 1 : isLance ? 0.7 : !ulti && [2, 4, 7].includes(type) ? 0.45 : 0;
        this.beam.visible = isLaser || isLance;
        if (this.beam.visible) {
            this.beamHaloMat.color.setHex(isLaser ? 0xff9900 : color);
            this.beamCoreMat.opacity = isLaser ? 0.97 : 0.82;
            this.beamHaloMat.opacity = isLaser ? 0.54 : 0.38;
        }

        const baseWidth = [1, 0.38, 0.46, 0.52, 0.58, 0.9, 0.34, 0.56, 0.42, 0.44][type];
        this.uniforms.width.value = baseWidth * this.scaleJitter * (ulti ? (type === 5 ? 1.85 : 1.32) : 1);
        this.uniforms.phase.value = r0 * 31.4 + this.hand * 2.39 + this.forward.x + (ulti ? 1.17 : 0);
        this.uniforms.tint.value.setHex(color);
        this.glow.material.color.setHex(color);
        this.group.position.copy(origin);
        this.draw();
    }

    // Maps raw distance parameter (life * speed) to actual forward travel so accelerating shots (8 Diken) surge mid-flight.
    forwardDist(rawD) {
        if (!this.ulti && this.type === 8) {
            // Starts poised (~0.42x speed) during whip-out, then accelerates sharply past 1.3x speed.
            const early = Math.min(rawD, 95);
            const late = Math.max(0, rawD - 95);
            return early * (0.42 + 0.0038 * early) + late * 1.18;
        }
        return rawD;
    }

    at(rawDistance, out) {
        const clampedRaw = Math.max(0, rawDistance);
        if (this.ulti) {
            const t = clampedRaw / this.speed;
            out.copy(this.origin).addScaledVector(this.forward, clampedRaw);
            out.y -= this.gravity * t * t;
            return out;
        }

        const d = this.forwardDist(clampedRaw);
        const t = clampedRaw / this.speed;
        const h = this.hand;
        const aj = this.ampJitter || 1;
        const fj = this.freqJitter || 1;
        // Smooth muzzle departure envelope so every shot exits the dragon's jaws cleanly.
        const env = 1 - Math.exp(-d / 16);
        let lat = 0,
            vert = 0;

        switch (this.type) {
            case 0: {
                // Köz: Sıcak S-kıvrımlı savrulan alev kırbacı + organik türbülans çırpınışı
                const bend = env * Math.sin(d * 0.024 * fj + (this.rPhase - Math.PI) * 0.18);
                lat = h * 7.0 * aj * bend;
                vert = 2.6 * aj * bend * bend;
                break;
            }
            case 1: {
                // Kırağı: Gergin, çok yüksek hızlı ve kristal titreşimli düz buz ışını
                lat = h * 0.48 * aj * env * Math.sin(d * 0.14 * fj + this.rPhase);
                vert = 0.34 * aj * env * Math.cos(d * 0.14 * fj + this.rPhase2);
                break;
            }
            case 2: {
                // Yıldırım: Her atışta farklı köşelerden kırılan rastgele zikzak elektrik arkı
                const zEnv = (1 - Math.exp(-d / 8)) * (0.6 + 0.4 * Math.cos(d * 0.008));
                const pA = (this.rPhase / (Math.PI * 2)) * 2.4;
                const pB = (this.rPhase2 / (Math.PI * 2)) * 2.4;
                lat = h * 5.2 * aj * zEnv * (triWave(d * 0.088 * fj + pA) - triWave(pA) * (1 - env));
                vert = 3.4 * aj * zEnv * (triWave(d * 0.061 * fj + 0.7 + pB) - triWave(0.7 + pB) * (1 - env));
                break;
            }
            case 3: {
                // Filiz: Rüzgârda her seferinde farklı salınan yaprak ∞ (sekiz) süzülüşü
                lat = h * 6.0 * aj * env * Math.sin(d * 0.038 * fj + (this.rPhase - Math.PI) * 0.22);
                vert = 3.4 * aj * env * Math.sin(d * 0.076 * fj + (this.rPhase2 - Math.PI) * 0.25);
                break;
            }
            case 4: {
                // Bora: Dolana dolana 360° tam tirbuşon burgusu (her atış farklı başlangıç açısı ve sıkılıkta döner)
                const r = 6.1 * aj * (1 - Math.exp(-d / 12));
                const angle = h * d * 0.145 * fj + this.rPhase;
                lat = r * Math.cos(angle) - r * Math.cos(this.rPhase) * (1 - env);
                vert = r * Math.sin(angle) - r * Math.sin(this.rPhase) * (1 - env);
                break;
            }
            case 5: {
                // Obsidyen: Ağızdan yukarı dikilip ağır yerçekimiyle düşen havan/mancınık lav güllesi
                lat = h * 0.85 * aj * env * Math.sin(d * 0.018 * fj + this.rPhase);
                vert = (0.114 + 0.016 * aj) * d * Math.exp(-d / 110);
                break;
            }
            case 6: {
                // Şafak: Lazer gibi dümdüz, yerçekimsiz, sapmasız güneş ışını
                lat = 0;
                vert = 0;
                break;
            }
            case 7: {
                // Girdap: Okyanus dalgası gibi yükselip alçalarak eliptik dolanan çift akıntı
                const swell = 1 - Math.exp(-d / 14);
                const phase = h * d * 0.098 * fj + this.rPhase * 0.45;
                lat = 4.8 * aj * swell * Math.sin(phase);
                vert = 5.2 * aj * swell * Math.sin(d * 0.049 * fj + (this.rPhase2 - Math.PI) * 0.2);
                break;
            }
            case 8: {
                // Diken: Yana kamçı gibi açılıp ivmelenerek nişan merkezine kilitlenen güdümlü diken
                const whip = (d / 20) * Math.exp(-d / (31 + 6 * aj));
                lat = h * 9.5 * aj * whip;
                vert = 3.0 * aj * whip * Math.sin(d * 0.08 * fj + this.rPhase);
                break;
            }
            case 9: {
                // Ayaz: Geniş bir hilal/bumerang yayı çizip hedef hattına dönen ay hilali
                const span = 215 + 40 * fj;
                const arc = Math.sin(Math.min(1, d / span) * Math.PI);
                lat = h * 10.2 * aj * arc;
                vert = 2.5 * aj * arc;
                break;
            }
        }

        // Add subtle organic secondary air-turbulence flutter on non-laser shots so no two shots move mechanically.
        if (this.flutterAmp > 0) {
            const fl = env * this.flutterAmp;
            lat += fl * Math.sin(d * this.flutterFreq + this.rPhase2);
            vert += fl * 0.72 * Math.cos(d * this.flutterFreq * 1.37 + this.rPhase);
        }

        out.copy(this.origin)
            .addScaledVector(this.forward, d)
            .addScaledVector(this.side, lat)
            .addScaledVector(this.lift, vert);
        out.y -= this.gravity * t * t;
        return out;
    }

    draw() {
        const rawD = this.life * this.speed;
        const baseWake = this.ulti
            ? 55
            : [54, 72, 96, 68, 96, 62, 240, 92, 62, 82][this.type];
        const wakeLen = baseWake * (this.wakeJitter || 1);
        const reach = Math.min(1, rawD / wakeLen);

        // Align 3D element head with instantaneous curved/coiling path tangent + organic per-shot tumble & breathing.
        this.at(rawD + 1.1, _FB_AHEAD);
        this.at(Math.max(0, rawD - 1.1), _FB_TAN);
        _FB_AHEAD.sub(_FB_TAN);
        if (_FB_AHEAD.lengthSq() > 0.0001) _FB_AHEAD.normalize();
        else _FB_AHEAD.copy(this.forward);
        this.shape.quaternion.setFromUnitVectors(_FB_Z, _FB_AHEAD);
        const wob = this.wobbleAmp || 0;
        if (wob > 0) {
            this.shape.rotateX(Math.sin(this.life * this.wobbleRate + this.rPhase) * wob);
            this.shape.rotateY(Math.cos(this.life * this.wobbleRate * 0.83 + this.rPhase2) * wob);
        }
        this.shape.rotateZ(this.life * [9, 3, 15, 5, 16, 6, 9, 11, 10, 2.6][this.type] * (this.spinJitter || 1) + (this.rPhase || 0));
        const breathe = 1 + 0.12 * Math.sin(this.life * (this.pulseRate || 22) + (this.rPhase2 || 0));
        const headScale = (this.ulti ? (this.type === 5 ? 2.1 : 1.36) : this.type === 5 ? 1.24 : 1) * (this.scaleJitter || 1) * breathe;
        this.shape.scale.setScalar(Math.min(1, 0.25 + rawD / 14) * headScale);

        if (this.beam.visible) {
            const beamLen = Math.max(0.5, Math.min(rawD, (this.type === 6 ? 240 : 78) * (this.wakeJitter || 1)));
            this.beam.quaternion.setFromUnitVectors(_FB_Z, _FB_AHEAD);
            const pulse = 1 + 0.16 * Math.sin(this.life * (48 + (this.pulseRate || 20)) + (this.rPhase || 0));
            const thick = (this.type === 6 ? 1.22 : 0.58) * (this.scaleJitter || 1) * pulse;
            this.beam.scale.set(thick, thick, beamLen);
        }

        this.uniforms.age.value = this.life;
        this.uniforms.reach.value = reach;
        const flicker =
            0.9 +
            0.065 * Math.sin((this.flickerA || 37) * this.life + (this.rPhase || 0)) +
            0.045 * Math.cos((this.flickerB || 61) * this.life + (this.rPhase2 || 0));
        const glowSize = (this.ulti ? (this.type === 5 ? 19 : 15) : this.type === 6 ? 13.5 : 11.5) * (this.scaleJitter || 1);
        this.glow.scale.setScalar(glowSize * flicker);
        this.glow.material.opacity = (this.ulti ? 0.5 : this.type === 6 ? 0.54 : 0.4) * flicker;

        // Keep coiling/laser/zigzag wakes crisp around their true 3D trajectory; let fiery/magma wakes billow.
        const tightWake = !this.ulti && [1, 2, 4, 6, 7, 9].includes(this.type);
        const wakeSpread = (this.type === 6 && !this.ulti ? 0.04 : tightWake ? 0.24 : 0.88) * (this.scaleJitter || 1);
        const sparkSpread = (this.type === 6 && !this.ulti ? 0.95 : tightWake ? 2.5 : 5.4) * (this.scaleJitter || 1);
        const smokeRise = !this.ulti && [1, 2, 4, 6, 9].includes(this.type) ? 0 : this.type === 5 ? 0.0012 : 0.00078;
        const swirlK = this.swirlRate || 0.48;
        const phaseOff = this.rPhase || 0;

        for (let i = 0; i < Firebolt.sections + Firebolt.embers; i++) {
            const spark = i >= Firebolt.sections;
            const sparkSeed = (i - Firebolt.sections + 1) * 0.618 + phaseOff * 0.159;
            const f = spark ? (sparkSeed + this.life * (2.2 + 0.9 * ((i % 5) / 4))) % 1 : 1 - i / (Firebolt.sections - 1);
            const back = Math.min(rawD, f * (spark ? wakeLen * 1.15 : wakeLen));
            const offset = this.at(rawD - back, this.sample).sub(this.group.position);
            const swirl = back * swirlK - this.life * 24 + phaseOff;
            const spread = (spark ? sparkSpread * (0.75 + 0.5 * ((i * 7) % 5) / 4) : wakeSpread) * f;
            const angle = spark ? i * 2.4 + phaseOff + f * 1.8 : swirl;
            offset.addScaledVector(this.side, spread * Math.sin(angle)).addScaledVector(this.lift, spread * Math.cos(angle));
            offset.y += back * back * smokeRise;
            for (let k = i * 4; k < i * 4 + 4; k++) this.centers.setXYZ(k, offset.x, offset.y, offset.z);
        }
        this.centers.needsUpdate = true;
    }
}

// Shared normal-shot silhouettes for all 10 breeds (readable from both rear and side views).
const sigils = new Map();
function elementShape(id) {
    if (sigils.has(id)) return sigils.get(id).clone();
    const group = new THREE.Group(),
        color = BREEDS[id].flame;
    const bright = new THREE.MeshBasicMaterial({ color, toneMapped: false });
    const white = new THREE.MeshBasicMaterial({ color: 0xfffbd7, toneMapped: false });
    const solid = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.36, flatShading: true });
    const add = (geo, mat = solid) => {
        const m = new THREE.Mesh(geo, mat);
        group.add(m);
        return m;
    };
    const { sin, cos, PI } = Math;
    const line = (points, width, mat = bright, steps = 28) =>
        add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), steps, width, 5, false), mat);
    const paths = (n, fn) => Array.from({ length: n }, (_, i) => new THREE.Vector3(...fn(i / (n - 1))));

    if (id === 1) {
        const spear = add(new THREE.ConeGeometry(0.68, 6.2, 6), white);
        spear.rotation.x = PI / 2;
        spear.position.z = 1.4;
    }
    if (id === 3) {
        const tip = add(new THREE.ConeGeometry(0.55, 4.8, 5), bright);
        tip.rotation.x = PI / 2;
        tip.position.z = 1.6;
    }
    if (id === 5) {
        add(new THREE.IcosahedronGeometry(1.58, 1), white);
        add(new THREE.DodecahedronGeometry(1.86), new THREE.MeshStandardMaterial({ color: 0x24131b, flatShading: true }));
        add(new THREE.DodecahedronGeometry(1.91), new THREE.MeshBasicMaterial({ color, wireframe: true }));
    }
    if (id === 6) {
        add(new THREE.TorusGeometry(1.95, 0.16, 6, 32), white);
        const crossRing = add(new THREE.TorusGeometry(1.35, 0.12, 6, 24), bright);
        crossRing.rotation.y = PI / 2;
        const focus = add(new THREE.OctahedronGeometry(0.92), white);
        focus.scale.set(0.85, 0.85, 2.6);
    }
    if (id === 8) {
        const point = add(new THREE.ConeGeometry(0.58, 4.6, 5), white);
        point.rotation.x = PI / 2;
        point.position.z = 1.7;
    }
    if (id === 9) {
        const moon = new THREE.Shape();
        moon.moveTo(0, 3);
        moon.bezierCurveTo(-4.6, 2, -4.6, -2, 0, -3);
        moon.quadraticCurveTo(-3, 0, 0, 3);
        const geo = new THREE.ExtrudeGeometry(moon, { depth: 0.72, bevelThickness: 0.12, bevelSize: 0.12, bevelSegments: 2 });
        geo.translate(1.5, 0, -0.36);
        add(geo, bright);
        const core = add(new THREE.OctahedronGeometry(0.75), white);
        core.scale.set(0.8, 0.8, 2.2);
    }

    const count = [3, 5, 3, 6, 3, 0, 10, 2, 8, 0][id];
    for (let i = 0; i < count; i++) {
        const a = (i * 2 * PI) / count;
        if ([0, 4, 7].includes(id)) {
            line(
                paths(24, (t) => {
                    const angle = a + t * [5, 0, 0, 0, 12, 0, 0, 8][id];
                    const r = id === 0 ? 1.8 * Math.sin(t * PI) : id === 4 ? 0.35 + 2.8 * t : 2;
                    return [r * cos(angle), r * sin(angle), 2 - t * 13];
                }),
                id === 4 ? 0.16 : 0.33,
                i === 0 ? white : bright,
            );
        } else if (id === 2) {
            const jag = [0, 0.9, -0.7, 1.15, -0.95, 0.8, -0.4, 0];
            const pts = jag.map((k, idx) => {
                const t = idx / (jag.length - 1);
                return new THREE.Vector3(
                    cos(a) * (0.35 + t * 3.2) + sin(a) * k * 1.1,
                    sin(a) * (0.35 + t * 3.2) - cos(a) * k * 1.1,
                    2.2 - t * 16,
                );
            });
            line(pts, 0.19, i === 0 ? white : bright, 16);
        } else {
            const m = add(new THREE.OctahedronGeometry(1), i % 3 ? solid : bright);
            m.position.set(cos(a) * 1.55, sin(a) * 1.55, id === 8 ? -0.4 : 0);
            m.rotation.set(0, id === 1 ? 0.38 : id === 3 ? 0.82 : id === 8 ? 1.12 : 1.57, a, 'ZYX');
            m.scale.set(id === 3 ? 0.36 : 0.5, id === 3 ? 0.96 : 0.31, id === 1 ? 4.4 : id === 6 ? 1.75 : 2.65);
        }
    }
    sigils.set(id, group);
    return group.clone();
}

// Separate warhead silhouettes exclusively for projectile-spawning ultimates (0 Köz, 5 Obsidyen, 8 Diken).
const ultiSigils = new Map();
function ultiShape(id) {
    if (ultiSigils.has(id)) return ultiSigils.get(id).clone();
    const group = new THREE.Group(),
        color = BREEDS[id]?.flame || 0xff641e;
    const bright = new THREE.MeshBasicMaterial({ color, toneMapped: false });
    const white = new THREE.MeshBasicMaterial({ color: 0xfff8d6, toneMapped: false });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1c1219, roughness: 0.9, flatShading: true });
    const add = (geo, mat) => {
        const m = new THREE.Mesh(geo, mat);
        group.add(m);
        return m;
    };

    if (id === 5) {
        add(new THREE.IcosahedronGeometry(2.05, 1), bright);
        for (let i = 0; i < 6; i++) {
            const chunk = add(new THREE.DodecahedronGeometry(1.35, 0), dark);
            const a = (i * Math.PI) / 3;
            chunk.position.set(Math.cos(a) * 0.95, Math.sin(a) * 0.95, i % 2 ? 0.55 : -0.55);
            chunk.rotation.set(i, a, i * 0.7);
        }
    } else if (id === 8) {
        const spear = add(new THREE.ConeGeometry(0.95, 7.2, 6), white);
        spear.rotation.x = Math.PI / 2;
        spear.position.z = 1.6;
        for (let i = 0; i < 6; i++) {
            const barb = add(new THREE.ConeGeometry(0.45, 3.2, 4), bright);
            const a = (i * Math.PI) / 3;
            barb.position.set(Math.cos(a) * 1.1, Math.sin(a) * 1.1, -0.8);
            barb.rotation.set(Math.sin(a) * 0.9, -Math.cos(a) * 0.9, a);
        }
    } else {
        add(new THREE.IcosahedronGeometry(1.45, 1), white);
        const halo = add(new THREE.TorusGeometry(2.1, 0.24, 6, 24), bright);
        halo.scale.z = 1.8;
        for (let i = 0; i < 4; i++) {
            const fin = add(new THREE.ConeGeometry(0.55, 5.4, 5), bright);
            const a = (i * Math.PI) / 2;
            fin.position.set(Math.cos(a) * 1.15, Math.sin(a) * 1.15, -1.6);
            fin.rotation.x = -Math.PI / 2;
        }
    }
    ultiSigils.set(id, group);
    return group.clone();
}
