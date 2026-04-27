/* =============================================
   time-control.js — Shared simulation time controller
   =============================================
   Provides play/pause, step forward/back, speed control,
   and elapsed time display for all experiments.
   Each experiment hooks in via Lab.TimeControl.bind({ ... })
   ============================================= */

window.Lab = window.Lab || {};

window.Lab.TimeControl = {
  _hooks: null,
  _playing: false,
  _speed: 1.0,
  _el: {},
  _speeds: [0.25, 0.5, 1, 2, 4],
  _timerRAF: null,
  _keyHandler: null,

  /**
   * Mount the time control bar.
   * Inserts a column wrapper around experiment-area so the bar sits
   * BELOW the experiment content without overlapping it.
   */
  mount() {
    this._cleanup();

    const bar = document.createElement('div');
    bar.id = 'time-control-bar';
    bar.className = 'time-control-bar';
    bar.innerHTML = `
      <div class="tc-group tc-left">
        <span class="tc-time" id="tc-time">0.000 s</span>
      </div>
      <div class="tc-group tc-center">
        <button class="tc-btn" id="tc-reset" title="Reset">⏮</button>
        <button class="tc-btn" id="tc-step-back" title="Step back">⏪</button>
        <button class="tc-btn tc-play-btn" id="tc-play" title="Play / Pause">▶</button>
        <button class="tc-btn" id="tc-step-fwd" title="Step forward">⏩</button>
      </div>
      <div class="tc-group tc-right">
        <button class="tc-speed-btn" id="tc-speed-down" title="Slower">🐢</button>
        <span class="tc-speed-label" id="tc-speed-label">1×</span>
        <button class="tc-speed-btn" id="tc-speed-up" title="Faster">🐇</button>
      </div>
    `;

    // Strategy: wrap experiment-area inside a flex-column container
    // so the bar sits below experiment-area without covering content.
    const area = document.getElementById('experiment-area');
    if (area) {
      const parent = area.parentElement; // lab-body
      const col = document.createElement('div');
      col.id = 'tc-column-wrapper';
      // Insert wrapper where experiment-area was
      parent.insertBefore(col, area);
      col.appendChild(area);  // move area into wrapper
      col.appendChild(bar);   // bar below area
    }

    this._el = {
      bar,
      time:       bar.querySelector('#tc-time'),
      reset:      bar.querySelector('#tc-reset'),
      stepBack:   bar.querySelector('#tc-step-back'),
      play:       bar.querySelector('#tc-play'),
      stepFwd:    bar.querySelector('#tc-step-fwd'),
      speedDown:  bar.querySelector('#tc-speed-down'),
      speedLabel: bar.querySelector('#tc-speed-label'),
      speedUp:    bar.querySelector('#tc-speed-up'),
    };

    this._bindUI();
    this._playing = false;
    this._speed = 1.0;
    this._updateSpeedLabel();
    this._updatePlayBtn();

    // Notify experiments that the layout changed so they can resize canvases
    setTimeout(() => window.dispatchEvent(new Event('resize')), 50);
  },

  /** Connect experiment callbacks */
  bind(hooks) {
    this._hooks = hooks;
    this._playing = false;
    this._updatePlayBtn();
  },

  /** Remove the bar, restore DOM, stop timer */
  unmount() {
    this._cleanup();
    this._hooks = null;
    this._playing = false;
    this._speed = 1.0;
  },

  /** Internal: tear down everything */
  _cleanup() {
    if (this._timerRAF) { cancelAnimationFrame(this._timerRAF); this._timerRAF = null; }
    if (this._keyHandler) { document.removeEventListener('keydown', this._keyHandler); this._keyHandler = null; }

    // Remove bar
    const bar = document.getElementById('time-control-bar');
    if (bar) bar.remove();

    // Unwrap: move experiment-area back to lab-body
    const col = document.getElementById('tc-column-wrapper');
    if (col) {
      const parent = col.parentElement;
      const area = document.getElementById('experiment-area');
      if (area && parent) {
        parent.insertBefore(area, col);
      }
      col.remove();
    }
  },

  getSpeed() {
    return this._speed;
  },

  setPlaying(val) {
    this._playing = !!val;
    this._updatePlayBtn();
  },

  _startTimeLoop() {
    const self = this;
    const tick = () => {
      if (self._hooks && self._hooks.getTime) {
        const t = self._hooks.getTime();
        if (self._el.time) {
          self._el.time.textContent = t.toFixed(3) + ' s';
        }
      }
      self._timerRAF = requestAnimationFrame(tick);
    };
    self._timerRAF = requestAnimationFrame(tick);
  },

  _bindUI() {
    const self = this;
    const e = this._el;

    e.play.addEventListener('click', () => {
      if (!self._hooks) return;
      self._playing = !self._playing;
      self._updatePlayBtn();
      if (self._playing) {
        self._hooks.onPlay();
      } else {
        self._hooks.onPause();
      }
    });

    e.reset.addEventListener('click', () => {
      if (!self._hooks) return;
      self._playing = false;
      self._updatePlayBtn();
      self._hooks.onReset();
      if (self._el.time) self._el.time.textContent = '0.000 s';
    });

    e.stepFwd.addEventListener('click', () => {
      if (!self._hooks) return;
      self._hooks.onStep(1);
    });

    e.stepBack.addEventListener('click', () => {
      if (!self._hooks) return;
      self._hooks.onStep(-1);
    });

    e.speedDown.addEventListener('click', () => {
      const idx = self._speeds.indexOf(self._speed);
      if (idx > 0) {
        self._speed = self._speeds[idx - 1];
        self._updateSpeedLabel();
        if (self._hooks) self._hooks.onSpeedChange(self._speed);
      }
    });

    e.speedUp.addEventListener('click', () => {
      const idx = self._speeds.indexOf(self._speed);
      if (idx < self._speeds.length - 1) {
        self._speed = self._speeds[idx + 1];
        self._updateSpeedLabel();
        if (self._hooks) self._hooks.onSpeedChange(self._speed);
      }
    });

    this._keyHandler = (ev) => {
      if (ev.target.tagName === 'INPUT' || ev.target.tagName === 'TEXTAREA') return;
      if (ev.code === 'Space') { ev.preventDefault(); e.play.click(); }
      else if (ev.code === 'ArrowRight') { ev.preventDefault(); e.stepFwd.click(); }
      else if (ev.code === 'ArrowLeft') { ev.preventDefault(); e.stepBack.click(); }
    };
    document.addEventListener('keydown', this._keyHandler);
    this._startTimeLoop();
  },

  _updatePlayBtn() {
    if (this._el.play) {
      this._el.play.textContent = this._playing ? '⏸' : '▶';
      this._el.play.classList.toggle('active', this._playing);
    }
  },

  _updateSpeedLabel() {
    if (this._el.speedLabel) {
      this._el.speedLabel.textContent = this._speed + '×';
    }
  }
};
