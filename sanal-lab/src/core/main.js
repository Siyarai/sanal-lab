/* =============================================
   main.js — Application entry point & core bootstrapping
   ============================================= */

document.addEventListener('DOMContentLoaded', () => {
  // Initialize the dynamic navigation tree to ensure all registered modules are accessible via the UI
  ExperimentRegistry.buildNav();

  // Apply cached user theme preferences (dark/light) immediately on startup to prevent UI flashing
  window.Lab.Theme.init();

  // Attach responsive navigation controls to ensure mobile accessibility on smaller viewports
  const hamburger = document.getElementById('nav-hamburger');
  const nav = document.getElementById('lab-nav');
  if (hamburger && nav) {
    hamburger.addEventListener('click', () => {
      nav.classList.toggle('open');
    });

    // Enhance mobile UX by allowing natural dismissal of the off-canvas menu via outside clicks
    document.addEventListener('click', (e) => {
      if (window.innerWidth <= 768 &&
          nav.classList.contains('open') &&
          !nav.contains(e.target) &&
          e.target !== hamburger) {
        nav.classList.remove('open');
      }
    });
  }

  // Parse URL hash for deep linking support, falling back to a default module to ensure the app never loads empty
  const hash = window.location.hash.replace('#', '');
  const validExperiment = hash && ExperimentRegistry._experiments[hash];
  ExperimentRegistry.load(validExperiment ? hash : 'free-fall');

  // Synchronize internal application state with native browser history (back/forward) events
  window.addEventListener('hashchange', () => {
    const newHash = window.location.hash.replace('#', '');
    if (newHash && ExperimentRegistry._experiments[newHash] && newHash !== ExperimentRegistry._active) {
      ExperimentRegistry.load(newHash);
    }
  });
});