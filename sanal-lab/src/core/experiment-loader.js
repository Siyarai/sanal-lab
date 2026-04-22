/* =============================================
   experiment-loader.js — Experiment registry & loader
   ============================================= */

// Establish a single global namespace to prevent scope pollution and naming collisions
window.Lab = window.Lab || {};

window.Lab.ExperimentRegistry = {
  _experiments: {},
  _active: null,

  register(id, module) {
    this._experiments[id] = module;
    console.log(`[Lab] Experiment registered: ${id}`);
  },

  load(id) {
    const area = document.getElementById('experiment-area');
    const exp  = this._experiments[id];
    if (!exp) {
      console.error(`[Lab] Experiment not found: ${id}`);
      this._showError(area, `Experiment "${id}" not found.`);
      return;
    }

    // Ensure memory is freed and DOM is cleared before mounting a new instance to prevent memory leaks
    if (this._active) {
      const prev = this._experiments[this._active];
      try {
        if (prev?.destroy) prev.destroy();
      } catch (e) {
        console.warn('[Lab] Error during experiment cleanup:', e);
      }
      area.innerHTML = '';
    }

    this._active = id;

    // Maintain application state in the URL for direct linking and browser history navigation
    if (window.location.hash !== `#${id}`) {
      history.replaceState(null, '', `#${id}`);
    }

    // Synchronize UI header metadata with the currently active experiment context
    document.getElementById('exp-badge').textContent  = exp.meta.name;
    document.getElementById('branch-badge').textContent = exp.meta.branch;

    // Reflect current active state in the sidebar navigation for user orientation
    document.querySelectorAll('.nav-exp-item').forEach(el => {
      el.classList.toggle('active', el.dataset.id === id);
    });

    // Provide immediate visual feedback to the user while the experiment module is mounting
    this._showLoading(area);

    // Attempt to mount the experiment safely, catching any runtime initialization errors to prevent application crash
    try {
      exp.init(area);
    } catch (e) {
      console.error(`[Lab] Error initializing experiment (${id}):`, e);
      this._showError(area, `Failed to load experiment: ${e.message}`);
    }

    // Auto-collapse the sidebar on smaller viewports to maximize the experiment viewing area
    const nav = document.getElementById('lab-nav');
    if (nav && window.innerWidth <= 768) {
      nav.classList.remove('open');
    }
  },

  _showLoading(area) {
    area.innerHTML = `
      <div class="loading-state">
        <div class="loading-spinner"></div>
        <span class="loading-text">Loading experiment…</span>
      </div>`;
  },

  _showError(area, message) {
    area.innerHTML = `
      <div class="loading-state">
        <div style="font-size: 36px; margin-bottom: 12px;">⚠️</div>
        <span class="loading-text" style="color: var(--color-red-text);">${message}</span>
      </div>`;
  },

  /** Dynamically generates the sidebar navigation tree based on registered module metadata */
  buildNav() {
    const lists = {
      fizik: document.getElementById('nav-fizik'),
      kimya: document.getElementById('nav-kimya'),
    };

    Object.entries(this._experiments).forEach(([id, exp]) => {
      const branch = exp.meta.navBranch || 'fizik';
      const list   = lists[branch];
      if (!list) return;

      const li = document.createElement('li');
      li.className    = 'nav-exp-item';
      li.dataset.id   = id;
      li.textContent  = exp.meta.name;
      li.addEventListener('click', () => this.load(id));
      list.appendChild(li);
    });

    // Attach accordion behavior for branch headers to allow users to manage vertical screen space
    document.querySelectorAll('.nav-branch-title').forEach(title => {
      title.addEventListener('click', () => {
        const branch = title.parentElement;
        branch.classList.toggle('collapsed');
      });
    });
  },

  list() {
    return Object.entries(this._experiments).map(([id, e]) => ({ id, ...e.meta }));
  }
};

// Maintain legacy support for modules calling the registry directly without the Lab namespace
const ExperimentRegistry = window.Lab.ExperimentRegistry;

/* =============================================
   Theme Management
   ============================================= */
window.Lab.Theme = {
  _key: 'sanal-lab-theme',

  init() {
    const saved = localStorage.getItem(this._key);
    const btn = document.getElementById('theme-toggle');
    if (!btn) return;

    if (saved) {
      document.documentElement.setAttribute('data-theme', saved);
      btn.textContent = saved === 'dark' ? '☀️' : '🌙';
    } else {
      // Fallback to the OS-level color scheme preference if no local override exists
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      btn.textContent = prefersDark ? '☀️' : '🌙';
    }

    btn.addEventListener('click', () => this.toggle());
  },

  toggle() {
    const btn = document.getElementById('theme-toggle');
    const current = document.documentElement.getAttribute('data-theme');
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;

    let newTheme;
    if (current) {
      newTheme = current === 'dark' ? 'light' : 'dark';
    } else {
      newTheme = prefersDark ? 'light' : 'dark';
    }

    document.documentElement.setAttribute('data-theme', newTheme);
    localStorage.setItem(this._key, newTheme);
    btn.textContent = newTheme === 'dark' ? '☀️' : '🌙';
  },

  isDark() {
    const saved = document.documentElement.getAttribute('data-theme');
    if (saved) return saved === 'dark';
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
};