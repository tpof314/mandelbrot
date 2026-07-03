/* ============================================================
 * Mandelbrot Set Explorer (WebGL Version)
 * Interactive fractal viewer with smooth coloring, zoom & pan
 * GPU-Accelerated via WebGL for 60fps rendering
 * ============================================================ */

(() => {
    'use strict';

    // ── Configuration ───────────────────────────────────────────
    const CONFIG = {
        BAILOUT:          4.0,     // |z|² escape threshold
        BASE_ITERATIONS:  300,     // Starting iteration depth
        MAX_ITERATIONS:   3000,    // Upper bound on WebGL loop iterations
        ZOOM_SPEED:       1.15,    // Scroll-wheel zoom factor
        CLICK_ZOOM:       2.0,     // Click zoom factor
        PAN_FRACTION:     0.15,    // Arrow-key pan as fraction of view
        BASE_RANGE:       3.5,     // Visible width on real axis at zoom 1
        PALETTE_SIZE:     2048,    // Number of colours in each palette
        COLOR_SCALE:      24.0,    // Palette index multiplier for texture lookup
        DEFAULT_X:       -0.5,     // Default centre (real)
        DEFAULT_Y:        0.0,     // Default centre (imaginary)
        MAX_ZOOM:         5e6,     // Capped to prevent float precision pixelation in WebGL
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

    // ── GLSL Shaders ────────────────────────────────────────────
    const VERTEX_SHADER_SOURCE = `
        attribute vec2 a_position;
        void main() {
            gl_Position = vec4(a_position, 0.0, 1.0);
        }
    `;

    const FRAGMENT_SHADER_SOURCE = `
        precision highp float;

        uniform vec2 u_resolution;
        uniform vec2 u_center;
        uniform float u_zoom;
        uniform int u_max_iterations;
        uniform sampler2D u_palette;
        uniform float u_color_scale;

        void main() {
            float aspect = u_resolution.x / u_resolution.y;
            float visibleWidth = ${CONFIG.BASE_RANGE.toFixed(5)} / u_zoom;
            float visibleHeight = visibleWidth / aspect;

            // Map pixel coordinates to the Complex Plane
            vec2 c = u_center + (gl_FragCoord.xy / u_resolution - 0.5) * vec2(visibleWidth, visibleHeight);

            // Cardioid optimization
            float q = (c.x - 0.25) * (c.x - 0.25) + c.y * c.y;
            bool inCardioid = q * (q + (c.x - 0.25)) <= 0.25 * c.y * c.y;
            // Period-2 bulb optimization
            bool inBulb = (c.x + 1.0) * (c.x + 1.0) + c.y * c.y <= 0.0625;

            if (inCardioid || inBulb) {
                gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
                return;
            }

            vec2 z = vec2(0.0);
            float zr2 = 0.0;
            float zi2 = 0.0;
            int iter = 0;
            bool escaped = false;
            float final_i = 0.0;

            // Loop limit must be a constant in WebGL 1.0. We iterate up to a high limit
            // and break early when we exceed the uniform limit or escape.
            for (int i = 0; i < ${CONFIG.MAX_ITERATIONS}; i++) {
                if (i >= u_max_iterations) {
                    break;
                }

                float temp = zr2 - zi2 + c.x;
                z.y = 2.0 * z.x * z.y + c.y;
                z.x = temp;

                zr2 = z.x * z.x;
                zi2 = z.y * z.y;

                if (zr2 + zi2 > ${CONFIG.BAILOUT.toFixed(5)}) {
                    escaped = true;
                    // Smooth color calculation: i + 1 - log2(log2(|z|))
                    float logZn = log(zr2 + zi2) * 0.5;
                    float nu = log(logZn / 0.6931471805599453) / 0.6931471805599453;
                    final_i = float(i) + 1.0 - nu;
                    break;
                }
            }

            if (!escaped) {
                gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
            } else {
                // Determine cyclic color index mapped to [0.0, 1.0] for the texture
                float u = mod(final_i * u_color_scale, ${CONFIG.PALETTE_SIZE.toFixed(1)}) / ${CONFIG.PALETTE_SIZE.toFixed(1)};
                gl_FragColor = texture2D(u_palette, vec2(u, 0.5));
            }
        }
    `;

    // ── Palette Generator ───────────────────────────────────────
    function generatePalette(keyColors, size) {
        const pal = new Uint8Array(size * 3);
        const n   = keyColors.length - 1;
        for (let i = 0; i < size; i++) {
            const t       = i / size;
            const segment = t * n;
            const idx     = Math.min(Math.floor(segment), n - 1);
            const f       = segment - idx;
            const sf      = f * f * (3 - 2 * f); // Hermite smoothstep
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
            // DOM Elements
            this.canvas = document.getElementById('fractal-canvas');
            
            // Try to initialize WebGL
            this.gl = this.canvas.getContext('webgl') || this.canvas.getContext('experimental-webgl');
            if (!this.gl) {
                alert('WebGL is not supported by your browser. Falling back to CPU render is not implemented.');
                throw new Error('WebGL context acquisition failed');
            }

            // View state
            this.centerX       = CONFIG.DEFAULT_X;
            this.centerY       = CONFIG.DEFAULT_Y;
            this.zoom          = 1.0;
            this.maxIterations = CONFIG.BASE_ITERATIONS;

            // Drag state
            this.isDragging  = false;
            this.dragStartPx = 0;
            this.dragStartPy = 0;
            this.dragCenterX = 0;
            this.dragCenterY = 0;

            // Mouse position (for HUD coordinate display)
            this.mouseX = 0;
            this.mouseY = 0;

            // Rendering / Performance stats
            this.renderTime  = 0;
            this.needsRender = false;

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
            this.activePaletteName = this.paletteKeys[0];

            // WebGL specific objects
            this.program = null;
            this.paletteTextures = {};

            // Initial setup
            this.initGL();
            this.resizeCanvas();
            this.buildPaletteUI();
            this.setupEvents();
            this.scheduleRender();
        }

        // ─────────────────── WebGL Setup ────────────────────────
        initGL() {
            const gl = this.gl;

            // Compile shaders
            const vs = this.compileShader(gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
            const fs = this.compileShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SOURCE);

            // Create program
            this.program = gl.createProgram();
            gl.attachShader(this.program, vs);
            gl.attachShader(this.program, fs);
            gl.linkProgram(this.program);

            if (!gl.getProgramParameter(this.program, gl.LINK_STATUS)) {
                console.error('Shader linking failed:', gl.getProgramInfoLog(this.program));
                return;
            }

            gl.useProgram(this.program);

            // Create full-screen quad geometry
            const vertices = new Float32Array([
                -1, -1,
                 1, -1,
                -1,  1,
                -1,  1,
                 1, -1,
                 1,  1
            ]);

            const buffer = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
            gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);

            const positionLocation = gl.getAttribLocation(this.program, 'a_position');
            gl.enableVertexAttribArray(positionLocation);
            gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);

            // Create textures for all palettes
            for (const key of this.paletteKeys) {
                const tex = gl.createTexture();
                gl.bindTexture(gl.TEXTURE_2D, tex);
                gl.texImage2D(
                    gl.TEXTURE_2D, 0, gl.RGB, CONFIG.PALETTE_SIZE, 1, 0,
                    gl.RGB, gl.UNSIGNED_BYTE, this.palettes[key]
                );
                // Clamp to edge and use linear filtering
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                this.paletteTextures[key] = tex;
            }
        }

        compileShader(type, source) {
            const gl = this.gl;
            const shader = gl.createShader(type);
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
                console.error('Shader compilation failed:', gl.getShaderInfoLog(shader));
                gl.deleteShader(shader);
                return null;
            }
            return shader;
        }

        // ─────────────────── Canvas sizing ──────────────────────
        resizeCanvas() {
            this.canvas.width  = window.innerWidth;
            this.canvas.height = window.innerHeight;
            this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
        }

        // ─────────── Coordinate helpers ─────────────────────────
        visibleWidth()  { return CONFIG.BASE_RANGE / this.zoom; }
        visibleHeight() { return this.visibleWidth() * (this.canvas.height / this.canvas.width); }

        pxToRe(px) { return this.centerX + (px / this.canvas.width  - 0.5) * this.visibleWidth(); }
        pxToIm(py) { 
            // In WebGL, gl_FragCoord.y starts at bottom, but screen coordinate py starts at top.
            // So we invert the y-coordinate mapping to match standard cursor/drag space.
            const flippedY = this.canvas.height - py;
            return this.centerY + (flippedY / this.canvas.height - 0.5) * this.visibleHeight(); 
        }

        /** Adapt iteration depth dynamically to zoom level for crisp details. */
        updateIterations() {
            this.maxIterations = Math.min(
                CONFIG.MAX_ITERATIONS,
                Math.floor(CONFIG.BASE_ITERATIONS + 150 * Math.log2(Math.max(1, this.zoom)))
            );
        }

        // ──────────────── Render scheduling ─────────────────────
        scheduleRender() {
            if (!this.needsRender) {
                this.needsRender = true;
                requestAnimationFrame(() => this.render());
            }
        }

        render() {
            this.needsRender = false;
            const t0 = performance.now();

            const gl = this.gl;
            gl.useProgram(this.program);

            // Bind uniforms
            gl.uniform2f(gl.getUniformLocation(this.program, 'u_resolution'), this.canvas.width, this.canvas.height);
            gl.uniform2f(gl.getUniformLocation(this.program, 'u_center'), this.centerX, this.centerY);
            gl.uniformf = gl.uniform1f || gl.uniform1f;
            gl.uniform1f(gl.getUniformLocation(this.program, 'u_zoom'), this.zoom);
            gl.uniform1i(gl.getUniformLocation(this.program, 'u_max_iterations'), this.maxIterations);
            gl.uniform1f(gl.getUniformLocation(this.program, 'u_color_scale'), CONFIG.COLOR_SCALE);

            // Bind palette texture
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, this.paletteTextures[this.activePaletteName]);
            gl.uniform1i(gl.getUniformLocation(this.program, 'u_palette'), 0);

            // Draw full-screen quad
            gl.drawArrays(gl.TRIANGLES, 0, 6);

            this.renderTime = (performance.now() - t0).toFixed(1);
            this.updateHUD();
        }

        // ──────────────────── Zoom ──────────────────────────────
        zoomAtPixel(factor, px, py) {
            // Cap zoom level to prevent single-precision floating point pixelation
            if (factor > 1.0 && this.zoom >= CONFIG.MAX_ZOOM) return;

            const re = this.pxToRe(px);
            const im = this.pxToIm(py);

            this.zoom *= factor;
            if (this.zoom > CONFIG.MAX_ZOOM) this.zoom = CONFIG.MAX_ZOOM;
            if (this.zoom < 0.1) this.zoom = 0.1;

            // Recompute center coordinates so the mouse point stays at the same complex coordinate
            this.centerX = re - (px / this.canvas.width  - 0.5) * this.visibleWidth();
            const flippedY = this.canvas.height - py;
            this.centerY = im - (flippedY / this.canvas.height - 0.5) * this.visibleHeight();

            this.updateIterations();
            this.scheduleRender();
        }

        zoomCentre(factor) {
            this.zoomAtPixel(factor, this.canvas.width / 2, this.canvas.height / 2);
        }

        // ──────────────────── Reset ─────────────────────────────
        reset() {
            this.centerX       = CONFIG.DEFAULT_X;
            this.centerY       = CONFIG.DEFAULT_Y;
            this.zoom          = 1.0;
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
            document.getElementById('hud-re').textContent          = this.fmtCoord(re);
            document.getElementById('hud-im').textContent          = this.fmtCoord(im);
            document.getElementById('hud-zoom').textContent        = this.fmtZoom(this.zoom);
            document.getElementById('hud-iterations').textContent  = this.maxIterations;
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

                btn.addEventListener('click', () => this.selectPalette(idx, key, btn));
                container.appendChild(btn);
            });
        }

        selectPalette(idx, key, btn) {
            this.activePaletteIdx = idx;
            this.activePaletteName = key;
            document.querySelectorAll('.palette-swatch').forEach(s => s.classList.remove('active'));
            btn.classList.add('active');
            this.scheduleRender();
        }

        toggleHUD() {
            document.getElementById('hud').classList.toggle('hidden');
            document.getElementById('controls').classList.toggle('hidden');
        }

        // ──────────────── Event Wiring ──────────────────────────
        setupEvents() {
            const canvas = this.canvas;

            // ---- Scroll-wheel zoom ----
            canvas.addEventListener('wheel', (e) => {
                e.preventDefault();
                const factor = e.deltaY < 0 ? CONFIG.ZOOM_SPEED : 1 / CONFIG.ZOOM_SPEED;
                this.zoomAtPixel(factor, e.clientX, e.clientY);
            }, { passive: false });

            // ---- Mouse drag-to-pan ----
            canvas.addEventListener('mousedown', (e) => {
                if (e.button !== 0) return; // Only left click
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
                    
                    // WebGL lets us render in real-time as we drag! No CSS transform hack needed.
                    const sx = this.visibleWidth()  / this.canvas.width;
                    const sy = this.visibleHeight() / this.canvas.height;
                    
                    this.centerX = this.dragCenterX - dx * sx;
                    // dy points down in screen coords, but up in WebGL viewport coords.
                    this.centerY = this.dragCenterY + dy * sy;
                    
                    this.scheduleRender();
                } else {
                    this.updateHUD();
                }
            });

            window.addEventListener('mouseup', (e) => {
                if (!this.isDragging) return;
                this.isDragging = false;
                canvas.style.cursor = '';

                const dx   = e.clientX - this.dragStartPx;
                const dy   = e.clientY - this.dragStartPy;
                const dist = Math.hypot(dx, dy);

                // If they clicked without moving much, do a zoom-in
                if (dist < 5 && e.button === 0) {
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
                        this.centerY += this.visibleHeight() * CONFIG.PAN_FRACTION; // reversed since y-up
                        this.scheduleRender();
                        break;
                    case 'arrowdown':
                        e.preventDefault();
                        this.centerY -= this.visibleHeight() * CONFIG.PAN_FRACTION; // reversed since y-up
                        this.scheduleRender();
                        break;
                    case 'h':
                        this.toggleHUD();
                        break;
                }
            });

            // ---- Window resize ----
            let resizeTimer;
            window.addEventListener('resize', () => {
                clearTimeout(resizeTimer);
                resizeTimer = setTimeout(() => {
                    this.resizeCanvas();
                    this.scheduleRender();
                }, 100);
            });

            // ---- Control Buttons ----
            document.getElementById('btn-reset').addEventListener('click',    () => this.reset());
            document.getElementById('btn-zoom-in').addEventListener('click',  () => this.zoomCentre(CONFIG.CLICK_ZOOM));
            document.getElementById('btn-zoom-out').addEventListener('click', () => this.zoomCentre(1 / CONFIG.CLICK_ZOOM));

            // ---- Points of Interest Dropdown ----
            document.getElementById('poi-select').addEventListener('change', (e) => {
                if (e.target.value) {
                    this.jumpTo(e.target.value);
                    e.target.value = '';
                }
            });

            // ---- Shortcuts Auto-fade ----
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

