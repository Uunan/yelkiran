/**
 * audio.js - Web Audio API Procedural Sound Synthesizer
 * Game audio volume set to 30% (%30 ses seviyesi), separate from YouTube music player.
 */

class SoundSystem {
    constructor() {
        this.ctx = null;
        this.initialized = false;

        // Master Gain set to 30%
        this.masterGain = null;

        // Sound nodes
        this.windGain = null;
        this.windFilter = null;
        this.windNode = null;

        this.isMuted = false;
    }

    init() {
        if (this.initialized) return;
        try {
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            this.ctx = new AudioContext();

            // Master Volume: 30%
            this.masterGain = this.ctx.createGain();
            this.masterGain.gain.value = 0.30;
            this.masterGain.connect(this.ctx.destination);

            this.setupWind();
            this.prebakeBuffers();
            this.initialized = true;
        } catch (e) {
            console.warn("Web Audio not supported or blocked", e);
        }
    }

    playUltimate(id) {
        if(!this.initialized || this.isMuted) return;
        const ctx=this.ctx;
        const root=[83,294,124,220,146,61,329,110,98,246][id];
        const descending=[0,5,7,8].includes(id);
        [1,1.5,2,3].forEach((ratio,i)=>{
            const t=ctx.currentTime+.058*i;
            const osc=ctx.createOscillator(), gain=ctx.createGain();
            osc.type=descending?'triangle':'sine';
            osc.frequency.setValueAtTime(root*ratio,t);
            osc.frequency.exponentialRampToValueAtTime(root*ratio*(descending?.4:1.5),t+.54);
            gain.gain.setValueAtTime(.001,t);
            gain.gain.exponentialRampToValueAtTime(.19/(1+i*.3),t+.044);
            gain.gain.exponentialRampToValueAtTime(.001,t+1.22);
            osc.connect(gain).connect(this.masterGain);
            osc.start(t); osc.stop(t+1.25);
        });
    }

    prebakeBuffers() {
        if (!this.ctx) return;
        const sr = this.ctx.sampleRate;

        // 1. Fireball launch whoosh noise buffer (0.25s)
        const lSize = Math.floor(sr * 0.25);
        this.launchNoiseBuffer = this.ctx.createBuffer(1, lSize, sr);
        const lOut = this.launchNoiseBuffer.getChannelData(0);
        for (let i = 0; i < lSize; i++) {
            lOut[i] = (Math.random() * 2 - 1) * Math.exp(-i / (lSize * 0.3));
        }

        // 2. Fireball explosion blast noise buffer (0.55s)
        const eSize = Math.floor(sr * 0.55);
        this.explosionNoiseBuffer = this.ctx.createBuffer(1, eSize, sr);
        const eOut = this.explosionNoiseBuffer.getChannelData(0);
        for (let i = 0; i < eSize; i++) {
            const crackle = (Math.random() < 0.15) ? (Math.random() * 2 - 1) * 1.5 : (Math.random() * 2 - 1);
            eOut[i] = crackle * Math.exp(-i / (eSize * 0.28));
        }

        // 3. Tree crunch splinter noise buffer (0.35s)
        const cSize = Math.floor(sr * 0.35);
        this.treeCrunchBuffer = this.ctx.createBuffer(1, cSize, sr);
        const cOut = this.treeCrunchBuffer.getChannelData(0);
        for (let i = 0; i < cSize; i++) {
            cOut[i] = (Math.random() * 2 - 1) * Math.exp(-i / (cSize * 0.20));
        }
    }

    // Procedural continuous wind noise adjusted by flight speed
    setupWind() {
        if (!this.ctx || !this.masterGain) return;
        const bufferSize = 2 * this.ctx.sampleRate;
        const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const output = noiseBuffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            output[i] = Math.random() * 2 - 1;
        }

        const whiteNoise = this.ctx.createBufferSource();
        whiteNoise.buffer = noiseBuffer;
        whiteNoise.loop = true;

        this.windFilter = this.ctx.createBiquadFilter();
        this.windFilter.type = 'bandpass';
        this.windFilter.frequency.value = 380;
        this.windFilter.Q.value = 1.2;

        this.windGain = this.ctx.createGain();
        this.windGain.gain.value = 0.08;

