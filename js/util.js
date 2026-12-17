// Small helpers shared by the mockups.

// Resolve any CSS color (including oklch) to a hex string three.js understands.
const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
export function cssColor(input) {
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = '#000';
  probe.fillStyle = input;
  probe.fillRect(0, 0, 1, 1);
  const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
  return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
}
export function cssVar(name, el = document.documentElement) {
  return cssColor(getComputedStyle(el).getPropertyValue(name).trim());
}

// Split a heading into masked lines (re-splits on resize so lines never overflow).
export function splitLines(el) {
  const source = el.dataset.source ?? el.innerHTML;
  el.dataset.source = source;
  el.innerHTML = source;
  const words = [];
  const walk = node => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === 3) {
        const parts = child.textContent.split(/(\s+)/);
        const frag = document.createDocumentFragment();
        for (const part of parts) {
          if (!part) continue;
          if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(' ')); continue; }
          const w = document.createElement('span');
          w.className = 'w';
          w.style.display = 'inline-block';
          w.textContent = part;
          frag.appendChild(w);
          words.push(w);
        }
        child.replaceWith(frag);
      } else if (child.nodeType === 1 && child.tagName !== 'BR') {
        walk(child);
      }
    }
  };
  walk(el);
  const lines = [];
  let top = null;
  for (const w of words) {
    const t = Math.round(w.offsetTop);
    if (top === null || Math.abs(t - top) > 4) { lines.push([]); top = t; }
    lines[lines.length - 1].push(w.textContent);
  }
  el.innerHTML = lines.map((l, i) => `<span class="line" style="--i:${i}"><span>${l.join(' ')}</span></span>`).join('');
  el.setAttribute('aria-label', el.textContent);
  return lines.length;
}

export function onResizeDebounced(fn, ms = 180) {
  let t = 0, lastW = window.innerWidth;
  window.addEventListener('resize', () => {
    clearTimeout(t);
    t = setTimeout(() => { if (window.innerWidth !== lastW) { lastW = window.innerWidth; fn(); } }, ms);
  });
}

export const smoothstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const mix = (a, b, t) => a + (b - a) * t;

// Interpolate between keyframes [{p, ...values}] by progress.
export function keyframes(frames, p) {
  if (p <= frames[0].p) return { ...frames[0] };
  for (let i = 0; i < frames.length - 1; i++) {
    const a = frames[i], b = frames[i + 1];
    if (p <= b.p) {
      const t = smoothstep(a.p, b.p, p);
      const out = {};
      for (const k in a) if (k !== 'p') out[k] = mix(a[k], b[k] ?? a[k], t);
      return out;
    }
  }
  return { ...frames[frames.length - 1] };
}

// Create a 3D instance only when its container nears the viewport.
// Falls back to an idle-time start so jumping straight past a section never leaves it empty.
export function whenNear(el, fn, margin = '600px', idleAfter = 3500) {
  let done = false;
  const run = () => { if (done) return; done = true; io.disconnect(); fn(); };
  const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) run(); }, { rootMargin: margin });
  io.observe(el);
  if (idleAfter) {
    const idle = window.requestIdleCallback || (cb => setTimeout(cb, 200));
    setTimeout(() => idle(run, { timeout: 2000 }), idleAfter);
  }
}

// Render still product shots from the live model (used for spec sheets and lineups).
export async function renderShots(createTessel, shots, common = {}) {
  const holder = document.createElement('div');
  holder.style.cssText = 'position:fixed;left:0;top:0;width:900px;height:600px;opacity:0;pointer-events:none;z-index:-1';
  document.body.appendChild(holder);
  const out = [];
  for (const shot of shots) {
    const m = await createTessel(holder, { ...common, ...shot.opts, intro: false, interactive: false, parallax: 0 });
    m.skipIntro();
    await new Promise(r => setTimeout(r, shot.wait || 500));
    out.push(m.snapshot(shot.w || 1200, shot.h || 800));
    m.dispose();
  }
  holder.remove();
  return out;
}
