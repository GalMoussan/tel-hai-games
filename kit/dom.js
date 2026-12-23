// h(tag, attrs, ...children): tiny DOM builder. Every string child goes through renderText, so mixed
// Hebrew/English/number text is always bidi-safe. Attributes starting with "on" become listeners.
import { renderText } from './text.js';

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false) continue;
    el.append(typeof child === 'string' || typeof child === 'number' ? renderText(document.createElement('span'), String(child)) : child);
  }
  return el;
}
