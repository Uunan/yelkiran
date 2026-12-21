// Challenges run alongside the shared world. Records stay on this device.
class FlightRoute {
    constructor() {
        this.menu = document.getElementById('route');
        this.hud = document.getElementById('challenge');
        this.menu.onchange = () => this.reset();
        this.reset();
    }

    reset() {
        this.mode = this.menu.value;
        this.seconds = this.metres = this.rings = 0;
        this.finished = false;
        this.key = 'yelkiran.best.' + this.mode;
        this.best = 0;
        try { this.best = Number(localStorage.getItem(this.key)) || 0; } catch {}
        const notes = {
            free: 'Süre sınırı yok. Halkalardan geçerek turboyu doldur.',
            sprint: 'Kalkıştan sonra havada 1.000 metre katet.',
            rings: 'Havalan ve beş halkadan geç. Ateşle vurulanlar sayılmaz.'
        };
        document.getElementById('route-note').textContent = notes[this.mode] +
            (this.best ? ' Rekorun ' + this.format(this.best) : '');
    }

    format(time) {
        return time.toFixed(2).replace('.', ',') + ' sn';
    }

    update(delta, distance, flying) {
        if (this.mode === 'free' || this.finished) return;
        this.hud.hidden = false;
        if (flying || this.seconds) this.seconds += delta;
        if (flying) this.metres += distance * 1000;
        const sprint = this.mode === 'sprint';
        const progress = sprint ? Math.floor(this.metres) + ' / 1.000 m' : this.rings + ' / 5 halka';
        if (sprint ? this.metres >= 1000 : this.rings >= 5) {
            this.finished = true;
            const record = !this.best || this.seconds < this.best;
            if (record) {
                try { localStorage.setItem(this.key, this.seconds); } catch {}
            }
            this.hud.textContent = (record ? 'Yeni rekor' : 'Tamamlandı') + ' · ' + this.format(this.seconds);
        } else {
            this.hud.textContent = progress + '  ·  ' + (this.seconds ? this.format(this.seconds) : 'Kalkış bekleniyor');
        }
    }
}
