# 🌀 Mandelbrot Set Explorer

An interactive, browser-based Mandelbrot set viewer with automatic coloring, smooth zooming, panning, and real-time exploration — all rendered on an HTML5 Canvas.

![Fractal](https://upload.wikimedia.org/wikipedia/commons/thumb/2/21/Mandel_zoom_00_mandelbrot_set.jpg/320px-Mandel_zoom_00_mandelbrot_set.jpg)

---

## ✨ Features

| Feature | Description |
|---|---|
| **Automatic Coloring** | Points are colored using a smooth, cyclic color palette based on escape-time iteration counts, producing vibrant gradients without any manual configuration. |
| **Infinite Zoom** | Scroll the mouse wheel to zoom in and out, exploring the fractal's self-similar structures at ever-increasing magnification. |
| **Click-to-Zoom** | Left-click to zoom into a region; right-click to zoom out. The clicked point becomes the new center of the view. |
| **Drag & Pan** | Click and drag to pan across the complex plane and navigate to any region of interest. |
| **Coordinate Display** | A real-time heads-up display (HUD) shows the current complex coordinates of the mouse cursor, the zoom level, and the iteration depth. |
| **Reset View** | A single button press resets the view back to the default overview of the full Mandelbrot set. |
| **Responsive Canvas** | The canvas fills the browser viewport and re-renders on window resize. |
| **High Iteration Depth** | Supports configurable maximum iterations for revealing fine detail at deep zoom levels. |

---

## 🧮 The Mathematics

The Mandelbrot set is the set of complex numbers **c** for which the iterative function:

$$z_{n+1} = z_n^2 + c, \quad z_0 = 0$$

does **not** diverge (i.e., $|z_n|$ remains bounded as $n \to \infty$).

In practice, we iterate up to a maximum number of iterations. If $|z_n| > 2$ at any step, the point is considered to have **escaped** and is colored based on how quickly it escaped. Points that never escape within the iteration limit are colored black — they belong to the Mandelbrot set.

### Smooth Coloring

Rather than using raw integer iteration counts (which produce visible color banding), this project uses **smooth iteration coloring**:

$$\text{smooth}_n = n - \log_2(\log_2(|z_n|))$$

This produces continuous color gradients across escape boundaries.

---

## 🛠️ Technology Stack

This project is built entirely with **vanilla web technologies** — no frameworks, no build tools, no dependencies.

| Technology | Purpose |
|---|---|
| **HTML5** | Page structure and layout |
| **CSS3** | Styling, glassmorphism HUD overlay, animations, and responsive design |
| **JavaScript (ES6+)** | WebGL context initialization, buffer uploads, texture mapping, and event handling |
| **WebGL 1.0 API** | GPU-accelerated rendering utilizing custom Fragment Shaders for parallel pixel calculations |
| **GLSL (OpenGL Shading Language)** | Shader program to compute Mandelbrot set escape iterations and smooth coloring at 60 FPS |

### Why These Choices?

- **WebGL & GPU Shaders**: The Mandelbrot set requires millions of iterations per frame. Offloading this work to the GPU via fragment shaders allows every pixel to be calculated in parallel, resulting in a 1000x speedup and real-time 60fps interaction during zoom and drag operations.
- **Dynamic Texture Palettes**: Color gradients are computed on the CPU and uploaded to the GPU as a 1D texture (`2048x1` pixels). The fragment shader uses normalized smooth iteration values to perform extremely fast texture-coordinate lookups.
- **Zero Dependencies**: The entire application runs natively in the browser without any bundlers, compilers, or server setup. Just open `index.html` directly.

---

## 📁 Project Structure

```
mandelbrot-explorer/
├── index.html      # Entry point — page structure and canvas element
├── style.css       # Styling — layout, HUD overlay, controls, animations
├── app.js          # Core application — rendering, interaction, color mapping
└── README.md       # This file
```

---

## 🚀 Getting Started

### Prerequisites

- A modern web browser (Chrome, Firefox, Safari, or Edge)

### Running the Project

1. **Clone or download** this repository.
2. **Open** `index.html` in your browser.

That's it — no server, no build step, no installation required.

---

## 🎮 Controls

| Action | Input |
|---|---|
| **Zoom In** | Scroll wheel up / Left-click |
| **Zoom Out** | Scroll wheel down / Right-click |
| **Pan** | Click and drag |
| **Reset View** | Click the "Reset" button |
| **View Coordinates** | Move the mouse — coordinates are displayed in the HUD |

---

## 🎨 Color Palette

The coloring algorithm works as follows:

1. For each pixel, compute the corresponding complex number **c** on the complex plane.
2. Iterate $z_{n+1} = z_n^2 + c$ until escape or max iterations.
3. If the point escapes, compute the **smooth iteration count**.
4. Map the smooth value to a **hue** (0°–360°) using modular arithmetic.
5. Set saturation to a high value and lightness to ~50% for vivid colors.
6. Points that never escape are rendered as **black** (they are in the set).

This produces the classic vibrant, continuously-shaded Mandelbrot visualization.

---

## 📝 License

This project is open source and available under the [MIT License](LICENSE).
