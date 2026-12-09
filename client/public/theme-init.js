// Sets the theme before the page paints. Campusly opens in light mode; dark mode only when the person chose it.
// Kept as a file so the page needs no inline script.
try { var t = localStorage.getItem('campusly-theme'); document.documentElement.dataset.theme = t === 'dark' ? 'dark' : 'light'; } catch (e) { document.documentElement.dataset.theme = 'light'; }
