// The sky and the sea use the same solar direction and horizon radiance.
class Weather {
    constructor(game) {
        this.game = game;
        const { scene, terrain } = game;
        this.sea = terrain.seaLevel;
        this.clock = 0;
        this.phase = 0.03;
        this.mode = document.getElementById('light');
        this.mirror = new THREE.PerspectiveCamera();
        this.reflection = new THREE.WebGLRenderTarget(innerWidth < 760 ? 320 : 640, 360, {
            minFilter: THREE.LinearFilter,
            magFilter: THREE.LinearFilter,
            depthBuffer: true,
        });
        this._reflDir = new THREE.Vector3();
        this.clip = [new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.sea + 0.05)];
        this._wakeCursor = 0;
        this._wakeTimer = 0;
        this._lastWakeX = Infinity;
        this._lastWakeZ = Infinity;
        const wakeTrailInit = Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, -99, 0));
        const common = (this.uniforms = {
            sun: { value: new THREE.Vector3() },
            haze: { value: new THREE.Color() },
            zenith: { value: new THREE.Color() },
            lightTint: { value: new THREE.Color() },
            time: { value: 0 },
            daylight: { value: 1 },
            shots: { value: [new THREE.Vector4(), new THREE.Vector4()] },
            shotColor: { value: [new THREE.Color(), new THREE.Color()] },
            wakeHead: { value: new THREE.Vector4(0, 0, 0, -1) },
            wakeMeta: { value: new THREE.Vector4(0, 0, 0, 1) },
            wakeTrail: { value: wakeTrailInit },
        });
        const noise = `
            float hash(vec2 p) {
                vec3 q=fract(p.xyx*vec3(.1031,.11369,.13787));
                q+=dot(q,q.yzx+19.19);
                return fract((q.x+q.y)*q.z);
            }
            float noise2(vec2 p) {
                vec2 i=floor(p),f=fract(p);
                f=f*f*(3.-2.*f);
                return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                           mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x),f.y);
            }
            float field(vec2 p) {
                float v=0.;
                for(int i=0;i<5;i++) {
                    v+=noise2(p)*(.51/exp2(float(i)));
                    p=mat2(1.67,1.17,-1.17,1.67)*p;
                }
                return v;
            }`;
        const skyMat = new THREE.ShaderMaterial({
            uniforms: common,
            side: THREE.BackSide,
            depthWrite: false,
            vertexShader: `varying vec3 ray;
                void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
            fragmentShader: `varying vec3 ray;
                uniform vec3 sun,haze,zenith,lightTint;
                uniform float time,daylight;
                ${noise}
                void main(){
                    vec3 d=normalize(ray);
                    float y=max(.0,d.y), a=distance(d,sun);
                    vec3 col=mix(haze,zenith,1.-exp(-y*3.4));
                    col+=lightTint*(.46*exp(-a*3.)+1.02*exp(-a*21.));
                    float disc=1.-smoothstep(.031,.033,a);
                    col=mix(col,vec3(1.,.98,.81),disc);
                    vec2 p=d.xz/(y+.085)*vec2(1.45,2.7)+vec2(time*.013,0.);
                    float density=field(p);
                    float cloud=smoothstep(.46,.72,density)*smoothstep(.022,.18,y);
                    vec3 vapor=mix(zenith*.72,haze*1.09,(1.-density)*1.8);
                    vapor+=lightTint*(.15+.72*exp(-a*3.))*(1.-smoothstep(.53,.73,density));
                    col=mix(col,vapor,cloud*.83);
                    float star=hash(floor(d.xz/(y+.26)*470.));
                    col+=smoothstep(.9984,1.,star)*(1.-daylight)*smoothstep(.1,.5,y);
                    float moon=distance(d,normalize(vec3(-.21,.32,-1.)));
                    col+=vec3(.69,.8,.95)*(1.-daylight)*(1.-smoothstep(.021,.023,moon));
                    gl_FragColor=vec4(col,1.);
                }`,
        });
        this.sky = new THREE.Mesh(new THREE.SphereGeometry(5300, 36, 18), skyMat);
        this.sky.renderOrder = -5;
        scene.add(this.sky);
        const seaMat = new THREE.ShaderMaterial({
            uniforms: {
                ...common,
                reflection: { value: this.reflection.texture },
                mirrorVP: { value: new THREE.Matrix4() },
            },
            vertexShader: `uniform mat4 mirrorVP; varying vec4 uvMirror; varying vec3 world;
                void main(){
                    vec4 w=modelMatrix*vec4(position,1.);
                    world=w.xyz;uvMirror=mirrorVP*w;
                    gl_Position=projectionMatrix*viewMatrix*w;
                }`,
            fragmentShader: `uniform sampler2D reflection; uniform vec4 shots[2]; uniform vec3 shotColor[2];
                uniform vec4 wakeHead, wakeMeta, wakeTrail[6];
                uniform vec3 sun,haze,lightTint;
                uniform float daylight,time;
                varying vec4 uvMirror;varying vec3 world;
                ${noise}
                void main(){
                    vec3 v=normalize(cameraPosition-world);
                    float dist=length(cameraPosition-world);
                    vec2 p=world.xz*vec2(.087,.18);
                    vec2 ripple=vec2(field(p+time*.29),field(p.yx*1.9-time*.43))-.5;
                    ripple+=.16*sin(p.yx+time*.84);

                    // Minimal, anti-aliased aerodynamic water wake when skimming low over the surface.
                    // Attenuate fine ripples at grazing view angles (small v.y) and distance to prevent sub-pixel Moire shimmer.
                    float viewCalm=clamp(v.y*3.8,.18,1.)*(1.-smoothstep(45.,125.,dist));
                    vec2 toHead=world.xz-wakeHead.xy;
                    float headDistSq=dot(toHead,toHead);
                    vec2 wakeGrad=vec2(0.);
                    if(headDistSq<14400. && viewCalm>.01){
                        float skim=wakeMeta.x*viewCalm;
                        if(skim>.002){
                            vec2 fwd=wakeHead.zw;
                            vec2 right=vec2(-fwd.y,fwd.x);
                            float along=-dot(toHead,fwd);
                            float side=dot(toHead,right);
                            float across=abs(side);
                            float span=wakeMeta.w;
                            float spd=wakeMeta.y;

                            // Broad, silky Kelvin V-wake parting outward beneath & behind the wings (no sub-pixel high frequencies)
                            float kelvinSlope=.32+.08*spd;
                            float arm=across-(1.9*span+max(0.,along)*kelvinSlope);
                            float envAlong=smoothstep(-5.,3.,along)*exp(-max(0.,along)*.038);
                            float wArm=2.4+max(0.,along)*.08;
                            float vEnv=exp(-(arm*arm)/(wArm*wArm))*envAlong*skim*(.4+.6*spd);
                            float vWave=cos(arm*1.75-time*4.2)*vEnv;
                            vec2 vDir=normalize(right*(side>=0.?1.:-1.)-fwd*kelvinSlope);
                            wakeGrad+=vDir*(vWave*.26);

                            // Smooth air-cushion depression & gentle broad swell right beneath the dragon
                            float rLocal=sqrt(headDistSq+1.5);
                            float washEnv=exp(-rLocal/max(5.5,6.5*span))*skim*(.55+.45*wakeMeta.z);
                            float washWave=sin(rLocal*1.55-time*4.8)*washEnv;
                            wakeGrad+=(toHead/rLocal)*(washWave*.16);
                        }
                        // Smoothly born & fading world-anchored wake rings along curved flight paths
                        for(int i=0;i<6;i++){
                            vec4 node=wakeTrail[i];
                            float age=time-node.z;
                            if(node.w>.002 && age>0. && age<3.2){
                                vec2 rel=world.xz-node.xy;
                                float dSq=dot(rel,rel);
                                if(dSq<2400.){
                                    float r=sqrt(dSq+.5);
                                    float front=2.6+age*5.8;
                                    float band=2.4+age*.9;
                                    float fadeIn=smoothstep(0.,.48,age);
                                    float fadeOut=1.-age/3.2;
                                    float env=exp(-((r-front)*(r-front))/(band*band))*fadeIn*fadeOut*fadeOut*node.w*viewCalm;
                                    float w=sin((r-front)*1.7)*env;
                                    wakeGrad+=(rel/r)*(w*.15);
                                }
                            }
                        }
                    }

                    ripple+=wakeGrad;
                    vec3 n=normalize(vec3(ripple.x*.34,1.,ripple.y*.31));
                    vec2 q=uvMirror.xy/max(.001,uvMirror.w)*.5+.5;
                    vec3 reflected=texture2D(reflection,clamp(q+ripple*vec2(.017,.044),.002,.998)).rgb;
                    vec2 sunHoriz=normalize(sun.xz+vec2(.0001));
                    float wakeSlope=clamp(dot(wakeGrad,sunHoriz)*1.5,-1.,1.);
                    float fresnel=clamp(.26+.73*pow(1.-clamp(dot(v,n),0.,1.),3.)+wakeSlope*.055,0.,1.);
                    vec3 deep=mix(vec3(.018,.065,.12),vec3(.035,.36,.37),daylight);
                    vec3 color=mix(deep,reflected,fresnel);
                    color*=1.-max(0.,-wakeSlope)*.06;
                    color+=mix(haze,vec3(.88,.95,1.),.35)*(max(0.,wakeSlope)*.045);
                    for(int i=0;i<2;i++){
                        vec3 l=shots[i].xyz-world;
                        float falloff=max(0.,1.-length(l)/68.);
                        color+=shotColor[i]*shots[i].w*falloff*falloff*(.12+.64*pow(max(0.,dot(reflect(-v,n),normalize(l))),24.));
                    }
                    float spec=max(0.,dot(reflect(-v,n),sun));
                    color+=lightTint*(pow(spec,95.)*.54+pow(spec,840.)*1.9);
                    float moon=max(0.,dot(reflect(-v,n),normalize(vec3(-.21,.32,-1.))));
                    color+=(1.-daylight)*vec3(.32,.59,.93)*pow(moon,238.);
                    gl_FragColor=vec4(mix(color,haze,smoothstep(510.,1540.,dist)),1.);
                }`,
        });
        // Subdivided water grid prevents near-plane projective UV warping and shallow-bed Z-fighting at low skimming angles
        seaMat.polygonOffset = true;
        seaMat.polygonOffsetFactor = -1;
        seaMat.polygonOffsetUnits = -1;
        this.water = new THREE.Mesh(new THREE.PlaneGeometry(8100, 8100, 64, 64), seaMat);
        this.water.rotation.x = -Math.PI / 2;
        scene.add(this.water);
        this.meadow = launchMeadow(scene, terrain.getHeight(0, 0), common.time);
        this.frame = 0;
        this.update(0);
    }
    update(dt) {
        const { scene, dragon, sunLight, hemi, studioLight, terrain } = this.game,
            u = this.uniforms;
        this.clock += dt;
        u.time.value = this.clock;
        const presets = { dawn: 0.024, noon: 0.25, dusk: 0.484, night: 0.75 };
        if (this.mode.value === 'auto') this.phase = (this.phase + dt / 320) % 1;
        else this.phase = presets[this.mode.value];
        const angle = this.phase * 2 * Math.PI,
            h = Math.sin(angle),
            tilt = Math.cos(angle);
        const day = THREE.MathUtils.smoothstep(h, -0.22, 0.12);
        const gold = 1 - THREE.MathUtils.smoothstep(h, 0.04, 0.63);
        u.daylight.value = day;
        u.sun.value.set(-0.27 * tilt, h, -0.97 * tilt).normalize();
        u.zenith.value
            .setHex(0x071127)
            .lerp(new THREE.Color(0x2873af).lerp(new THREE.Color(tilt > 0 ? 0x6478ac : 0x674780), gold), day);
        u.haze.value
            .setHex(0x243851)
            .lerp(new THREE.Color(0xbce4f1).lerp(new THREE.Color(tilt > 0 ? 0xffc490 : 0xff9461), gold), day);
        u.lightTint.value.setRGB(1, 0.95 - 0.47 * gold, 0.86 - 0.68 * gold).multiplyScalar(day);
        scene.fog.color.copy(u.haze.value);
        scene.fog.density = 0.00128 + (1 - day) * 0.00038;
        hemi.color.copy(u.zenith.value).lerp(new THREE.Color(0xffeee1), 0.53 * day);
        hemi.intensity = 0.68 + day * 0.63;
        const pos = dragon.group.position;
        this.meadow.visible =
            Math.hypot(pos.x, pos.z) < 145 && terrain.craters.every((c) => Math.hypot(c.x, c.z) > 22 + c.radius);
        sunLight.color.setHex(0xc7dbff).lerp(new THREE.Color(0xfff6db).lerp(new THREE.Color(0xffac64), gold), day);
        sunLight.intensity = 0.45 + day * 1.65;

        // Smoothly follow shadow focus ahead of the camera (no discrete world-space 0.5m snapping that makes wing shadows tick).
        let focusX = pos.x,
            focusZ = pos.z;
        if (this.game.isMenuStudio) {
            focusX = 18;
            focusZ = -35;
        } else if (this.game.camera) {
            const camDir = this.game.camera.getWorldDirection(this._shadowDir || (this._shadowDir = new THREE.Vector3()));
            focusX = pos.x + camDir.x * 65;
            focusZ = pos.z + camDir.z * 65;
        }
        const focusGround = Math.max(this.sea, terrain.getHeight(focusX, focusZ));
        const focusY = THREE.MathUtils.lerp(focusGround, pos.y, 0.35);

        const lightDir =
            h > 0.03
                ? u.sun.value
                : (this._moonDir || (this._moonDir = new THREE.Vector3(-0.21, 0.36, -1).normalize()));
        sunLight.target.position.set(focusX, focusY, focusZ);
        sunLight.position.set(
            focusX + lightDir.x * 520,
            focusY + Math.max(145, lightDir.y * 520),
            focusZ + lightDir.z * 520,
        );
        studioLight.intensity = this.game.isMenuStudio ? 2.28 : 0.51;
        studioLight.position.copy(pos).lerp(this.game.camera.position, 0.42);
        studioLight.position.y += 5;

        // Update minimal low-altitude water wake uniforms when flying near the water surface.
        const groundY = terrain.getHeight(pos.x, pos.z);
        const overWater = !this.game.isMenuStudio && groundY < this.sea - 0.35;
        const altAboveSea = pos.y - this.sea;
        const rawSkim = overWater && altAboveSea < 22 ? 1 - THREE.MathUtils.clamp((altAboveSea - 1.8) / 20.2, 0, 1) : 0;
        const sizeScale = THREE.MathUtils.clamp(0.78 + 0.3 * (dragon.breed?.size || 1), 0.75, 1.3);
        const targetSkim = Math.pow(rawSkim, 1.7) * sizeScale;
        this._skim = THREE.MathUtils.damp(this._skim || 0, targetSkim, 9, dt || 0.016);

        const yaw = this.game.yaw || 0;
        const fwdX = -Math.sin(yaw);
        const fwdZ = -Math.cos(yaw);
        const speedNorm = THREE.MathUtils.clamp((this.game.speed || 0) / 110, 0, 1.15);
        const wingPush = 0.5 + 0.5 * Math.max(0, -Math.cos(dragon.flapPhase || 0));
        u.wakeHead.value.set(pos.x, pos.z, fwdX, fwdZ);
        u.wakeMeta.value.set(this._skim, speedNorm, wingPush, sizeScale);

        this._wakeTimer += dt;
        const movedSq = (pos.x - this._lastWakeX) ** 2 + (pos.z - this._lastWakeZ) ** 2;
        if (this._skim > 0.04 && (this._wakeTimer >= 0.13 || movedSq >= 22)) {
            this._wakeTimer = 0;
            this._lastWakeX = pos.x;
            this._lastWakeZ = pos.z;
            u.wakeTrail.value[this._wakeCursor].set(
                pos.x,
                pos.z,
                this.clock,
                this._skim * (0.65 + 0.35 * wingPush),
            );
            this._wakeCursor = (this._wakeCursor + 1) % 6;
        }
    }
    render() {
        const { camera, scene, renderer } = this.game;
        const p = camera.position,
            cam = this.mirror;
        this.game.fireballLights.forEach((l,i)=>{
            this.uniforms.shots.value[i].set(l.position.x,l.position.y,l.position.z,l.intensity);
            this.uniforms.shotColor.value[i].copy(l.color);
        });
        // Snap water mesh in 64m grid cells so vertices stay stationary in world space instead of sliding under the camera
        this.water.position.set(Math.round(p.x / 64) * 64, this.sea, Math.round(p.z / 64) * 64);
        // Render reflection EVERY frame when flying low over water (< 55m) to eliminate 30Hz dragon-reflection strobe jitter!
        const lowOverWater = p.y - this.sea < 55 || (this.game.dragon && this.game.dragon.group.position.y - this.sea < 40);
        this.frame++;
        if ((lowOverWater || this.frame % 2 === 1) && p.y > this.sea + 0.3) {
            // Reflect the camera across the water plane. Clip submerged terrain.
            cam.position.set(p.x, 2 * this.sea - p.y, p.z);
            const dir = camera.getWorldDirection(this._reflDir);
            dir.y *= -1;
            cam.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
            cam.up.y *= -1;
            cam.lookAt(dir.add(cam.position));
            cam.projectionMatrix.copy(camera.projectionMatrix);
            cam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
            cam.updateMatrixWorld();
            this.water.material.uniforms.mirrorVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
            this.sky.position.copy(cam.position);
            this.water.visible = false;
            const meadowVis = this.meadow.visible;
            this.meadow.visible = false;
            const shadow = renderer.shadowMap.autoUpdate;
            renderer.shadowMap.autoUpdate = false;
            renderer.clippingPlanes = this.clip;
            renderer.setRenderTarget(this.reflection);
            renderer.render(scene, cam);
            renderer.setRenderTarget(null);
            renderer.clippingPlanes = [];
            renderer.shadowMap.autoUpdate = shadow;
            this.meadow.visible = meadowVis;
            this.water.visible = true;
        }
        this.sky.position.copy(p);
        renderer.render(scene, camera);
    }
}
