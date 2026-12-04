/* SEIF AUDIO - canvas-transform.js (v2)
 * Layer geometry: x, y (center), width, height, rotation (radians).
 * Other names are declared once in api.schema; nothing is guessed.
 * View: canvasPixel = world * zoom + pan
 */
(function (root) {
  'use strict';
  const SEIF = (root.SEIF = root.SEIF || {});

  const HANDLES = {
    nw: [-1, -1], n: [0, -1], ne: [1, -1], e: [1, 0],
    se: [1, 1],   s: [0, 1],  sw: [-1, 1], w: [-1, 0]
  };
  // Matches SEIF core layer model by default: x/y are center, w/h are dimensions, rot is radians.
  // Override only when a renderer uses a different model via api.schema.
  const SCHEMA = { x: 'x', y: 'y', width: 'w', height: 'h', rotation: 'rot', degrees: false };
  const attached = new WeakMap(); // canvas -> detach()

  const rotate = (x, y, a) => ({
    x: x * Math.cos(a) - y * Math.sin(a),
    y: x * Math.sin(a) + y * Math.cos(a)
  });

  function read(layer, schema = SCHEMA) {
    if (!layer) throw new TypeError('SEIF.Transform: layer is required');
    const r = Number(layer[schema.rotation] || 0);
    const g = {
      x: Number(layer[schema.x]), y: Number(layer[schema.y]),
      width: Number(layer[schema.width]), height: Number(layer[schema.height]),
      rotation: schema.degrees ? r * Math.PI / 180 : r
    };
    if (![g.x, g.y, g.width, g.height, g.rotation].every(Number.isFinite) || g.width <= 0 || g.height <= 0) {
      throw new TypeError('SEIF.Transform: invalid layer geometry; check api.schema and layer dimensions');
    }
    return g;
  }

  function write(layer, g, schema = SCHEMA) {
    layer[schema.x] = g.x;
    layer[schema.y] = g.y;
    layer[schema.width] = g.width;
    layer[schema.height] = g.height;
    layer[schema.rotation] = schema.degrees ? g.rotation * 180 / Math.PI : g.rotation;
  }

  // CSS box of the drawn bitmap (excludes border and padding)
  function contentBox(canvas) {
    const r = canvas.getBoundingClientRect();
    if (!root.getComputedStyle) return r;
    const s = root.getComputedStyle(canvas);
    const n = v => parseFloat(v) || 0;
    // Ratio between on-screen size and layout size (CSS scale on a parent)
    const kx = canvas.offsetWidth ? r.width / canvas.offsetWidth : 1;
    const ky = canvas.offsetHeight ? r.height / canvas.offsetHeight : 1;
    const l = (n(s.borderLeftWidth) + n(s.paddingLeft)) * kx;
    const t = (n(s.borderTopWidth) + n(s.paddingTop)) * ky;
    const rt = (n(s.borderRightWidth) + n(s.paddingRight)) * kx;
    const b = (n(s.borderBottomWidth) + n(s.paddingBottom)) * ky;
    let box = { left: r.left + l, top: r.top + t, width: r.width - l - rt, height: r.height - t - b };
    if (!(box.width > 0 && box.height > 0 && canvas.width > 0 && canvas.height > 0)) {
      throw new RangeError('SEIF.Transform: canvas has no measurable content area');
    }
    if (s.objectFit === 'contain') {
      const k = Math.min(box.width / canvas.width, box.height / canvas.height);
      const w = canvas.width * k, h = canvas.height * k;
      box = { left: box.left + (box.width - w) / 2, top: box.top + (box.height - h) / 2, width: w, height: h };
    }
    return box;
  }

  function screenToCanvas(clientX, clientY, canvas) {
    const b = contentBox(canvas);
    return {
      x: (clientX - b.left) * canvas.width / b.width,
      y: (clientY - b.top) * canvas.height / b.height
    };
  }

  const canvasToWorld = (p, view) => {
    if (!view || !Number.isFinite(view.zoom) || view.zoom <= 0) throw new RangeError('SEIF.Transform: view.zoom must be positive');
    return { x: (p.x - view.panX) / view.zoom, y: (p.y - view.panY) / view.zoom };
  };
  const worldToCanvas = (p, view) => ({
    x: p.x * view.zoom + view.panX,
    y: p.y * view.zoom + view.panY
  });
  const screenToWorld = (cx, cy, canvas, view) =>
    canvasToWorld(screenToCanvas(cx, cy, canvas), view);

  // New view that keeps the world point under the cursor fixed
  function zoomAt(view, clientX, clientY, canvas, zoom) {
    const c = screenToCanvas(clientX, clientY, canvas);
    const w = canvasToWorld(c, view);
    const z = Math.min(20, Math.max(0.05, zoom));
    return { zoom: z, panX: c.x - w.x * z, panY: c.y - w.y * z };
  }

  // Size of one CSS pixel in world units
  const cssPixel = (canvas, view) => {
    if (!view || !Number.isFinite(view.zoom) || view.zoom <= 0) throw new RangeError('SEIF.Transform: view.zoom must be positive');
    return canvas.width / contentBox(canvas).width / view.zoom;
  };

  const toLocal = (g, p) => rotate(p.x - g.x, p.y - g.y, -g.rotation);
  function toWorld(g, lx, ly) {
    const q = rotate(lx, ly, g.rotation);
    return { x: q.x + g.x, y: q.y + g.y };
  }

  function handlePoints(g, unit) {
    const out = {};
    for (const [name, [hx, hy]] of Object.entries(HANDLES)) {
      out[name] = toWorld(g, hx * g.width / 2, hy * g.height / 2);
    }
    out.rotate = toWorld(g, 0, -g.height / 2 - 28 * unit);
    return out;
  }

  function hitHandle(g, p, unit) {
    let best = null, bestDistance = 10 * unit;
    for (const [name, q] of Object.entries(handlePoints(g, unit))) {
      const d = Math.hypot(p.x - q.x, p.y - q.y);
      if (d <= bestDistance) { best = name; bestDistance = d; }
    }
    return best;
  }

  function contains(g, p) {
    const q = toLocal(g, p);
    return Math.abs(q.x) <= g.width / 2 && Math.abs(q.y) <= g.height / 2;
  }

  // Fixed point: opposite corner/edge, or the center with fromCenter
  function resize(start, handle, p, options = {}) {
    const [hx, hy] = HANDLES[handle];
    const min = options.minSize || 10;
    const factor = options.fromCenter ? 2 : 1;
    const ax = options.fromCenter ? 0 : -hx * start.width / 2;
    const ay = options.fromCenter ? 0 : -hy * start.height / 2;
    const q = toLocal(start, p);
    let width = hx ? (q.x - ax) * hx * factor : start.width;
    let height = hy ? (q.y - ay) * hy * factor : start.height;

    if (options.keepRatio) {
      const sx = width / start.width, sy = height / start.height;
      let s = !hy ? sx : !hx ? sy : Math.max(sx, sy);
      s = Math.max(s, min / start.width, min / start.height);
      width = start.width * s;
      height = start.height * s;
    } else {
      if (hx) width = Math.max(min, width);
      if (hy) height = Math.max(min, height);
    }

    const cx = options.fromCenter ? 0 : ax + hx * width / 2;
    const cy = options.fromCenter ? 0 : ay + hy * height / 2;
    const center = toWorld(start, cx, cy);
    return { x: center.x, y: center.y, width, height, rotation: start.rotation };
  }

  const angleTo = (g, p) => Math.atan2(p.y - g.y, p.x - g.x);
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)); // (-PI, PI]
  const snapAngle = a => Math.round(a / (Math.PI / 12)) * (Math.PI / 12);

  function drawSelection(ctx, layer, view, canvas, schema = SCHEMA) {
    if (!layer || layer.visible === false) return;
    const unit = cssPixel(canvas, view);
    const p = handlePoints(read(layer, schema), unit);
    ctx.save();
    ctx.setTransform(view.zoom, 0, 0, view.zoom, view.panX, view.panY);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.filter = 'none';
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = layer.locked ? '#999' : '#ffc83d';
    ctx.fillStyle = '#111';
    ctx.lineWidth = 1.5 * unit;
    ctx.setLineDash(layer.locked ? [6 * unit, 4 * unit] : []);
    ctx.beginPath();
    [p.nw, p.ne, p.se, p.sw].forEach((q, i) => ctx[i ? 'lineTo' : 'moveTo'](q.x, q.y));
    ctx.closePath();
    if (!layer.locked) {
      ctx.moveTo(p.n.x, p.n.y);
      ctx.lineTo(p.rotate.x, p.rotate.y);
    }
    ctx.stroke();
    if (!layer.locked) {
      for (const q of Object.values(p)) {
        ctx.beginPath();
        ctx.arc(q.x, q.y, 5 * unit, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /* api: getLayers(), getSelected(), getView(), select(layer|null),
   *      redraw(), commit(layer), schema (optional).
   * Default schema matches core.js: { x:'x', y:'y', width:'w', height:'h', rotation:'rot' }.
   * The host must supply commit(layer) as a bridge to SEIF.commit('Transform layer').
   */
  function attach(canvas, api) {
    for (const name of ['getLayers', 'getSelected', 'getView', 'select', 'redraw', 'commit']) {
      if (typeof api[name] !== 'function') throw new TypeError('SEIF.Transform: missing api.' + name);
    }
    if (attached.has(canvas)) attached.get(canvas)();
    const schema = { ...SCHEMA, ...api.schema };
    for (const key of ['x', 'y', 'width', 'height', 'rotation']) {
      if (typeof schema[key] !== 'string' || !schema[key]) throw new TypeError('SEIF.Transform: invalid api.schema.' + key);
    }
    let drag = null;

    const point = e => screenToWorld(e.clientX, e.clientY, canvas, api.getView());

    function finish(save) {
      if (!drag) return;
      const d = drag;
      drag = null; // first, so lostpointercapture cannot re-enter
      if (canvas.hasPointerCapture(d.id)) canvas.releasePointerCapture(d.id);
      if (d.changed && !save) Object.assign(d.layer, d.original);
      if (d.changed && save) api.commit(d.layer);
      api.redraw();
    }

    function down(e) {
      if (drag || e.button !== 0) return;
      const p = point(e);
      const unit = cssPixel(canvas, api.getView());
      let layer = api.getSelected();
      let mode = layer && !layer.locked && layer.visible !== false
        ? hitHandle(read(layer, schema), p, unit) : null;

      if (!mode) {
        // getLayers() is ordered bottom to top; locked layers stay selectable
        layer = [...api.getLayers()].reverse()
          .find(l => l.visible !== false && contains(read(l, schema), p)) || null;
        api.select(layer);
        mode = layer && !layer.locked ? 'move' : null;
      }
      if (mode) {
        const start = read(layer, schema);
        const original = {};
        for (const k of ['x', 'y', 'width', 'height', 'rotation']) original[schema[k]] = layer[schema[k]];
        // Distance between cursor and handle center, so the edge does not jump
        let offset = { x: 0, y: 0 };
        if (HANDLES[mode]) {
          const h = handlePoints(start, unit)[mode];
          offset = { x: h.x - p.x, y: h.y - p.y };
        }
        drag = {
          mode, layer, start, original, offset, from: p, changed: false, id: e.pointerId,
          sx: e.clientX, sy: e.clientY, lastAngle: angleTo(start, p), turned: 0
        };
        canvas.setPointerCapture(e.pointerId);
        e.preventDefault();
      }
      api.redraw();
    }

    function move(e) {
      if (!drag || e.pointerId !== drag.id) return;
      // A click with a tiny tremor is not an edit
      if (!drag.changed && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 2) return;
      drag.changed = true;
      const p = point(e);
      const { mode, start, from, offset } = drag;
      let g = { ...start };
      if (mode === 'move') {
        g.x += p.x - from.x;
        g.y += p.y - from.y;
      } else if (mode === 'rotate') {
        const a = angleTo(start, p);
        drag.turned += wrap(a - drag.lastAngle); // continuous across +-180
        drag.lastAngle = a;
        g.rotation = start.rotation + drag.turned;
        if (e.shiftKey) g.rotation = snapAngle(g.rotation);
      } else {
        g = resize(start, mode, { x: p.x + offset.x, y: p.y + offset.y },
                   { keepRatio: e.shiftKey, fromCenter: e.altKey });
      }
      write(drag.layer, g, schema);
      api.redraw();
    }

    const up = e => { if (drag && e.pointerId === drag.id) { move(e); finish(true); } };
    const cancel = e => { if (drag && e.pointerId === drag.id) finish(false); };
    const key = e => { if (drag && e.key === 'Escape') finish(false); };

    const events = {
      pointerdown: down, pointermove: move, pointerup: up,
      pointercancel: cancel, lostpointercapture: cancel
    };
    const previousTouchAction = canvas.style.touchAction;
    canvas.style.touchAction = 'none';
    for (const [n, f] of Object.entries(events)) canvas.addEventListener(n, f);
    root.addEventListener('keydown', key);

    function detach() {
      finish(false);
      for (const [n, f] of Object.entries(events)) canvas.removeEventListener(n, f);
      root.removeEventListener('keydown', key);
      canvas.style.touchAction = previousTouchAction;
      attached.delete(canvas);
    }
    attached.set(canvas, detach);
    return detach;
  }

  SEIF.Transform = {
    read, write, screenToCanvas, canvasToWorld, worldToCanvas, screenToWorld,
    zoomAt, cssPixel, toLocal, toWorld, handlePoints, hitHandle, contains,
    resize, drawSelection, attach
  };
})(typeof window !== 'undefined' ? window : globalThis);