        whiteNoise.connect(this.windFilter);
        this.windFilter.connect(this.windGain);
        this.windGain.connect(this.masterGain);
        whiteNoise.start(0);
        this.windNode = whiteNoise;
    }

    updateWind(speedRatio) {
        if (!this.initialized || !this.windFilter || this.isMuted) return;
        const targetFreq = 180 + speedRatio * 850;
        const targetVol = 0.04 + Math.min(speedRatio * 0.2, 0.3);
        this.windFilter.frequency.setTargetAtTime(targetFreq, this.ctx.currentTime, 0.1);
        this.windGain.gain.setTargetAtTime(targetVol, this.ctx.currentTime, 0.1);
    }

    // Wing flap sound
    playWingFlap(strength = 1.0) {
        if (!this.initialized || this.isMuted || !this.masterGain) return;
        const now = this.ctx.currentTime;

        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(110 * strength, now);
        osc.frequency.exponentialRampToValueAtTime(32, now + 0.22);

        gain.gain.setValueAtTime(0.35 * strength, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

        osc.connect(gain);
        gain.connect(this.masterGain);

        osc.start(now);
        osc.stop(now + 0.26);
    }

    // Breed-specific elemental shot launch synthesizer + natural per-shot acoustic variation (10 distinct timbres)
    playFireballLaunch(type = 0, ulti = false) {
        const id = Number.isInteger(type) && type >= 0 && type < 10 ? type : 0;
        const pitchRand = 0.91 + Math.random() * 0.19;
        const durRand = 0.9 + Math.random() * 0.22;
        const filterRand = 0.88 + Math.random() * 0.25;
        // Expose lightweight acoustic descriptor so tests can verify per-breed & per-shot uniqueness even when muted/headless
        const profiles = [
            { tag: 'flame_roar', wave: 'sawtooth', f0: 265, f1: 58, nf0: 780, nf1: 190, fType: 'bandpass', q: 1.4, dur: 0.29 },
            { tag: 'frost_lance', wave: 'triangle', f0: 1520, f1: 890, nf0: 3200, nf1: 1450, fType: 'highpass', q: 4.2, dur: 0.24 },
            { tag: 'storm_zap', wave: 'square', f0: 1940, f1: 135, nf0: 2700, nf1: 850, fType: 'highpass', q: 3.1, dur: 0.16 },
            { tag: 'leaf_twang', wave: 'triangle', f0: 360, f1: 172, nf0: 1250, nf1: 580, fType: 'bandpass', q: 2.8, dur: 0.26 },
            { tag: 'wind_vortex', wave: 'sine', f0: 390, f1: 680, nf0: 440, nf1: 1320, fType: 'bandpass', q: 6.5, dur: 0.34 },
            { tag: 'magma_mortar', wave: 'sine', f0: 118, f1: 29, nf0: 340, nf1: 72, fType: 'lowpass', q: 1.8, dur: 0.4 },
            { tag: 'solar_laser', wave: 'sine', f0: 2450, f1: 410, nf0: 2100, nf1: 950, fType: 'bandpass', q: 5.2, dur: 0.23 },
            { tag: 'tidal_jet', wave: 'sine', f0: 310, f1: 145, nf0: 540, nf1: 1160, fType: 'bandpass', q: 4.4, dur: 0.33 },
            { tag: 'thorn_whip', wave: 'sawtooth', f0: 240, f1: 520, nf0: 2600, nf1: 420, fType: 'bandpass', q: 3.4, dur: 0.22 },
            { tag: 'lunar_chime', wave: 'sine', f0: 660, f1: 515, nf0: 1750, nf1: 920, fType: 'bandpass', q: 3.8, dur: 0.35 },
        ];
        const prof = profiles[id];
        this.lastLaunchSignature = {
            id,
            tag: prof.tag,
            wave: prof.wave,
            startHz: prof.f0 * pitchRand,
            filterHz: prof.nf0 * filterRand,
            duration: prof.dur * durRand,
        };

        if (!this.initialized || this.isMuted || !this.masterGain) return;
        const now = this.ctx.currentTime;
        const dur = prof.dur * durRand * (ulti ? 1.15 : 1);
        const fStart = Math.max(24, prof.f0 * pitchRand);
        const fEnd = Math.max(20, prof.f1 * pitchRand);

        // 1. Primary elemental tone oscillator
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = prof.wave;
        osc.frequency.setValueAtTime(fStart, now);
        if (id === 4) {
            // Bora: swirling rise-then-dive cyclone whistle
            osc.frequency.exponentialRampToValueAtTime(fEnd * 1.18, now + dur * 0.48);
            osc.frequency.exponentialRampToValueAtTime(fStart * 0.65, now + dur);
        } else if (id === 8) {
            // Diken: taut coil followed by sharp supersonic whip-crack drop
            osc.frequency.exponentialRampToValueAtTime(fEnd, now + 0.045);
            osc.frequency.setValueAtTime(2650 * pitchRand, now + 0.048);
            osc.frequency.exponentialRampToValueAtTime(260 * pitchRand, now + dur);
        } else {
            osc.frequency.exponentialRampToValueAtTime(fEnd, now + dur);
        }
        const mainVol = [0.42, 0.28, 0.24, 0.38, 0.28, 0.56, 0.34, 0.34, 0.33, 0.3][id];
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(mainVol, now + (id === 2 || id === 6 ? 0.006 : 0.016));
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + dur + 0.02);

        // 2. Breed-specific harmonic / FM / LFO layer for unmistakable character
        if ([1, 2, 5, 6, 7, 9].includes(id)) {
            const sub = this.ctx.createOscillator();
            const subG = this.ctx.createGain();
            if (id === 1) {
                // Kırağı: shimmering upper ice-crystal bell partial
                sub.type = 'sine';
                sub.frequency.setValueAtTime(fStart * 1.498, now);
                sub.frequency.exponentialRampToValueAtTime(fEnd * 1.62, now + dur * 0.9);
                subG.gain.setValueAtTime(0.19, now);
            } else if (id === 2) {
                // Yıldırım: rapid FM crackle modulator driving main pitch
                sub.type = 'sawtooth';
                sub.frequency.setValueAtTime(68 * pitchRand, now);
                subG.gain.setValueAtTime(420, now);
                subG.gain.exponentialRampToValueAtTime(12, now + dur);
                sub.connect(subG);
                subG.connect(osc.frequency);
                sub.start(now);
                sub.stop(now + dur);
            } else if (id === 5) {
                // Obsidyen: gritty volcanic brass-low growl
                sub.type = 'sawtooth';
                sub.frequency.setValueAtTime(fStart * 1.5, now);
                sub.frequency.exponentialRampToValueAtTime(34, now + dur * 0.85);
                subG.gain.setValueAtTime(0.26, now);
            } else if (id === 6) {
                // Şafak: coherent octave laser harmonic lance
                sub.type = 'triangle';
                sub.frequency.setValueAtTime(fStart * 0.5, now);
                sub.frequency.exponentialRampToValueAtTime(fEnd * 0.5, now + dur);
                subG.gain.setValueAtTime(0.24, now);
            } else if (id === 7) {
                // Girdap: 24 Hz bubbling water-current vibrato on oscillator
                sub.type = 'sine';
                sub.frequency.setValueAtTime(24 * pitchRand, now);
                subG.gain.setValueAtTime(55, now);
                sub.connect(subG);
                subG.connect(osc.frequency);
                sub.start(now);
                sub.stop(now + dur);
            } else if (id === 9) {
                // Ayaz: astral fifth chorus shimmer
                sub.type = 'sine';
                sub.frequency.setValueAtTime(fStart * 1.503, now);
                sub.frequency.exponentialRampToValueAtTime(fEnd * 1.503, now + dur);
                subG.gain.setValueAtTime(0.21, now);
            }
            if (id !== 2 && id !== 7) {
                subG.gain.exponentialRampToValueAtTime(0.001, now + dur);
                sub.connect(subG);
                subG.connect(this.masterGain);
                sub.start(now);
                sub.stop(now + dur + 0.02);
            }
        }

        // 3. Sculpted elemental noise layer using pre-baked noise buffer
        const noise = this.ctx.createBufferSource();
        noise.buffer = (id === 5 ? this.explosionNoiseBuffer : this.launchNoiseBuffer) || this.windNode?.buffer;
        if (noise.buffer) {
            noise.playbackRate.value = pitchRand;
            const filter = this.ctx.createBiquadFilter();
            filter.type = prof.fType;
            filter.Q.value = prof.q;
            const nf0 = prof.nf0 * filterRand;
            const nf1 = prof.nf1 * filterRand;
            filter.frequency.setValueAtTime(nf0, now);
            if (id === 4 || id === 7) {
                filter.frequency.exponentialRampToValueAtTime(nf1, now + dur * 0.45);
                filter.frequency.exponentialRampToValueAtTime(Math.max(120, nf0 * 0.65), now + dur);
            } else {
                filter.frequency.exponentialRampToValueAtTime(Math.max(60, nf1), now + dur * 0.92);
            }

            const noiseGain = this.ctx.createGain();
            const nVol = [0.42, 0.24, 0.34, 0.3, 0.44, 0.46, 0.16, 0.42, 0.36, 0.18][id];
            noiseGain.gain.setValueAtTime(nVol, now);
            noiseGain.gain.exponentialRampToValueAtTime(0.001, now + Math.min(0.5, dur));

            noise.connect(filter);
            filter.connect(noiseGain);
            noiseGain.connect(this.masterGain);
            noise.start(now);
            noise.stop(now + Math.min(0.52, dur + 0.02));
        }
    }

    // Fireball Explosion Sound with per-shot pitch variation & breed elemental accent
    playFireballExplosion(type = 0) {
        if (!this.initialized || this.isMuted || !this.masterGain) return;
        const now = this.ctx.currentTime;
        const id = Number.isInteger(type) && type >= 0 && type < 10 ? type : 0;
        const rand = 0.88 + Math.random() * 0.24;

        // Sub-bass heavy impact boom
        const subOsc = this.ctx.createOscillator();
        const subGain = this.ctx.createGain();
        subOsc.type = 'sine';
        const baseSub = id === 5 ? 85 : id === 6 || id === 1 ? 145 : 110;
        subOsc.frequency.setValueAtTime(baseSub * rand, now);
        subOsc.frequency.exponentialRampToValueAtTime(22, now + 0.52);
        subGain.gain.setValueAtTime(id === 5 ? 0.95 : 0.78, now);
        subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
        subOsc.connect(subGain);
        subGain.connect(this.masterGain);
        subOsc.start(now);
        subOsc.stop(now + 0.53);

        // Elemental mid/high impact character
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = [1, 6, 9].includes(id) ? 'sine' : id === 2 ? 'square' : 'triangle';
        const midStart = [220, 960, 740, 260, 320, 165, 880, 290, 410, 520][id] * rand;
        osc.frequency.setValueAtTime(midStart, now);
        osc.frequency.exponentialRampToValueAtTime(id === 1 ? 280 : 38, now + 0.42);
        gain.gain.setValueAtTime(id === 2 ? 0.35 : 0.62, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.45);

        // Sculpted noise blast from pre-baked buffer
        const noise = this.ctx.createBufferSource();
        noise.buffer = this.explosionNoiseBuffer || this.windNode.buffer;
        noise.playbackRate.value = rand;

        const filter = this.ctx.createBiquadFilter();
        filter.type = id === 1 || id === 2 ? 'bandpass' : 'lowpass';
        filter.frequency.setValueAtTime(([820, 2200, 1900, 900, 1150, 620, 1500, 980, 1300, 1100][id]) * rand, now);
        filter.frequency.exponentialRampToValueAtTime(90, now + 0.5);

        const noiseGain = this.ctx.createGain();
        noiseGain.gain.setValueAtTime(0.72, now);
        noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);

        noise.connect(filter);
        filter.connect(noiseGain);
        noiseGain.connect(this.masterGain);

        noise.start(now);
        noise.stop(now + 0.51);
    }

    // Tree Demolition & Wood Splintering Explosion Sound (Ağaç patlama ve gövde parçalanma sesi)
    playTreeExplosion(type = 0) {
        if (!this.initialized || this.isMuted || !this.masterGain) return;
        const now = this.ctx.currentTime;

        // 1. Play base heavy fireball explosion with breed tint
        this.playFireballExplosion(type);

        // 2. High-resonance sharp wood snap & splintering crack
        const snapOsc = this.ctx.createOscillator();
        const snapGain = this.ctx.createGain();
        snapOsc.type = 'sawtooth';
        snapOsc.frequency.setValueAtTime(520, now);
        snapOsc.frequency.exponentialRampToValueAtTime(65, now + 0.28);
        snapGain.gain.setValueAtTime(0.55, now);
        snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
        snapOsc.connect(snapGain);
        snapGain.connect(this.masterGain);
        snapOsc.start(now);
        snapOsc.stop(now + 0.28);

        // 3. Timber crunch noise burst from pre-baked buffer
        const crunchSrc = this.ctx.createBufferSource();
        crunchSrc.buffer = this.treeCrunchBuffer || this.windNode.buffer;

        const crunchFilter = this.ctx.createBiquadFilter();
        crunchFilter.type = 'bandpass';
        crunchFilter.frequency.setValueAtTime(1400, now);
        crunchFilter.frequency.exponentialRampToValueAtTime(250, now + 0.32);

        const crunchGain = this.ctx.createGain();
        crunchGain.gain.setValueAtTime(0.60, now);
        crunchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);

        crunchSrc.connect(crunchFilter);
        crunchFilter.connect(crunchGain);
        crunchGain.connect(this.masterGain);

        crunchSrc.start(now);
        crunchSrc.stop(now + 0.32);
    }

    // Ring collection chime
    playRingCollect() {
        if (!this.initialized || this.isMuted || !this.masterGain) return;
        const now = this.ctx.currentTime;
        const freqs = [523.25, 659.25, 783.99, 1046.50];

        freqs.forEach((freq, idx) => {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();

            osc.type = 'triangle';
            osc.frequency.setValueAtTime(freq, now + idx * 0.04);

            gain.gain.setValueAtTime(0.25, now + idx * 0.04);
            gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.04 + 0.35);

            osc.connect(gain);
            gain.connect(this.masterGain);

            osc.start(now + idx * 0.04);
            osc.stop(now + idx * 0.04 + 0.36);
        });
    }

    // Ground or impact thud
    playImpact() {
        if (!this.initialized || this.isMuted || !this.masterGain) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(130, now);
        osc.frequency.exponentialRampToValueAtTime(25, now + 0.35);

        gain.gain.setValueAtTime(0.5, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);

        osc.connect(gain);
        gain.connect(this.masterGain);

        osc.start(now);
        osc.stop(now + 0.41);
    }

    // Heavy landing impact with deep sub-bass and ground shockwave rumble
    playLandingImpact(intensity = 1.0) {
        if (!this.initialized || this.isMuted || !this.masterGain) return;
        const now = this.ctx.currentTime;
        const sub = this.ctx.createOscillator();
        const subGain = this.ctx.createGain();

        sub.type = 'triangle';
        const startFreq = 80 + Math.min(1.0, intensity) * 70;
        sub.frequency.setValueAtTime(startFreq, now);
        sub.frequency.exponentialRampToValueAtTime(18, now + 0.42);

        const vol = Math.min(0.85, 0.45 + intensity * 0.35);
        subGain.gain.setValueAtTime(vol, now);
        subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

        sub.connect(subGain);
        subGain.connect(this.masterGain);
        sub.start(now);
        sub.stop(now + 0.46);

        // Whoosh of displaced air
        this.playWingFlap(Math.min(1.8, 1.0 + intensity * 0.6));
    }

    // Soft quadruped footstep thud for dragon walking
    playFootstep() {
        if (!this.initialized || this.isMuted || !this.masterGain) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(85, now);
        osc.frequency.exponentialRampToValueAtTime(28, now + 0.12);

        gain.gain.setValueAtTime(0.22, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

        osc.connect(gain);
        gain.connect(this.masterGain);

        osc.start(now);
        osc.stop(now + 0.15);
    }

    // Powerful jump / launch takeoff with wing gust
    playTakeoff() {
        if (!this.initialized || this.isMuted || !this.masterGain) return;
        const now = this.ctx.currentTime;

        // Low heavy push
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(140, now);
        osc.frequency.exponentialRampToValueAtTime(35, now + 0.35);

        gain.gain.setValueAtTime(0.48, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.4);

        // Whoosh burst
        this.playWingFlap(1.4);
    }

    toggleMute() {
        this.isMuted = !this.isMuted;
        if (this.masterGain) {
            this.masterGain.gain.setValueAtTime(this.isMuted ? 0 : 0.30, this.ctx.currentTime);
        }
        return this.isMuted;
    }
}

window.soundSystem = new SoundSystem();
