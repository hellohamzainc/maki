(() => {
  const SCHEMES = {
    light: ['Light', 0, '#F4F4F5', '#FFFFFF', '#1D1D1F', '#F0542C'],
    dark: ['Dark', 1, '#262626', '#181818', '#F4F4F4', '#FF6A3D'],
    graphite: ['Graphite', 0, '#E1E3E8', '#F6F7F8', '#18181B', '#F0542C'],
    carbon: ['Carbon', 1, '#000000', '#0B0B0B', '#FAFAFA', '#FF6A3D'],
  };
  const MOVED = {
    mono: 'graphite', porcelain: 'graphite', studio: 'graphite',
    obsidian: 'carbon', midnight: 'carbon', espresso: 'carbon', 'studio-night': 'carbon',
    dusk: 'dark', forest: 'dark', ocean: 'dark', plum: 'dark', wine: 'dark', discord: 'dark',
    rose: 'light', peach: 'light', butter: 'light', sky: 'light', lilac: 'light', mint: 'light', linen: 'light',
  };
  const scheme = t => t === 'system' || Object.hasOwn(SCHEMES, t) ? t : MOVED[t] || 'light';
  const NAMED = { vermilion: '#F0542C', blue: '#2F6FEB', green: '#1F9D5C', violet: '#7C5CE6', pink: '#E0457B', amber: '#E59A12', graphite: '#3D3B36' };
  const HEX = /^#[0-9a-f]{6}$/i;
  const accent = a => HEX.test(a) ? a.toLowerCase() : Object.hasOwn(NAMED, a) ? a : 'vermilion';
  const hexOf = a => HEX.test(a) ? a.toLowerCase() : NAMED[a] || NAMED.vermilion;
  const inkOn = hex => {
    const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    return .2126 * c[0] + .7152 * c[1] + .0722 * c[2] > .4 ? '#1B1A17' : '#FFFFFF';
  };
  const apply = (theme, a) => {
    const r = document.documentElement;
    r.classList.add('no-tx');
    requestAnimationFrame(() => requestAnimationFrame(() => r.classList.remove('no-tx')));
    theme = scheme(theme);
    const t = theme === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : theme;
    r.dataset.theme = SCHEMES[t][1] ? 'dark' : 'light';
    r.classList.toggle('dark', !!SCHEMES[t][1]);
    r.dataset.scheme = t;
    r.classList.add('soft');
    a = accent(a);
    if (HEX.test(a)) {
      r.dataset.accent = 'custom';
      r.style.setProperty('--accent-base', a);
      r.style.setProperty('--accent-ink', inkOn(a));
    } else {
      r.style.removeProperty('--accent-base');
      r.style.removeProperty('--accent-ink');
      if (a !== 'vermilion') r.dataset.accent = a;
      else delete r.dataset.accent;
    }
    const m = document.querySelector('meta[name=theme-color]');
    if (m) m.content = SCHEMES[t][2];
  };
  window.natinoTheme = { SCHEMES, NAMED, apply, scheme, accent, hexOf };
  document.documentElement.classList.toggle('mac', /Mac|iPhone|iPad/.test(navigator.platform));
  let s = {};
  try { s = JSON.parse(localStorage.getItem('npplus.ui')) || {}; } catch {}
  apply(s.theme, s.accent);
  // The first paint comes before the app's modules: these give its empty panes the saved widths (#app.booting in css/app.css).
  const r = document.documentElement, solo = /[?&]solo=/.test(location.search), px = (v, lo, hi) => Math.min(hi, Math.max(lo, +v)) + 'px';
  r.classList.toggle('boot-no-side', solo || (s.deskSide ?? s.side) === false);
  r.classList.toggle('boot-no-rail', solo || s.rail !== true);
  if (+s.sideW) r.style.setProperty('--boot-side', px(s.sideW, 230, 440));
  if (+s.railW) r.style.setProperty('--boot-rail', px(s.railW, 200, 480));
})();
