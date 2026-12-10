// UI utility helpers: HTML escaping, deterministic shuffling/sampling, and toasts.
// Kept safe to import in Node tests (DOM is only touched inside toast()).

const TEXT = {
  defaultToast: '系統通知',
};

const ESCAPE_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function esc(str) {
  if (str === null || str === undefined) return '';
  return String(str).replace(/[&<>"']/g, (ch) => ESCAPE_MAP[ch]);
}

export function shuffle(arr, rng = Math.random) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function sample(arr, n, rng = Math.random) {
  if (!Array.isArray(arr) || n <= 0) return [];
  const count = Math.min(n, arr.length);
  return shuffle(arr, rng).slice(0, count);
}

export function toast(message, { duration = 3000 } = {}) {
  if (typeof document === 'undefined') return null;

  let container = document.getElementById('kr-toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'kr-toast-container';
    container.className = 'kr-toast-container';
    document.body.appendChild(container);
  }

  const el = document.createElement('div');
  el.className = 'kr-toast';
  el.setAttribute('role', 'status');
  el.textContent = message ? String(message) : TEXT.defaultToast;
  container.appendChild(el);

  setTimeout(() => {
    el.remove();
  }, duration);

  return el;
}
