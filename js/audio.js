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

    // Fireball Launch Sound (Ateş Topu fırlatma sesi - pre-baked zero latency)
    playFireballLaunch() {
        if (!this.initialized || this.isMuted || !this.masterGain) return;
        const now = this.ctx.currentTime;

        // Low whoosh oscillator
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(280, now);
        osc.frequency.exponentialRampToValueAtTime(60, now + 0.28);

        gain.gain.setValueAtTime(0.45, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

        // Noise crackle burst using pre-baked buffer
        const noise = this.ctx.createBufferSource();
        noise.buffer = this.launchNoiseBuffer || this.windNode.buffer;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(700, now);
        filter.frequency.exponentialRampToValueAtTime(200, now + 0.25);

        const noiseGain = this.ctx.createGain();
        noiseGain.gain.setValueAtTime(0.4, now);
        noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

        noise.connect(filter);
        filter.connect(noiseGain);
        noiseGain.connect(this.masterGain);

        osc.connect(gain);
        gain.connect(this.masterGain);

        osc.start(now);
        osc.stop(now + 0.3);
        noise.start(now);
        noise.stop(now + 0.25);
    }

    // Fireball Explosion Sound (Geliştirilmiş tok patlama sesi - pre-baked zero latency)
    playFireballExplosion() {
        if (!this.initialized || this.isMuted || !this.masterGain) return;
        const now = this.ctx.currentTime;

        // Sub-bass heavy impact boom (Göğsü titreten bas vuruşu)
        const subOsc = this.ctx.createOscillator();
        const subGain = this.ctx.createGain();
        subOsc.type = 'sine';
        subOsc.frequency.setValueAtTime(110, now);
        subOsc.frequency.exponentialRampToValueAtTime(22, now + 0.55);
        subGain.gain.setValueAtTime(0.85, now);
        subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
        subOsc.connect(subGain);
        subGain.connect(this.masterGain);
        subOsc.start(now);
        subOsc.stop(now + 0.55);

        // Mid-punch triangle wave
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(35, now + 0.45);
        gain.gain.setValueAtTime(0.70, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.48);

        // Fiery explosive noise blast & crackle from pre-baked buffer
        const noise = this.ctx.createBufferSource();
        noise.buffer = this.explosionNoiseBuffer || this.windNode.buffer;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(800, now);
        filter.frequency.exponentialRampToValueAtTime(80, now + 0.52);

        const noiseGain = this.ctx.createGain();
        noiseGain.gain.setValueAtTime(0.75, now);
        noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);

        noise.connect(filter);
        filter.connect(noiseGain);
        noiseGain.connect(this.masterGain);

        noise.start(now);
        noise.stop(now + 0.52);
    }

    // Tree Demolition & Wood Splintering Explosion Sound (Ağaç patlama ve gövde parçalanma sesi)
    playTreeExplosion() {
        if (!this.initialized || this.isMuted || !this.masterGain) return;
        const now = this.ctx.currentTime;

        // 1. Play base heavy fireball explosion
        this.playFireballExplosion();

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
