/* Applies the last resolved palette before React mounts, avoiding a flash.
   Must stay in sync with src/lib/theme.ts (palette + tone are separate). */
(function () {
  try {
    var LIGHT_PALETTES = ['paper', 'celadon'];
    var LEGACY = { dark: 'deepSpace', light: 'paper' };
    var root = document.documentElement;
    var palette = window.localStorage.getItem('loom-theme') || '';
    var tone = window.localStorage.getItem('loom-tone') || '';

    if (LEGACY[palette]) palette = LEGACY[palette];
    if (!palette) {
      palette = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches
        ? 'paper'
        : 'deepSpace';
    }
    if (tone !== 'light' && tone !== 'dark') {
      tone = LIGHT_PALETTES.indexOf(palette) >= 0 ? 'light' : 'dark';
    }

    root.dataset.theme = palette;
    root.dataset.tone = tone;
    root.style.colorScheme = tone;
  } catch (error) {
    /* storage can be unavailable in sandboxed previews */
  }
})();
