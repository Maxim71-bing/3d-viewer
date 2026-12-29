# OrthoSight 3D & 2D Engineering Drawing Studio

Interactive **First-Angle Engineering Graphics** studio combining a real-time **3D WebGL Solid & Projection Workspace** with a **2D SVG CAD Construction Engine**, driven by a unified collapsible, dockable, and draggable **Steps Guide Drawer** and an optional **AI Textbook Problem Solver**.

## Key Features

### 3D Solids & Orthographic Projection Workspace
- **Parametric 3D Solids**: Cube, Polygonal Prism, Pyramid, Pyramid Frustum, Right Cone, Cone Frustum, Right Cylinder, and Sphere.
- **Exact BVH Hidden-Line Removal (HLR)**: Dual First-Angle Front View (FV) and Top View (TV), Isometric View, True Shape of Section, and Virtual Pseudo-Viewer (Station Point / Cone FOV / Omnidirectional).
- **Multi-Stage Projection Stepper**: Animated 3-stage inclination problems (Simple Position → Inclination to HP → Inclination to VP → Section Cut & True Shape).
- **Cutting Planes & Surface Development**: Horizontal (`∥ HP`), Vertical (`∥ VP`), Inclined to HP (`∠ HP`), and Inclined to VP (`∠ VP`) section planes, plus Parallel-Line and Radial-Line unfolding modals with SVG/PDF export.

### 2D Constructions Workspace (SVG CAD)
- **Conic Sections** (`conicsSolver.ts`): Focus–Directrix construction for Parabola ($e = 1$), Ellipse ($e < 1$), and Hyperbola ($e > 1$) with Tangent & Normal.
- **Rolling Curves** (`rollingCurvesSolver.ts`): Cycloid, Epicycloid, and Hypocycloid (including the $r = R/2$ diameter case) with Instantaneous Contact Normal & Tangent.
- **Involutes** (`involutesSolver.ts`): Circle involute and regular $N$-gon (Triangle, Square, Pentagon, Hexagon) involutes with Tangent & Normal.
- **Projections of Straight Lines** (`straightLineSolver.ts`): Constraint-propagation solver for forward rotating-line, reverse arc-intersection, midpoint symmetry, $\theta + \phi = 90^\circ$ profile plane, and HT/VT traces.
- **ISO 128 Line Hierarchy & Export**: Vector `.svg` and A4 `.pdf` export via `jsPDF`.

### AI Textbook Problem Solver (`/api/solve-question`)
- Accepts textbook problem text (no image required) and/or optional compressed PNG/JPEG/WebP photos (including `Ctrl+V` paste).
- Routes automatically between Gemini (`gemini-3.8-flash`, `gemini-3.5-flash-lite`) and OpenRouter free vision/JSON models with strict Zod validation and deterministic geometry hydration.

## Development

```bash
npm install
npm run dev
```

### Build & Lint

```bash
npm run build   # tsc -b && vite build
npm run lint    # oxlint
```
