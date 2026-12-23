// Shared browser runtime for skeletons: canvas sizing, DOM labels over the world, iOS quirks.
import { renderText } from './text.js';

/** Keep a canvas sized to its box at devicePixelRatio (capped). Returns a live view object. */
export function fitCanvas(canvas, { maxDpr = 2 } = {}) {
  const view = { ctx: canvas.getContext('2d'), width: 0, height: 0, dpr: 1 };
  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    view.dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    view.width = rect.width;
    view.height = rect.height;
    canvas.width = Math.round(rect.width * view.dpr);
    canvas.height = Math.round(rect.height * view.dpr);
    view.ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  };
  new ResizeObserver(resize).observe(canvas);
  resize();
  return view;
}

/**
 * Hebrew labels that follow world entities. place(id, text, x, y) in world pixels;
 * prune(ids) removes labels whose entity is gone. Elements are reused frame to frame.
 */
export function labelLayer(container) {
  const layer = document.createElement('div');
  layer.className = 'labels';
  container.append(layer);
  const live = new Map();
  return {
    place(id, text, x, y, className = '') {
      let entry = live.get(id);
      if (!entry) {
        const el = document.createElement('div');
        el.className = `world-label ${className}`.trim();
        layer.append(el);
        entry = { el, text: null };
        live.set(id, entry);
      }
      if (entry.text !== text) renderText(entry.el, (entry.text = text));
      entry.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
      return entry.el;
    },
    prune(ids) {
      for (const [id, entry] of live) if (!ids.has(id)) (entry.el.remove(), live.delete(id));
    },
  };
}

/** iOS Safari: no double-tap or pinch zoom inside the game. */
export function preventZoom(root = document) {
  root.addEventListener('gesturestart', (e) => e.preventDefault());
  root.addEventListener('dblclick', (e) => e.preventDefault());
}

/** Run fn once on the first touch/click (iOS only allows audio after a gesture). */
export function onFirstGesture(fn) {
  const once = () => {
    window.removeEventListener('pointerdown', once, true);
    fn();
  };
  window.addEventListener('pointerdown', once, true);
}

/** Load the kit fonts for Hebrew and Latin; resolves true when every face loaded. */
export async function fontsReady(families = ['Heebo Variable', 'Rubik Variable']) {
  const samples = ['אבגד', 'Abc 123'];
  await Promise.all(families.flatMap((f) => samples.map((s) => document.fonts.load(`600 16px "${f}"`, s))));
  return families.every((f) => samples.every((s) => document.fonts.check(`600 16px "${f}"`, s)));
}
