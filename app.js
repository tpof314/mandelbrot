/* ============================================================
 * Mandelbrot Set Explorer
 * Interactive fractal viewer with smooth coloring, zoom & pan
 * ============================================================ */

(() => {
    'use strict';

    // ── Configuration ───────────────────────────────────────────
    const CONFIG = {
        BAILOUT:          4,       // |z|² escape threshold (|z| > 2)
        BASE_ITERATIONS:  300,     // Starting iteration depth
        MAX_ITERATIONS:   8000,    // Upper bound on iterations
        ZOOM_SPEED:       1.5,     // Scroll-wheel zoom factor
        CLICK_ZOOM:       3.0,     // Click zoom factor
        PAN_FRACTION:     0.2,     // Arrow-key pan as fraction of view
        BASE_RANGE:       3.5,     // Visible width on real axis at zoom 1
        PALETTE_SIZE:     2048,    // Number of colours in each palette
        COLOR_SCALE:      12,      // Palette index multiplier
        DEFAULT_X:       -0.5,     // Default centre (real)
        DEFAULT_Y:        0.0,     // Default centre (imaginary)
        CLICK_THRESHOLD:  5,       // px – distinguish click from drag
    };

    // ── Palette Definitions (key-colour stops) ──────────────────
    const PALETTE_DEFS = {
        cosmic: {
            name: 'Cosmic',
            colors: [
                [0, 7, 100],  [32, 107, 203], [237, 255, 255],
                [255, 170, 0],[0, 2, 0],
            ],
        },
        inferno: {
            name: 'Inferno',
            colors: [
                [0, 0, 4],    [40, 11, 84],   [101, 21, 110],
                [159, 42, 99],[212, 72, 66],  [245, 125, 21],
                [250, 193, 39],[252, 255, 164],
            ],
        },
        ocean: {
            name: 'Ocean',
            colors: [
                [0, 5, 20],   [0, 24, 72],    [0, 60, 130],
                [0, 110, 180],[30, 170, 220], [100, 210, 240],
                [180, 240, 255],[255, 255, 255],
                [180, 240, 255],[30, 170, 220],
                [0, 60, 130], [0, 5, 20],
            ],
        },
        emerald: {
            name: 'Emerald',
            colors: [
                [0, 0, 0],    [0, 30, 15],    [0, 80, 40],
                [20, 150, 60],[80, 210, 100], [170, 255, 170],
                [255, 255, 200],[255, 200, 80],
                [200, 100, 40],[80, 30, 10],  [0, 0, 0],
            ],
        },
        sunset: {
            name: 'Sunset',
            colors: [
                [0, 0, 30],   [30, 0, 70],    [80, 0, 120],
                [150, 20, 100],[210, 60, 60], [245, 130, 30],
                [255, 200, 40],[255, 240, 130],
                [255, 200, 40],[210, 60, 60],
                [80, 0, 120], [0, 0, 30],
            ],
        },
        arctic: {
            name: 'Arctic',
            colors: [
                [10, 10, 40], [20, 30, 80],   [40, 70, 140],
                [80, 130, 200],[140, 190, 230],[200, 225, 245],
                [240, 248, 255],[255, 255, 255],
                [240, 248, 255],[140, 190, 230],
                [40, 70, 140],[10, 10, 40],
            ],
        },
    };

    // ── Points of Interest ──────────────────────────────────────
    const POINTS_OF_INTEREST = {
        seahorse: { x: -0.747,    y:  0.102,   zoom: 80   },
        elephant: { x:  0.282,    y:  0.0073,  zoom: 50   },
        spiral:   { x: -0.0452,   y: -0.9868,  zoom: 120  },
        antenna:  { x: -1.768,    y:  0.0005,  zoom: 250  },
        mini:     { x: -1.749,    y:  0.0,     zoom: 500  },
        starfish: { x: -0.3743,   y:  0.6598,  zoom: 600  },
        scepter:  { x: -1.256,    y:  0.02,    zoom: 100  },
    };

    // ── Palette Generator ───────────────────────────────────────
    /** Build a Uint8Array palette of `size` RGB triplets by interpolating
     *  between the given key-colour stops with Hermite smoothstep. */
    function generatePalette(keyColors, size) {
        const pal = new Uint8Array(size * 3);
        const n   = keyColors.length - 1;
        for (let i = 0; i < size; i++) {
            const t       = i / size;
            const segment = t * n;
            const idx     = Math.min(Math.floor(segment), n - 1);
            const f       = segment - idx;
            const sf      = f * f * (3 - 2 * f); // smoothstep
            const c1      = keyColors[idx];
            const c2      = keyColors[idx + 1];
            const off     = i * 3;
            pal[off]     = Math.round(c1[0] + (c2[0] - c1[0]) * sf);
            pal[off + 1] = Math.round(c1[1] + (c2[1] - c1[1]) * sf);
            pal[off + 2] = Math.round(c1[2] + (c2[2] - c1[2]) * sf);
        }
        return pal;
    }

    // ── Main Explorer Class ─────────────────────────────────────
    class MandelbrotExplorer {
        constructor() {
            // DOM
            this.canvas = document.getElementById('fractal-canvas');
            this.ctx    = this.canvas.getContext('2d');

            // View state
            this.centerX       = CONFIG.DEFAULT_X;
            this.centerY       = CONFIG.DEFAULT_Y;
            this.zoom          = 1;
            this.maxIterations = CONFIG.BASE_ITERATIONS;

            // Drag state
            this.isDragging  = false;
            this.dragStartPx = 0;
            this.dragStartPy = 0;
            this.dragCenterX = 0;
            this.dragCenterY = 0;

            // Mouse position (for HUD)
            this.mouseX = 0;
            this.mouseY = 0;

            // Render stats
            this.renderTime  = 0;
            this.isRendering = false;
            this.needsRender = false;
            this.renderRAF   = null;

            // Build palettes
            this.paletteKeys = Object.keys(PALETTE_DEFS);
            this.palettes    = {};
            for (const key of this.paletteKeys) {
                this.palettes[key] = generatePalette(
                    PALETTE_DEFS[key].colors,
                    CONFIG.PALETTE_SIZE,
                );
            }
            this.activePaletteIdx = 0;
            this.palette = this.palettes[this.paletteKeys[0]];

            // Kick off
            this.init();
        }

        // ─────────────────────── Init ───────────────────────────
        init() {
            this.resizeCanvas();
            this.buildPaletteUI();
            this.setupEvents();
            this.scheduleRender();
        }

        // ─────────────────── Canvas sizing ──────────────────────
        resizeCanvas() {
            this.canvas.width  = window.innerWidth;
            this.canvas.height = window.innerHeight;
        }

        // ─────────── Coordinate helpers ─────────────────────────
        visibleWidth()  { return CONFIG.BASE_RANGE / this.zoom; }
        visibleHeight() { return this.visibleWidth() * (this.canvas.height / this.canvas.width); }

        pxToRe(px) { return this.centerX + (px / this.canvas.width  - 0.5) * this.visibleWidth(); }
        pxToIm(py) { return this.centerY + (py / this.canvas.height - 0.5) * this.visibleHeight(); }

        /** Adapt iteration depth to zoom level for adequate detail. */
        updateIterations() {
            this.maxIterations = Math.min(
                CONFIG.MAX_ITERATIONS,
                Math.floor(CONFIG.BASE_ITERATIONS + 80 * Math.log2(Math.max(1, this.zoom))),
            );
        }

        // ──────────────── Render scheduling ─────────────────────
        scheduleRender() {
            if (this.renderRAF) cancelAnimationFrame(this.renderRAF);
            this.renderRAF = requestAnimationFrame(() => this.render());
        }

        async render() {
            if (this.isRendering) { this.needsRender = true; return; }
            this.isRendering = true;
            this.setLoading(true);

            // Yield one frame so the browser can paint the loading pill
            await new Promise(r => setTimeout(r, 4));

            const t0 = performance.now();
            this.computeAndDraw();
            this.renderTime = (performance.now() - t0).toFixed(0);

            this.setLoading(false);
            this.updateHUD();
            this.isRendering = false;

            if (this.needsRender) {
                this.needsRender = false;
                this.scheduleRender();
            }
        }

        // ──────────────── Mandelbrot kernel ─────────────────────
        computeAndDraw() {
            const w = this.canvas.width;
            const h = this.canvas.height;
            const img = this.ctx.createImageData(w, h);
            const buf = img.data;

            const vw     = this.visibleWidth();
            const vh     = this.visibleHeight();
            const left   = this.centerX - vw / 2;
            const top    = this.centerY - vh / 2;
            const sx     = vw / w;
            const sy     = vh / h;
            const maxI   = this.maxIterations;
            const pal    = this.palette;
            const pSize  = CONFIG.PALETTE_SIZE;
            const cScale = CONFIG.COLOR_SCALE;
            const bail   = CONFIG.BAILOUT;
            const LN2    = Math.LN2;

            for (let py = 0; py < h; py++) {
                const ci = top + py * sy;
                for (let px = 0; px < w; px++) {
                    const cr = left + px * sx;

                    let zr = 0, zi = 0, zr2 = 0, zi2 = 0, i = 0;

                    // ---- Cardioid / period-2 bulb check (skip points known to be in the set)
                    const q = (cr - 0.25) * (cr - 0.25) + ci * ci;
                    const inCardioid = q * (q + (cr - 0.25)) <= 0.25 * ci * ci;
                    const inBulb = (cr + 1) * (cr + 1) + ci * ci <= 0.0625;

                    if (!inCardioid && !inBulb) {
                        while (zr2 + zi2 <= bail && i < maxI) {
                            zi  = 2 * zr * zi + ci;
                            zr  = zr2 - zi2 + cr;
                            zr2 = zr * zr;
                            zi2 = zi * zi;
                            i++;
                        }
                    } else {
                        i = maxI; // guaranteed in set
                    }

                    const off = (py * w + px) << 2;

                    if (i === maxI) {
                        // Inside the set → black
                        buf[off]     = 0;
                        buf[off + 1] = 0;
                        buf[off + 2] = 0;
                        buf[off + 3] = 255;
                    } else {
                        // Smooth iteration count
                        const logZn  = Math.log(zr2 + zi2) * 0.5;       // ln(|z|)
                        const nu     = Math.log(logZn / LN2) / LN2;     // log₂(log₂(|z|))
                        const smooth = i + 1 - nu;

                        let idx = Math.floor(smooth * cScale) % pSize;
                        if (idx < 0) idx += pSize;
                        const p = idx * 3;

                        buf[off]     = pal[p];
                        buf[off + 1] = pal[p + 1];
                        buf[off + 2] = pal[p + 2];
                        buf[off + 3] = 255;
                    }
                }
            }

            this.ctx.putImageData(img, 0, 0);
        }

        // ──────────────────── Zoom ──────────────────────────────
        /** Zoom by `factor` keeping the point at pixel (px, py) fixed. */
        zoomAtPixel(factor, px, py) {
            const re = this.pxToRe(px);
            const im = this.pxToIm(py);

            this.zoom *= factor;

            // Recompute centre so (px, py) stays at the same complex coord
            this.centerX = re - (px / this.canvas.width  - 0.5) * this.visibleWidth();
            this.centerY = im - (py / this.canvas.height - 0.5) * this.visibleHeight();

            this.updateIterations();
            this.scheduleRender();
        }

        /** Zoom centred on the canvas. */
        zoomCentre(factor) {
            this.zoomAtPixel(factor, this.canvas.width / 2, this.canvas.height / 2);
        }

        // ──────────────────── Reset ─────────────────────────────
        reset() {
            this.centerX       = CONFIG.DEFAULT_X;
            this.centerY       = CONFIG.DEFAULT_Y;
            this.zoom          = 1;
            this.maxIterations = CONFIG.BASE_ITERATIONS;
            this.scheduleRender();
        }

        // ──────────── Points of Interest ────────────────────────
        jumpTo(key) {
            const poi = POINTS_OF_INTEREST[key];
            if (!poi) return;
            this.centerX = poi.x;
            this.centerY = poi.y;
            this.zoom    = poi.zoom;
            this.updateIterations();
            this.scheduleRender();
        }

        // ──────────────────── HUD ───────────────────────────────
        updateHUD() {
            const re = this.pxToRe(this.mouseX);
            const im = this.pxToIm(this.mouseY);
            document.getElementById('hud-re').textContent         = this.fmtCoord(re);
            document.getElementById('hud-im').textContent         = this.fmtCoord(im);
            document.getElementById('hud-zoom').textContent       = this.fmtZoom(this.zoom);
            document.getElementById('hud-iterations').textContent = this.maxIterations;
            document.getElementById('hud-render-time').textContent = this.renderTime + ' ms';
        }

        fmtCoord(v) {
            const sign = v < 0 ? '−' : ' ';
            return sign + Math.abs(v).toFixed(12);
        }

        fmtZoom(z) {
            if (z >= 1e12) return (z / 1e12).toFixed(2) + ' T×';
            if (z >= 1e9)  return (z / 1e9).toFixed(2)  + ' G×';
            if (z >= 1e6)  return (z / 1e6).toFixed(2)  + ' M×';
            if (z >= 1e3)  return (z / 1e3).toFixed(2)  + ' K×';
            return z.toFixed(1) + '×';
        }

        setLoading(on) {
            document.getElementById('loading').classList.toggle('hidden', !on);
        }

        // ──────────── Palette Selector UI ───────────────────────
        buildPaletteUI() {
            const container = document.getElementById('palette-selector');
            container.innerHTML = '';

            this.paletteKeys.forEach((key, idx) => {
                const btn = document.createElement('button');
                btn.className = 'palette-swatch' + (idx === this.activePaletteIdx ? ' active' : '');
                btn.title = PALETTE_DEFS[key].name;
                btn.setAttribute('aria-label', PALETTE_DEFS[key].name);

                // Mini gradient preview
                const stops = PALETTE_DEFS[key].colors
                    .map((c, i, a) => `rgb(${c[0]},${c[1]},${c[2]}) ${(i / (a.length - 1) * 100).toFixed(0)}%`)
                    .join(',');
                btn.style.background = `linear-gradient(90deg,${stops})`;

                btn.addEventListener('click', () => this.selectPalette(idx, btn));
                container.appendChild(btn);
            });
        }

        selectPalette(idx, btn) {
            this.activePaletteIdx = idx;
            this.palette = this.palettes[this.paletteKeys[idx]];
            document.querySelectorAll('.palette-swatch').forEach(s => s.classList.remove('active'));
            btn.classList.add('active');
            this.scheduleRender();
        }

        // ──────────── Toggle HUD visibility ─────────────────────
        toggleHUD() {
            document.getElementById('hud').classList.toggle('hidden');
            document.getElementById('controls').classList.toggle('hidden');
        }

        // ──────────────── Event Wiring ──────────────────────────
        setupEvents() {
            const canvas = this.canvas;

            // ---- Scroll-wheel zoom (centred on cursor) ----
            canvas.addEventListener('wheel', (e) => {
                e.preventDefault();
                const factor = e.deltaY < 0 ? CONFIG.ZOOM_SPEED : 1 / CONFIG.ZOOM_SPEED;
                this.zoomAtPixel(factor, e.clientX, e.clientY);
            }, { passive: false });

            // ---- Mouse drag-to-pan ----
            canvas.addEventListener('mousedown', (e) => {
                if (e.button !== 0) return;
                this.isDragging  = true;
                this.dragStartPx = e.clientX;
                this.dragStartPy = e.clientY;
                this.dragCenterX = this.centerX;
                this.dragCenterY = this.centerY;
                canvas.style.cursor = 'grabbing';
            });

            window.addEventListener('mousemove', (e) => {
                this.mouseX = e.clientX;
                this.mouseY = e.clientY;

                if (this.isDragging) {
                    const dx = e.clientX - this.dragStartPx;
                    const dy = e.clientY - this.dragStartPy;
                    canvas.style.transform = `translate(${dx}px, ${dy}px)`;
                } else {
                    this.updateHUD();
                }
            });

            window.addEventListener('mouseup', (e) => {
                if (!this.isDragging) return;
                this.isDragging = false;
                canvas.style.cursor = '';
                canvas.style.transform = '';

                const dx   = e.clientX - this.dragStartPx;
                const dy   = e.clientY - this.dragStartPy;
                const dist = Math.hypot(dx, dy);

                if (dist > CONFIG.CLICK_THRESHOLD) {
                    // Drag → pan
                    const sx = this.visibleWidth()  / this.canvas.width;
                    const sy = this.visibleHeight() / this.canvas.height;
                    this.centerX = this.dragCenterX - dx * sx;
                    this.centerY = this.dragCenterY - dy * sy;
                    this.scheduleRender();
                } else if (e.button === 0) {
                    // Click → zoom in
                    this.zoomAtPixel(CONFIG.CLICK_ZOOM, e.clientX, e.clientY);
                }
            });

            // ---- Right-click → zoom out ----
            canvas.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                this.zoomAtPixel(1 / CONFIG.CLICK_ZOOM, e.clientX, e.clientY);
            });

            // ---- Keyboard shortcuts ----
            window.addEventListener('keydown', (e) => {
                if (['SELECT', 'INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;

                switch (e.key.toLowerCase()) {
                    case 'r':
                        this.reset();
                        break;
                    case '+': case '=':
                        this.zoomCentre(CONFIG.ZOOM_SPEED);
                        break;
                    case '-':
                        this.zoomCentre(1 / CONFIG.ZOOM_SPEED);
                        break;
                    case 'arrowleft':
                        e.preventDefault();
                        this.centerX -= this.visibleWidth() * CONFIG.PAN_FRACTION;
                        this.scheduleRender();
                        break;
                    case 'arrowright':
                        e.preventDefault();
                        this.centerX += this.visibleWidth() * CONFIG.PAN_FRACTION;
                        this.scheduleRender();
                        break;
                    case 'arrowup':
                        e.preventDefault();
                        this.centerY -= this.visibleHeight() * CONFIG.PAN_FRACTION;
                        this.scheduleRender();
                        break;
                    case 'arrowdown':
                        e.preventDefault();
                        this.centerY += this.visibleHeight() * CONFIG.PAN_FRACTION;
                        this.scheduleRender();
                        break;
                    case 'h':
                        this.toggleHUD();
                        break;
                }
            });

            // ---- Window resize (debounced) ----
            let resizeTimer;
            window.addEventListener('resize', () => {
                clearTimeout(resizeTimer);
                resizeTimer = setTimeout(() => {
                    this.resizeCanvas();
                    this.scheduleRender();
                }, 150);
            });

            // ---- Control-panel buttons ----
            document.getElementById('btn-reset').addEventListener('click',    () => this.reset());
            document.getElementById('btn-zoom-in').addEventListener('click',  () => this.zoomCentre(CONFIG.CLICK_ZOOM));
            document.getElementById('btn-zoom-out').addEventListener('click', () => this.zoomCentre(1 / CONFIG.CLICK_ZOOM));

            // ---- Points-of-interest dropdown ----
            document.getElementById('poi-select').addEventListener('change', (e) => {
                if (e.target.value) {
                    this.jumpTo(e.target.value);
                    e.target.value = '';
                }
            });

            // ---- Auto-fade the shortcuts hint after 6 s ----
            setTimeout(() => {
                const hint = document.getElementById('shortcuts-hint');
                if (hint) hint.classList.add('fade-out');
            }, 6000);
        }
    }

    // ── Bootstrap ───────────────────────────────────────────────
    window.addEventListener('DOMContentLoaded', () => {
        new MandelbrotExplorer();
    });
})();
