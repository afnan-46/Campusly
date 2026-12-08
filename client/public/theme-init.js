// Sets the saved light/dark theme before the page paints. Kept as a file so the page needs no inline script.
try { var t = localStorage.getItem('campusly-theme'); if (t) document.documentElement.dataset.theme = t; } catch (e) {}
