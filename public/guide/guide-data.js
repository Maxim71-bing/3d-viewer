window.ORTHOSIGHT_GUIDE = {
  cheatSheet: [
    {
      symbol: "a' vs a",
      title: 'Front View vs. Top View',
      desc: "In First-Angle Projection, Front View labels carry a dash (a', b') above X–Y (VP); Top View labels have no dash (a, b) below X–Y (HP).",
    },
    {
      symbol: "h' / HT",
      title: 'Horizontal Trace',
      desc: "Extend the Front View to cross X–Y at h', then project vertically to the extended Top View to mark where the line pierces HP (HT).",
    },
    {
      symbol: 'v / VT',
      title: 'Vertical Trace',
      desc: "Extend the Top View to cross X–Y at v, then project vertically to the extended Front View to mark where the line pierces VP (VT).",
    },
    {
      symbol: '×0.816',
      title: 'Isometric Scale Factor',
      desc: 'True Lengths (45° line) foreshorten by √(2/3) ≈ 0.8165 along the 30° isometric axes in a true Isometric Projection.',
    },
  ],

  chapters: [
    {
      id: 'ch-1',
      num: 1,
      shortTitle: '1. Workspace',
      title: 'Meet the Workspace & Presets',
      subtitle:
        'Understand the three synchronized panes and load ready-made textbook problems in seconds.',
      tryIt:
        'Open the Presets dropdown in the top bar, load "Hexagonal Prism (45° to HP)", then click Labels and Projectors on/off to see how cleanly the Front and Top Views update.',
      figures: [
        {
          title: 'Three-Pane First-Angle Drafting Studio',
          src: './images/01-workspace-overview.png',
          alt: 'OrthoSight 3D desktop workspace showing solids inspector, 3D canvas, live Front/Top views, and step guide',
          hotspots: [
            {
              x: 30, y: 5.5,
              title: '3D Solids vs. 2D Constructions Switch',
              desc: 'Flip between the 3D solids workspace (prisms, pyramids, sections, isometric) and the 2D constructions workspace (conics, involutes, projection of lines).',
            },
            {
              x: 10, y: 34,
              title: 'Left Inspector (Solids, Viewer, Section, Stages)',
              desc: 'Adjust exact dimensions in millimeters, pick how the solid rests on HP, and tilt it to any exam angle.',
            },
            {
              x: 36, y: 40,
              title: 'Live 3D Canvas, Pseudo-Viewer & Isometric Dock',
              desc: 'Drag to orbit the solid in 3D while watching the mini observer POV and Isometric view update simultaneously.',
            },
            {
              x: 64, y: 48,
              title: 'Live First-Angle Front View (VP) & Top View (HP)',
              desc: 'Front View always sits above X–Y with dashed labels; Top View sits directly below X–Y aligned by vertical projectors.',
            },
            {
              x: 79, y: 24,
              title: 'Step-by-Step Guide & Play Bar',
              desc: 'Read textbook instructions in order, press Play to animate stages, and verify computed results at the bottom.',
            },
          ],
        },
        {
          title: 'Presets Menu, JSON Save/Load & Drafting Toggles',
          src: './images/08-presets-json-toggles.png',
          alt: 'Presets dropdown with Save/Load JSON buttons and top bar drafting toggles',
          hotspots: [
            {
              x: 24, y: 24,
              title: 'Engineering Drawing Presets',
              desc: 'Pick a pre-configured syllabus problem (tilted prism, sectioned pyramid, cone occlusion) instead of starting from scratch.',
            },
            {
              x: 26, y: 46,
              title: 'Save JSON & Load JSON',
              desc: 'Export your current problem as a tiny .json file to share with classmates or reopen later on your phone.',
            },
            {
              x: 64, y: 5.5,
              title: 'Drafting Display Toggles',
              desc: 'Toggle vertex Labels, vertical Projectors, dashed Hidden edges, 2D Shade, exact hidden-line removal (BVH HLR), Viewer PiP, and Iso View.',
            },
            {
              x: 91, y: 5.5,
              title: 'Solve AI, Develop & SVG Export',
              desc: 'Launch the AI problem solver, unfold the solid into a 2D surface pattern, or download crisp SVG/PDF sheets.',
            },
          ],
        },
      ],
    },

    {
      id: 'ch-2',
      num: 2,
      shortTitle: '2. 3D Solids',
      title: 'Building & Combining 3D Solids',
      subtitle:
        'Add multiple parametric solids, anchor them by base edge or corner, and read color-coded visibility.',
      tryIt:
        'Click "+ Cone Frust." to place a second solid in the scene, then switch Pivot Mode from Base Ctr to Base Edge and drag Tilt Z° to see how the rotation anchor shifts.',
      figures: [
        {
          title: 'Parametric Solid Controls & Multi-Solid Occlusion',
          src: './images/02-parametric-solids.png',
          alt: 'Multi-solid scene with Hexagonal Prism and Cone Frustum showing dimension sliders and line-of-sight color key',
          hotspots: [
            {
              x: 10, y: 20,
              title: 'Add Parametric Solid Library',
              desc: 'Insert cubes, prisms, pyramids, cones, frustums, cylinders, spheres, or hemispheres with one click.',
            },
            {
              x: 10, y: 55,
              title: 'Exact Millimeter Dimensions',
              desc: 'Dial in Base Radius (R₁), Top Radius (R₂), Base Edge (a), and Axis Height (h) to match any question paper.',
            },
            {
              x: 10, y: 78,
              title: 'Pivot Mode, HP/VP Coordinates & Tilt',
              desc: 'Choose whether the solid tilts around its Base Center, Base Edge, or Centroid, and position it above HP (Y) and in front of VP (Z).',
            },
            {
              x: 46, y: 56,
              title: 'Viewer Line-of-Sight Color Key',
              desc: 'Blue faces are directly visible to the observer, amber faces turn away (self-shadowed), and red stripes show areas blocked by another solid.',
            },
          ],
        },
      ],
    },

    {
      id: 'ch-3',
      num: 3,
      shortTitle: '3. Sections & Iso',
      title: 'Section Planes, Isometric Sheets & Surface Unfolding',
      subtitle:
        'Slice solids with an Auxiliary Inclined Plane (AIP), project the True Shape, generate Isometric Sheets, and unfold lateral surfaces.',
      tryIt:
        'Open the Section tab, toggle "Cutting / Section Plane", set Tilt Angle to -28°, and switch the right viewport from Live HLR to "Ortho + Section" to inspect the 45° hatched cut and True Shape.',
      figures: [
        {
          title: 'Auxiliary Inclined Section Plane & True Shape Sheet',
          src: './images/03-section-plane-ortho.png',
          alt: 'Section plane controls and multi-stage Orthographic and Section True Shape sheet',
          hotspots: [
            {
              x: 10, y: 28,
              title: 'Cutting / Section Plane Controls',
              desc: 'Pick plane orientation (HP, VP, ∠ HP, ∠ VP), set Cut Height (Y), adjust Tilt Angle, or flip which half of the solid is kept.',
            },
            {
              x: 62, y: 9,
              title: 'Ortho + Section Sheet Mode',
              desc: 'Switches the 2D pane into a textbook exam sheet showing every projection stage, cutting trace, and auxiliary reference line.',
            },
            {
              x: 64, y: 52,
              title: 'Multi-Stage Views & True Shape of Section',
              desc: 'Displays Stage 1 (simple position), Stage 2 (tilted), Stage 3 (sectioned with 45° hatching), and the projected True Shape.',
            },
            {
              x: 88, y: 91,
              title: 'Verified Area & Stage Summary',
              desc: 'Confirms exact numerical answers such as Section Plane Angle (28.0°) and True Section Area (1274.5 mm²).',
            },
          ],
        },
        {
          title: 'Isometric Projection Sheet (×0.8165 Scale)',
          src: './images/04-isometric-sheet.png',
          alt: 'Isometric Projection Sheet showing isometric scale, orthographic enclosing boxes, and 30-degree isometric box',
          hotspots: [
            {
              x: 34, y: 9,
              title: 'Isometric Sheet & Scale Toggle',
              desc: 'Toggle between true Isometric Projection (×0.8165 foreshortened) and Isometric View (1:1 full scale).',
            },
            {
              x: 35, y: 22,
              title: 'Graphical Isometric Scale (45° vs. 30°)',
              desc: 'Automatically draws the classic textbook scale projecting True Lengths from the 45° line down to the 30° isometric line.',
            },
            {
              x: 33, y: 65,
              title: '(i) Orthographic Enclosing Boxes',
              desc: 'Wraps the Front and Top Views in rectangular boxes (L × W × H) so non-isometric edges can be transferred by offsets.',
            },
            {
              x: 64, y: 72,
              title: '(ii) Final 3D Isometric Projection',
              desc: 'Plots the 30° receding axes, enclosing box, bold visible outlines, and dashed hidden edges.',
            },
          ],
        },
        {
          title: 'Development of Surfaces (2D Unfolding Modal)',
          src: './images/09-surface-development-modal.png',
          alt: 'Development of Surfaces 2D unfolding modal showing 180 mm parallel-line stretch-out',
          hotspots: [
            {
              x: 61, y: 12,
              title: 'Include Caps & Fold Lines',
              desc: 'Add top/bottom base caps for physical paper cut-outs and toggle dashed internal fold creases.',
            },
            {
              x: 76, y: 12,
              title: 'Fit, SVG & PDF Export',
              desc: 'Re-center the pattern or export a clean 1:1 vector SVG or printable PDF sheet.',
            },
            {
              x: 50, y: 52,
              title: 'Unfolded Stretch-Out Pattern',
              desc: 'Displays the exact parallel-line or radial-line stretch-out (e.g., 180.0 mm = 6 × 30.0 mm) with solid outer cut lines and dashed fold edges.',
            },
          ],
        },
      ],
    },

    {
      id: 'ch-4',
      num: 4,
      shortTitle: '4. Viewer & Rays',
      title: 'Virtual Pseudo-Viewer & Visibility',
      subtitle:
        'Place a virtual observer anywhere in 3D space to see how sight rays determine visible vs. hidden edges.',
      tryIt:
        'Switch to the Viewer tab, enable "Gaze Cone (FOV)" and "Show Sight Rays to Solid", then slowly drag SP X left and right while watching the Pseudo-Viewer POV window update.',
      figures: [
        {
          title: 'Station Point, Gaze Cone & Picture-in-Picture POV',
          src: './images/05-pseudo-viewer-rays.png',
          alt: 'Viewer tab active showing Station Point sliders, Gaze Cone FOV, sight rays, and Pseudo-Viewer POV inset',
          hotspots: [
            {
              x: 10, y: 31,
              title: '3D Gizmo & Sight Mode (360° vs. Gaze Cone)',
              desc: 'Attach the 3D move/rotate gizmo directly to the observer, or limit sight to a realistic camera cone (FOV).',
            },
            {
              x: 10, y: 62,
              title: 'Station Point (SP) & Aim Coordinates',
              desc: 'Set exact observer distance left/right (X), height above ground (Y), distance in front of VP (Z), and aim target.',
            },
            {
              x: 10, y: 94,
              title: 'Sight Rays & True Viewer PiP Toggles',
              desc: 'Draw live visual rays from the observer to every vertex and pin the observer eye-view inset on screen.',
            },
            {
              x: 30, y: 51,
              title: 'Live Pseudo-Viewer POV Window',
              desc: 'Shows exactly what the solid looks like from the Station Point—drag directly inside this inset to look around.',
            },
          ],
        },
      ],
    },

    {
      id: 'ch-5',
      num: 5,
      shortTitle: '5. 2D & AI Solver',
      title: '2D Constructions & AI Textbook Solver',
      subtitle:
        'Master Conics, Involutes, and Projection of Lines with traces—or paste any textbook question into Solve AI.',
      tryIt:
        'Switch to "2D Constructions" → "Lines", leave B above HP and B in front of VP set to "auto", enter TL = 75, θ = 30°, φ = 45°, and press Play to watch every compass swing.',
      figures: [
        {
          title: '2D Conics — Focus–Directrix Ellipse Construction',
          src: './images/06-2d-conic-ellipse.png',
          alt: '2D Constructions Conics workspace showing Focus-Directrix ellipse at step 5 of 7',
          hotspots: [
            {
              x: 10, y: 13,
              title: '2D Topic Tabs & Syllabus Presets',
              desc: 'Switch between Conics (Ellipse, Parabola, Hyperbola), Curves (Cycloids), Involutes, and Straight Lines.',
            },
            {
              x: 10, y: 42,
              title: 'Focus–Directrix Inputs & Live Math',
              desc: 'Enter Focus-to-Directrix distance (D) and eccentricity ratio (p/q); vertex distance and major axis calculate automatically.',
            },
            {
              x: 52, y: 52,
              title: 'Drafting Sheet with Compass Arcs',
              desc: 'Displays directrix D–D′, eccentricity line C–E, vertical ordinates, and purple compass arcs swung from focus F.',
            },
            {
              x: 88, y: 68,
              title: 'Compass Radius Hints & Step Animator',
              desc: 'Each step shows the exact compass center and radius (e.g., Center: F | R = 60.0 mm) so you can replicate it on paper.',
            },
          ],
        },
        {
          title: '2D Projection of Straight Lines & Traces (HT / VT)',
          src: './images/07-2d-straight-line-traces.png',
          alt: '2D Constructions Lines workspace showing rotating-line method with HT and VT traces',
          hotspots: [
            {
              x: 10, y: 48,
              title: 'Partial-Input Auto-Solver & Trace Toggle',
              desc: 'Enter any valid subset of parameters—leave unknowns blank ("auto") and tick "Show Traces (HT & VT)" to auto-solve the rest.',
            },
            {
              x: 47, y: 40,
              title: 'Rotating-Line Method Arcs & Loci',
              desc: 'Shows true-length lines (a′b₁′, ab₂), horizontal loci, and dashed compass arcs locating final views a′b′ and ab.',
            },
            {
              x: 33, y: 47,
              title: 'Horizontal & Vertical Traces (HT / VT)',
              desc: 'Marks exact piercing points where the extended line crosses HP and VP relative to the X–Y reference line.',
            },
            {
              x: 88, y: 88,
              title: 'Final Results & Verification Checks',
              desc: 'Lists True Length, FV/TV lengths, apparent angles (α, β), projector distance Δx, and alignment verification.',
            },
          ],
        },
        {
          title: 'AI Textbook Problem Solver (2D & 3D)',
          src: './images/10-ai-solver-modal.png',
          alt: 'AI Textbook Problem Solver modal with problem text box, image upload, and Solve & Draw button',
          hotspots: [
            {
              x: 50, y: 42,
              title: 'Paste or Type Any Question',
              desc: 'Type a textbook or exam question directly—text-only input works out of the box for both 2D and 3D problems.',
            },
            {
              x: 50, y: 53,
              title: 'Optional Question Photo Upload',
              desc: 'Attach a clear photo or screenshot (PNG, JPEG, WebP up to 4 MB) of a printed question sheet.',
            },
            {
              x: 58, y: 65,
              title: 'Model Selector & Solve & Draw',
              desc: 'Keep Auto (Recommended) selected and click Solve & Draw to generate the full interactive scene and steps.',
            },
          ],
        },
      ],
    },
  ],

  mobileChapter: {
    id: 'ch-6',
    num: 6,
    shortTitle: '6. Mobile',
    title: 'Studying on Mobile (Reader Shell)',
    subtitle:
      'Review 3D solids, pinch-to-zoom drafting sheets, and load custom JSON assignments comfortably on any phone.',
    tryIt:
      'Open OrthoSight on your phone, tap "Load JSON" → "Examples", then step through the Ortho, Iso, and Persp tabs using the bottom Prev / Play / Next bar.',
    screens: [
      {
        id: '3d',
        tabLabel: '3D',
        src: './images/11-mobile-3d.png',
        title: 'Live 3D Touch Canvas & Step Dock',
        desc: 'Drag with one finger to orbit the solid and pinch to zoom. Tap "Fit 3D" anytime to re-center the model.',
        bullets: [
          'Top segmented bar switches instantly between 3D, Ortho, Iso, and Persp.',
          'Bottom step card displays the current step title, instruction, and First-Angle formula box.',
          'Use Prev, Play, and Next at the bottom to step through the solution one stage at a time.',
        ],
      },
      {
        id: 'ortho',
        tabLabel: 'Ortho',
        src: './images/12-mobile-ortho-stepper.png',
        title: 'Multi-Stage Orthographic Sheet & Results Drawer',
        desc: 'Pinch-to-zoom vector SVG sheets keep labels and projectors razor-sharp on small screens.',
        bullets: [
          'Tap the green "Results ▾" chip to open the bottom sheet listing All Steps and verified Results.',
          'Tap "Step" to highlight only the active construction stage or "Fit" to frame the full drawing.',
          'Stage 1 (simple position) builds progressively into Stage 2 (tilted) without skipping steps.',
        ],
      },
      {
        id: 'iso',
        tabLabel: 'Iso',
        src: './images/13-mobile-iso.png',
        title: 'Mobile Isometric Projection Sheet',
        desc: 'Follow all 6 textbook isometric steps—from the 45°/30° Isometric Scale to the final 3D box.',
        bullets: [
          'Shows (i) Orthographic Projections on the left and (ii) Isometric Projection on the right.',
          'Formula pill confirms True Isometric Projection scaling (×0.8165; Spheres use True R).',
          'Full-screen expand button (top-right) hides extra chrome for landscape study.',
        ],
      },
      {
        id: 'persp',
        tabLabel: 'Persp',
        src: './images/14-mobile-persp.png',
        title: 'Visual-Ray Perspective Sheet',
        desc: 'Inspect Picture Plane (PP), Station Point (s / s′), Horizon Line (HL), and Ground Line (GL) in 5 steps.',
        bullets: [
          'Visual rays project cleanly from s through every vertex to pierce PP.',
          'Formula readout displays the exact perspective depth ratio t_k = D_sp / (D_sp + d_k).',
          'Visible edges render in bold solid blue/dark strokes while hidden rear edges render dashed.',
        ],
      },
      {
        id: 'json',
        tabLabel: 'Load JSON',
        src: './images/15-mobile-load-json.png',
        title: 'Load Problem JSON Drawer',
        desc: 'Import any 2D construction or 3D solid assignment saved from desktop or shared by a classmate.',
        bullets: [
          'Open File: pick any .json file directly from your phone Downloads folder.',
          'Paste JSON: paste raw JSON text straight from chat without saving a file.',
          'Examples: launch built-in syllabus problems immediately with one tap.',
        ],
      },
    ],
  },
};
