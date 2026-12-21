// The head, wake and collision samples all follow one distance-based path.
// Each bolt uses a single batch of camera-facing flame fragments plus a soft glow.
const _FB_Z = typeof THREE !== 'undefined' ? new THREE.Vector3(0, 0, 1) : null;
const _FB_TAN = typeof THREE !== 'undefined' ? new THREE.Vector3() : null;
const _FB_AHEAD = typeof THREE !== 'undefined' ? new THREE.Vector3() : null;

class Firebolt {
    static speed = 455;
    static sections = 52;
    static embers = 34;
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
                uniform float age,reach,phase,width;
                varying vec2 local;
                varying float tail;
                void main() {
                    local=corner;
                    tail=fraction;
                    vec4 mvPosition=modelViewMatrix*vec4(position,1.);
                    float f=max(0.,fraction);
                    float rot=phase+f*8.+age*4.;
                    mat2 turn=mat2(cos(rot),sin(rot),-sin(rot),cos(rot));
                    float radius=(3.5+sin(f*26.-age*34.)*.33)*(1.-.67*f);
                    if (fraction<0.) {
                        float k=fract(-fraction*.618+age*2.7);
                        mvPosition.xy+=turn*(corner*vec2(.095,.32))*(1.2-k);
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
                uniform float age,phase;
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
                        gl_FragColor=vec4(mix(tint,vec3(1.,.9,.49),.42),1.-smoothstep(.1,1.,r));
                        return;
                    }
                    vec2 p=local*2.9+vec2(phase+tail*9.,age*-6.+tail*3.);
                    float turbulence=.56*noise(p)+.30*noise(p*2.5+age*3.)+.14*noise(p*5.6);
                    float edge=1.-r+(turbulence-.51)*.93;
                    float hot=clamp(edge-.69*tail,0.,1.);
                    vec3 outer=tint*tint*vec3(1.,.59,.54);
                    vec3 fire=mix(outer,tint,smoothstep(.08,.51,hot));
                    fire=mix(fire,vec3(1.,.95,.71),smoothstep(.41,.89,hot));
                    float alpha=smoothstep(.14+tail*.42,.84,edge)*(1.-smoothstep(.46,1.,tail));
                    gl_FragColor=vec4(fire,alpha*(1.-smoothstep(.66,.99,r)));
                }`,
        });
        const fire = new THREE.Mesh(geometry, mat);
        fire.frustumCulled = false;
        fire.renderOrder = 3;
        this.group.add(fire);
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

    launch(origin, direction, speed, shooterId, name, color, hand, type, ulti = false) {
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
        this.speed =
            ulti && type === 5 ? 195 : Firebolt.speed + Math.min(230, Math.max(0, speed));
        this.gravity = ulti && type === 5 ? 14 : 4.9;
        this.maxLife = (ulti && type === 5 ? 950 : 1020) / this.speed;
        _FB_TAN.copy(direction).normalize();
        this.velocity.copy(_FB_TAN).multiplyScalar(this.speed);
        this.shape.quaternion.setFromUnitVectors(_FB_Z, _FB_TAN);
        this.side.set(-direction.z, 0, direction.x);
        if (this.side.lengthSq() < 0.001) this.side.set(1, 0, 0);
        this.side.normalize();
        this.lift.crossVectors(this.side, this.velocity).normalize();
        this.hand = ulti ? 0 : hand;
        const baseWidth = [1, 0.42, 0.25, 0.44, 0.34, 0.78, 0.52, 0.36, 0.29, 0.24][type];
        this.uniforms.width.value = baseWidth * (ulti ? (type === 5 ? 1.85 : 1.32) : 1);
        this.uniforms.phase.value = this.hand * 2.39 + direction.x + (ulti ? 1.17 : 0);
        this.uniforms.tint.value.setHex(color);
        this.glow.material.color.setHex(color);
        this.group.position.copy(origin);
        this.draw();
    }

    at(distance, out) {
        const t = distance / this.speed;
        // Normal shots bank out and cross the aim line; ultimate volleys fly true.
        const bend = this.hand ? (1 - Math.exp(-distance / 24)) * Math.sin(distance * 0.021) : 0;
        out.copy(this.origin)
            .addScaledVector(this.velocity, t)
            .addScaledVector(this.side, this.hand * 5.8 * bend)
            .addScaledVector(this.lift, 2.45 * bend * bend);
        out.y -= this.gravity * t * t;
        return out;
    }

    draw() {
        const d = this.life * this.speed,
            reach = Math.min(1, d / 50);
        // Align 3D element head with instantaneous curved path tangent.
        this.at(d + 1.2, _FB_AHEAD);
        this.at(Math.max(0, d - 1.2), _FB_TAN);
        _FB_AHEAD.sub(_FB_TAN);
        if (_FB_AHEAD.lengthSq() > 0.0001) _FB_AHEAD.normalize();
        else _FB_AHEAD.copy(this.velocity).normalize();
        this.shape.quaternion.setFromUnitVectors(_FB_Z, _FB_AHEAD);
        this.shape.rotateZ(this.life * [9, 3, 13, 5, 9, 5, 4, 7, 9, 2.4][this.type]);
        const headScale = this.ulti ? (this.type === 5 ? 2.1 : 1.36) : 1;
        this.shape.scale.setScalar(Math.min(1, 0.25 + d / 16) * headScale);
        this.uniforms.age.value = this.life;
        this.uniforms.reach.value = reach;
        const flicker = 0.93 + 0.07 * Math.sin(41 * this.life);
        const glowSize = this.ulti ? (this.type === 5 ? 19 : 15) : 11.5;
        this.glow.scale.setScalar(glowSize * flicker);
        this.glow.material.opacity = (this.ulti ? 0.5 : 0.4) * flicker;
        for (let i = 0; i < Firebolt.sections + Firebolt.embers; i++) {
            const spark = i >= Firebolt.sections;
            const f = spark ? ((i - Firebolt.sections + 1) * 0.618 + this.life * 2.7) % 1 : 1 - i / (Firebolt.sections - 1);
            const back = Math.min(d, f * (spark ? 65 : 50));
            const offset = this.at(d - back, this.sample).sub(this.group.position);
            const swirl = back * 0.48 - this.life * 24;
            const spread = spark ? 5.2 * f : 0.84 * f;
            const angle = spark ? i * 2.4 + f : swirl;
            offset.addScaledVector(this.side, spread * Math.sin(angle)).addScaledVector(this.lift, spread * Math.cos(angle));
            offset.y += back * back * 0.00078;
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
        // Central crystalline ice spearhead so Buz mızrağı has a sharp tip from side & rear.
        const spear = add(new THREE.ConeGeometry(0.68, 6.2, 6), white);
        spear.rotation.x = PI / 2;
        spear.position.z = 1.4;
    }
    if (id === 3) {
        // Emerald arrow shaft & tip for Yaprak oku.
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
        add(new THREE.TorusGeometry(2, 0.16, 6, 32), white);
        const crossRing = add(new THREE.TorusGeometry(1.45, 0.12, 6, 24), bright);
        crossRing.rotation.y = PI / 2;
        add(new THREE.OctahedronGeometry(0.85), white);
    }
    if (id === 8) {
        // Forward barbed point for Dikenli ok.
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
            // Crisp kinked forked lightning prongs.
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
        // Massive fractured volcanic meteor boulder with exposed glowing magma seams.
        add(new THREE.IcosahedronGeometry(2.05, 1), bright);
        for (let i = 0; i < 6; i++) {
            const chunk = add(new THREE.DodecahedronGeometry(1.35, 0), dark);
            const a = (i * Math.PI) / 3;
            chunk.position.set(Math.cos(a) * 0.95, Math.sin(a) * 0.95, (i % 2 ? 0.55 : -0.55));
            chunk.rotation.set(i, a, i * 0.7);
        }
    } else if (id === 8) {
        // Heavy barbed thorn lance for Diken çemberi.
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
        // Blazing solar-ember warhead for Köz Alev yelpazesi.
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
