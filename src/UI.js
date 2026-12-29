const byId = (id) => document.getElementById(id);

export class UI {
  constructor(engine) {
    this.engine = engine;
    this.countdownValue = 3;
    this.countdownTimer = 0;
    this.messageTimer = 0;
    this.bestDisplay = '—';
    byId('start-button').addEventListener('click', () => this.engine.startRace());
    byId('pause-button').addEventListener('click', () => this.togglePause());
    byId('resume-button').addEventListener('click', () => this.resume());
    byId('replay-button').addEventListener('click', () => this.engine.startRace());
    byId('loading').classList.add('hidden');
  }

  beginRace() {
    byId('menu').classList.add('hidden');
    byId('race-ui').classList.remove('hidden');
    byId('pause-overlay').classList.add('hidden');
    byId('results-overlay').classList.add('hidden');
    byId('countdown').classList.remove('hidden');
    byId('countdown').classList.remove('go');
    byId('race-hint').classList.remove('fade-hint');
    this.countdownValue = 3;
    this.countdownTimer = 0;
    byId('countdown').textContent = '3';
    byId('timer-value').innerHTML = '00:00<span>.00</span>';
    byId('lap-value').innerHTML = '1<span> / 3</span>';
    byId('position-value').innerHTML = '1<span>ST</span>';
    byId('speed-value').textContent = '000';
    byId('speed-fill').style.width = '0%';
    byId('nitro-fill').style.width = '100%';
    byId('nitro-pct').textContent = '100%';
  }

  updateCountdown(dt) {
    this.countdownTimer += dt;
    if (this.countdownTimer < 0.85) return;
    this.countdownTimer = 0;
    this.countdownValue--;
    if (this.countdownValue > 0) {
      byId('countdown').textContent = String(this.countdownValue);
    } else if (this.countdownValue === 0) {
      byId('countdown').textContent = 'GO';
      byId('countdown').classList.add('go');
      this.engine.raceState = 'racing';
      this.showMessage('MAKE IT COUNT');
    } else {
      byId('countdown').classList.add('hidden');
      byId('race-hint').classList.add('fade-hint');
    }
  }

  updateRace(physics, lapTime, position) {
    const lap = Math.min(3, Math.floor(physics.distance / this.engine.track.length) + 1);
    byId('lap-value').innerHTML = `${lap}<span> / 3</span>`;
    const suffix = position === 1 ? 'ST' : position === 2 ? 'ND' : 'RD';
    byId('position-value').innerHTML = `${position}<span>${suffix}</span>`;
    byId('timer-value').innerHTML = `${this.formatTime(lapTime, true)}`;
    byId('nitro-fill').style.width = `${physics.nitro}%`;
    byId('nitro-pct').textContent = `${Math.round(physics.nitro)}%`;
    byId('nitro-status').textContent = physics.boosting ? 'BOOST ENGAGED' : physics.nitro < 99 ? 'RECHARGING' : 'HOLD SHIFT TO ENGAGE';
    byId('nitro-block').classList.toggle('boosting', physics.boosting);
  }

  updateSpeed(physics) {
    const speedKmh = Math.round(physics.speed * 3.6);
    byId('speed-value').textContent = String(speedKmh).padStart(3, '0');
    byId('speed-fill').style.width = `${Math.min(100, speedKmh / 340 * 100)}%`;
    byId('gear-value').textContent = String(physics.gear);
    byId('rpm-value').textContent = Math.round(physics.rpm).toLocaleString('en-US');
    const angle = (physics.distance / this.engine.track.length) * Math.PI * 2 - Math.PI / 2;
    const x = 76 + Math.cos(angle) * 54;
    const y = 44 + Math.sin(angle) * 29;
    byId('map-rider').setAttribute('cx', String(x));
    byId('map-rider').setAttribute('cy', String(y));
  }

  togglePause() {
    if (this.engine.raceState === 'paused') this.resume();
    else if (this.engine.raceState === 'racing' || this.engine.raceState === 'countdown') {
      this.engine.pause();
      byId('pause-overlay').classList.remove('hidden');
    }
  }

  resume() {
    byId('pause-overlay').classList.add('hidden');
    this.engine.resume();
  }

  showMessage(message) {
    byId('message-text').textContent = message;
    byId('race-message').classList.add('visible');
    this.messageTimer = 2.1;
    if (!this.messageTicking) {
      this.messageTicking = true;
      const tick = () => {
        if (this.messageTimer <= 0) {
          byId('race-message').classList.remove('visible');
          this.messageTicking = false;
          return;
        }
        this.messageTimer -= 0.08;
        window.setTimeout(tick, 80);
      };
      window.setTimeout(tick, 80);
    }
  }

  showResults(position) {
    byId('countdown').classList.add('hidden');
    byId('results-overlay').classList.remove('hidden');
    const suffix = position === 1 ? 'ST' : position === 2 ? 'ND' : 'RD';
    byId('result-title').innerHTML = position === 1 ? 'RACE<br /><span>WON.</span>' : 'RACE<br /><span>COMPLETE.</span>';
    byId('result-position').textContent = `${position}${suffix} PLACE`;
    byId('result-time').textContent = this.formatTime(this.engine.bestLap);
    byId('result-speed').innerHTML = `${String(Math.round(this.engine.topSpeed)).padStart(3, '0')} <small>KM/H</small>`;
  }

  formatTime(seconds, hundredths = false) {
    if (!Number.isFinite(seconds)) return '—';
    const mins = Math.floor(seconds / 60).toString().padStart(2, '0');
    const secs = Math.floor(seconds % 60).toString().padStart(2, '0');
    const centis = Math.floor((seconds % 1) * 100).toString().padStart(2, '0');
    return hundredths ? `${mins}:${secs}<span>.${centis}</span>` : `${mins}:${secs}.${centis}`;
  }
}
