// Headlines whose letters arrive one by one and swell toward the cursor.
// Reads layout only when something moved; writes only values that changed.
export function createType(panels, calm) {
  const lines = panels.map((p) => {
    const h = p.querySelector('h1, h2');
    if (!h || h.classList.contains('sr')) return [];
    h.setAttribute('aria-label', [...h.querySelectorAll('span')].map((s) => s.textContent).join(' '));
    h.setAttribute('role', 'heading'); h.setAttribute('aria-level', h.tagName[1]);
    const out = [];
    for (const span of h.querySelectorAll('span')) {
      const text = span.textContent;
      span.textContent = ''; span.setAttribute('aria-hidden', 'true');
      for (const c of text) {
        const el = document.createElement('i');
        el.className = 'ch'; el.style.fontStyle = 'normal'; el.textContent = c;
        span.append(el);
        out.push({ el, x: 0, y: 0, near: 0, w: 0, g: 0, tf: '' });
      }
    }
    return out;
  });
  const measured = panels.map(() => false);
  let px = -9999, py = -9999, on = 0;
  return {
    dirty() { measured.fill(false); },
    pointer(p, amount) { px = (p.x * 0.5 + 0.5) * innerWidth; py = (0.5 - p.y * 0.5) * innerHeight; on = amount; },
    draw(n, v, width, dir) {
      const list = lines[n], N = list.length;
      if (!N) return;
      if (v > 0.99 && !measured[n]) {
        measured[n] = true;
        for (const c of list) { const r = c.el.getBoundingClientRect(); c.x = r.left + r.width / 2; c.y = r.top + r.height / 2; }
      }
      const reach = innerHeight * 0.2;
      list.forEach((c, i) => {
        const k = calm ? v : Math.min(1, Math.max(0, v * 1.7 - (i / N) * 0.7)), e = 1 - (1 - k) ** 3;
        const d2 = measured[n] ? ((c.x - px) ** 2 + (c.y - py) ** 2) / (reach * reach) : 9;
        c.near += (Math.exp(-d2 * 2) * on - c.near) * 0.14;
        const w = Math.round(56 + (width - 56) * e + c.near * 40), g = Math.round(780 - c.near * 330);
        if (w !== c.w || g !== c.g) { c.el.style.fontVariationSettings = `'wdth' ${Math.min(150, w)}, 'wght' ${g}`; c.w = w; c.g = g; }
        const q = calm ? 0 : 1 - e;
        const tf = q < 0.002 && c.near < 0.01 ? 'none' : `translateY(${(q * 0.9 * dir - c.near * 0.1).toFixed(3)}em) rotate(${(q * (i % 2 ? 26 : -20) * dir).toFixed(1)}deg)`;
        if (tf !== c.tf) { c.el.style.transform = tf; c.tf = tf; }
      });
    },
  };
}
