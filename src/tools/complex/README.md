# Complex grapher

The first tool of [Math Workbench](../../../README.md), at `/complex`: a grapher for complex functions w = f(z).
Paths below are relative to this folder, `tools/complex/`.

| Mode | Height | Colour |
| --- | --- | --- |
| Mod · Arg | \|w\| | arg w (colour wheel) |
| Re · Im | Re w | Im w (blue → yellow → red) |
| Im · Re | Im w | Re w (blue → yellow → red) |
| Domain (2D) | — every point z of the plane painted by w = f(z): first visible surface | arg w (colour wheel), brightness \|w\| (0 black, ∞ white) |
| Vector (2D) | — arrows on the plane (direction = arg w), **Flow**: particles carried along the field, or **Streamlines**; optional Pólya field conj f | \|w\| (purple → yellow) |
| Parametric | — curves `z = x(t) + iy(t)` drawn as (t, x, y) or (x, y, t) | one colour per curve |
| Real (2D) | — graphs `y = f(x)` of a real x (and `x = f(y)`), e.g. `y = real(zeta(x))`, and curves given by equations | one colour per graph |
| Plane (2D) | — the complex plane: curves z(t), and every number of the list as a point or a vector from 0 | one colour per curve / number |
| z → w (2D) | — two planes: curves z(t) and numbers on the left, their images f(z(t)) under each function on the right | a curve and its images share a colour |

**Equations** of real numbers are curves, drawn in the 2D modes that show graphs (Real, Plane, Domain and
Vector): `x^2 + y^2 = 1`, `|z − 1| = 2`, `Re(z^2) = 1`, `xy = a`, and a graph that uses its own coordinate,
`y = sin(xy)`. The curve is where the two sides are equal: marching squares on a grid of about 4 px over the
view (`src/shared/plot2d/implicit.ts`, shared with the multivariable calculator), each crossing placed by
interpolation and a step of regula falsi; a sign change across a pole (`1/x = y` at x = 0) is not drawn. Both
sides must be real: `z^2 = 1` holds only at points, and the line says to take Re, Im or |…|.

In the 3D surface modes (Mod · Arg, Re · Im, Im · Re) the wheel zooms towards the point under the pointer: the
point of the surface it is over (or of the complex plane at height 0), which stays put while the box shows a
smaller or larger square around it. The box always shows centre ± range, the same view as the 2D modes, and the
grid, the Re and Im axes and their numbers follow it. A right drag (or shift + left drag) slides the surface
through the box, which stays where it is: the point of the plane you grab stays under the pointer. A plain left
drag rotates. Parametric mode still zooms about its centre, and its right drag moves the camera.
The cube slider in the top-left bar of the 3D modes goes from orthographic (left: parallel edges stay parallel) to
strong perspective (right); the camera moves along its line of sight as the field of view changes, so the box keeps
its size on screen. The cube buttons at its ends jump to either end, and a double click puts back the default.
The graph's settings (view size, height cap or colour scale, density and the switches for how things are drawn) are
under the sliders button in the column of view buttons at the plot's top right, in a panel beside it that stays open
while the plot is used (the button or Esc closes it); the sliders button over the list holds the built-in constants.
**See-through surfaces** (in the graph settings, off by default) draws the 3D surfaces half transparent, so the far side
of a surface, the surfaces behind it and the grid under it show through.

A line `z = …` in terms of `t` (also `z(s) = …`, a bare expression in `t`, or a named function of `t` such as
`b(t) = t + t^2 i`, which other lines can still call) is a parametric curve. Every curve has a name: give it one
with a letter and an optional subscript, `C_1 = e^{it}` (or `C_1(t) = …`), or leave it unnamed and it is called
C, C₁, C₂, … in order (skipping names in use). Drawn curves are written with their name.
Parametric mode draws it in 3D as (t, x(t), y(t)) by default, or as (x(t), y(t), t) with the switch in the
top-left bar, where the default t interval is set too (`0` to `2π`, accepts `pi`). Each curve can have its own
interval, `a ≤ t ≤ b` under it in the list (empty boxes = the default). In Parametric mode the bar's interval is
also the window of the t axis, so a curve's interval is drawn only where it overlaps it. Each curve also casts
faint shadows: its trace on the complex plane at t = t_min, and x(t) = Re z and y(t) = Im z against t on two
walls of the box (each can be turned off in the settings).

Plane mode draws the same curves flat on the complex plane (drag to move, scroll to zoom at the cursor), together
with every complex number in the list (`2+i`, `a = 2i+2`), labelled with its name. Points or vectors from 0 are
picked in the top-left bar; a number's dot in the list opens its colour menu (below). A number written as a constant
(`a = 2+i`, `3i`, `\pi/2`) can be dragged with the mouse, here and in the z plane of z → w: its line is rewritten
with the new value (rounded to suit the zoom) and everything that uses it updates as it moves. A number computed
from others (`b = a^2`) is not draggable.

Undefined names: a line that uses names no line defines (`(z - z_1)(z - z_2)`) lists all of them under the
error, each with a **name = 1** button and an **all** button; they add `z_1 = 1` lines (sliders) right after it.

**Arrows / Flow** (Vector mode, top-left bar): Arrows is the field on a lattice; Flow shows particles drifting
along it (thousands, set by the density slider), each with a fading trail, faster and brighter where |w| is larger.
With the Pólya field on, this is the flow of an ideal fluid with complex potential ∫f: `w = z + 1/z` is the flow
around the unit circle, `w = 1/z` a source at 0, `w = i/z` a vortex. With several functions, Flow follows the first
visible one. Where the browser has no real GPU for its 2D canvas, the particle layer switches to a CPU canvas by itself.
**Streamlines** (the third Vector option) draws evenly spaced field lines, each with an arrowhead and coloured by
|w|, like matplotlib's streamplot: lines are traced (RK2, from the edges of the view inwards) forwards and backwards
from every cell of a grid that no line has crossed yet, and stop at the view's edge, at a zero or pole, or where they
would come too close to another line. The density slider sets their spacing. With the Pólya field, `w = q/(z − p)`
is the field of a point charge q at p, so `w = 1/(z+1) − 2/(z−1)` shows two charges and their field lines. While the
view moves, the last picture is moved along; the lines are traced again once it stops.
The colour scale of |w| for arrows, particles and lines is picked from what is in view (about the 95th percentile of
|w|, rounded to 1, 2 or 5 × 10ⁿ, so a pole does not wash the rest out) while **Zoom scales colour** is on, as in the
vector field tool; a value typed in **Colour scale max |w|** fixes it, and turning the switch off keeps the current one.

**Drop points** (Vector mode, top-left bar; Esc leaves it): a click on the plane drops a point there and a drag a
row of them, and each moves with the field as its velocity, dz/dt = w (or the Pólya field), with a fading trail
(RK4, in steps of about a pixel). The bar under the plot shows the clock t, pauses and runs it, sets its speed
(¼× to 4×), puts every point back where it was dropped (t = 0) and removes them. Up to 400 points
move at once: past that, a new point takes the place of one that has cracked and gone, or else of the oldest. A point that runs into a pole,
where |w| blows up, cracks into shards and shows an ∞ where it hit for a
moment; one that reaches a place where the field is
undefined stops there. Drop mode and Draw mode take turns.

Vector mode also shows the numbers of the list as points (over the arrows or the flow); a number written as a
constant (`a = 1 + i`) can be dragged there, as in Plane mode, and hovering a point probes it.

**∇·F / ∇×F** (Vector mode): divergence and curl probes. Each probe is a line of the list, `(∇·w)(p)` or `(∇×w)(p)`
(type the words div and curl: they turn into ∇· and ∇×; `∇·(w)(p)`, `∇·w(p)` and `div(w)(p)` read the same):
the field first (w, or the name of another surface, `(∇·f)(1+i)` for `f(z) = …`), then the point, a number
(`(∇·w)(1+i)`) or a name (`(∇×w)(a)`). The vector field tool writes its values at a point the same way,
`(∇·F)(1, 2)`. Lines of earlier versions, `div(1+i)` and `div(w)(1+i)`, are rewritten when the page loads.

`∇·w` or `∇×w` alone is the whole field: in Vector mode a heat map under the arrows, blue where
negative, pale near 0, red where positive, on a scale symmetric about 0 taken from the view (the legend shows
it). Over it the arrows, lines or particles are drawn in one plain colour, and hovering adds its value at the
pointer. The first one shown in the list is drawn; its swatch hides it. Drag the ∇·F or ∇×F chip of the
top-left bar onto the plane, or click it, to add such a line at that point; then type the point exactly in the
line, or drag the probe. The line shows the value, and on the plane each probe has a dot at its point and its
marker up and to the right (probes at the same point stack): arrows out (source) or in (sink) for ∇·F, a turning
arrow, anticlockwise when positive, for ∇×F, with the value beside it. Dragging a probe rewrites its line
(`(∇·w)(1+i)` → `(∇·w)(2-0.5i)`), and dragging it off the plane removes the line; for `(∇×w)(a)`, drag the point a
itself. × in the bar removes all the probe lines.

The field is F = (Re w, Im w), or the Pólya field (Re w, −Im w) when that option is on, so for an analytic f the
Pólya field has ∇·F = ∇×F = 0, and otherwise ∇·F = 2 Re f′, ∇×F = 2 Im f′. The values are central differences:
∇·F = ∂Fx/∂x + ∂Fy/∂y, ∇×F = ∂Fy/∂x − ∂Fx/∂y.

**Curves** (top-left bar, Plane, z → w, Domain and Vector modes): shows or hides the curves of the list in that
mode (in z → w with their images); each mode remembers its own choice, and curves are shown by default. Drawing a
curve switches them back on.

**Draw** (top-left bar, Plane, z → w, Domain and Vector modes; Domain and Vector also show the curves over the colouring or the field): drag on the z plane to draw a curve by hand. When you let go
it is fitted by trigonometric interpolation and added to the list as a parametric curve, using as few terms as
keep it within a couple of pixels of the stroke. A closed stroke (ending near its start) becomes a Fourier series
`z = Σ cₖ e^{ikt}`, 0 ≤ t ≤ 2π; an open one becomes a cosine series `z = Σ aₖ cos(kt)`, 0 ≤ t ≤ π (a Chebyshev
expansion, smooth at the ends). Numbers can still be dragged while drawing; Esc or the button turns it off.

z → w mode shows how a function maps curves. The z plane on the left has the curves `z = x(t) + iy(t)` and the
numbers of the list; the w plane on the right has their images under every visible function (`w = …` or
`f(z) = …`). A curve keeps its name (C, C₁, … or its own), and its image under f is labelled f(C₁) in the same colour; an arrow
on each shows the direction of increasing t. With two or more functions, each one's images get their own dash
pattern. Hovering a point of a curve or of an image marks it in both planes; each plane is dragged and zoomed on
its own, and **fit** frames the w plane around the images. Numbers are drawn as points or as vectors from 0 (the
switch in the top-left bar, shared with Plane mode), in both planes.

Domain mode paints the plane itself: the hue of each point is arg w and its brightness |w| (zeros black, poles
white). The contour toggle in the settings adds bands at every power of 2 of |w|; they fade where they would be
too dense to read. Slow functions (ζ, Γ) are drawn coarse first and sharpen within a couple of seconds.

Real mode draws ordinary graphs: a line `y = …` in terms of a real `x`. Its value may go through complex numbers
(`y = imag(zeta(x+i))`) and is drawn wherever it comes out real, so `y = sqrt(x)` stops at 0. `real(…)` and
`imag(…)` are the same as `Re(…)` and `Im(…)`. The other way round, `x = …` in terms of `y` is a graph too (`x = 2` is a vertical line,
`x = y^2` a sideways parabola). Graphs are also drawn on the complex plane in the Plane, Domain and Vector modes,
with x = Re z and y = Im z, so `x = 2` and `y = 3` mark those lines over the colouring or the field.

Colours: curves, graphs and numbers take the palette's colours in list order. Click a line's coloured dot to open
its colour menu: twelve presets (red, orange, yellow, green, teal, blue, indigo, purple, pink, brown, grey, black),
**Custom…** for any colour from the picker, **Auto** to go back to the palette, and show/hide. A chosen colour is
saved with the line and doesn't shift the colours of the others.

Write functions of `z`, of its parts `x` = Re z and `y` = Im z, of its polar coordinates `r` = |z| and `θ` = arg z
(type `theta`; the angle in (−π, π], so it jumps across the negative real axis), or mix them: `w = x^2 + iy + z^2`,
`w = r e^{2iθ}`. A function of two coordinates is a surface as well: `f(r, θ) = ri + θ` in polar, `f(x, y) = x + 2iy`
in Cartesian (in either order), and the other lines can still call it, `f(2, 3)`. A line that defines `r` or `θ`
itself (a slider `r = 1`) takes precedence over the polar meaning. Built-in constants:
`i`, `e`, `π` (`\pi`), `τ` (`\tau` = 2π, also accepted in the t-range boxes as `tau`), `γ` (`\gamma`, the
Euler–Mascheroni constant 0.5772156649…) and `ϕ` (`\phi` or `\varphi`, the golden ratio (1 + √5)/2). Each but `i` can be turned off in the settings (the sliders button over
the list), under **Built-in constants**: its letter is then a name of your own (`τ = 2`).

Derivatives come in two notations: `\frac{d}{dz}(…)` (type `d/dz`), also `\frac{d^2}{dz^2}` and `\frac{df}{dz}`,
and primes on a function: `f'(z)`, `f''(z)` for one you defined, or a built-in such as `\sin'(z)`, `\zeta'(z)`,
`\Gamma'(z)`. They are computed numerically, so they work for every function: a 4-point central difference for the
first derivative and Cauchy's integral formula on a small circle for higher ones (about 11 correct digits, e.g.
ζ′(2) = −0.937548254…, Γ′(1) = −γ). `d/dt` differentiates a curve (its velocity), `d/dx` a graph `y = …` in Real
mode; on a surface `d/dx` and `d/dy` are the partial derivatives along Re z and Im z, and `d/dr` and `d/dθ` those in
polar coordinates (along the ray through z with θ held, and around the circle |z| = r with r held). Results smaller than the
round-off of the numerical method (estimated from the function values it used) are set to exactly 0, so an
identically zero derivative such as `d^3/dz^3 z^2` comes out as 0 rather than random specks of 10⁻¹³.

All functions are listed by category under **ƒ Functions** in the sidebar; clicking one inserts it at the caret.

Contour integrals: write the curve's name under ∫, `\int_C (z^2+z)\,dz` or `\int_{C_1}` (type `int`: ∫ comes with
only a lower slot, for the curve; `^` adds an upper limit) or `\oint_C` (`oint`). The result is ∫ f(C(t)) C′(t) dt over that curve's own t interval (the
`a ≤ t ≤ b` boxes under it, or the default), by 600-node composite Gauss–Legendre quadrature: about 13 correct
digits for smooth integrands (∮ 1/z dz = 2πi on the unit circle). With both limits, `\int_a^b f(z)\,dz` runs along
the straight segment from a to b, which also gives ordinary integrals (`\int_0^\pi \sin(t)\,dt` = 2) and, with a
limit in z, new functions (`w = \int_0^z e^{-s^2}\,ds` = (√π/2) erf z). The variable after d is bound inside the
integral.

`log` is base 10, `\log_{b}` any base, `ln` natural.

Special functions: `z!` (= Γ(z+1)), `Gamma(z)` → Γ, `zeta(z)` → Riemann ζ, `erf(z)` and `erfc(z)` (error functions).
Γ comes from mathjs (Lanczos). ζ is computed in `math/special.ts` with Borwein's η-series
for Re s ≥ 0, and with the functional equation for Re s < 0. Against mpmath its relative error is ≈ 1e-13.
erf and erfc (also in `special.ts`) use the Maclaurin series for |Re z| < 2 and a continued fraction for erfc
when Re z ≥ 2 (with erf(−z) = −erf z); against mpmath their relative error is ≤ 1e-13 over the plane.

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in dist/
```

Light theme by default; the sun/moon button in the top bar switches to dark (saved in localStorage).
UI colours are CSS variables in `styles.css` (`[data-theme='dark']`); scene and canvas colours are in `theme.ts`.

**Polar grid** (every mode): the two buttons under the zoom buttons switch the
grid between Cartesian (squares) and polar (circles |z| = const, rays every 15°, r and θ labels). In polar the
probe also shows |z| and arg z of the point (r and θ in Real mode), and arg w in z → w. In the 3D modes the
complex plane under the surfaces (and of Parametric mode) gets circles around 0 and rays, with θ near its edge.
The setting is saved, and is the same in 2D and 3D.
The axes of the 3D modes are thick lines in a light grey, as in the vector field tool.

A line of the list is moved up or down by dragging its number (01, 02, …); the empty line at the end stays last.

## Phones

Below 760 px wide the layout changes (the `@media (max-width: 760px)` block in `styles.css`):

- The graph is on top and the expression list is a bottom sheet below it. Tap the sheet's handle to step
  through half, full and small sizes, or drag it. Focusing a line opens the sheet to half if it was small.
- The mode tabs scroll sideways; the chosen tab is kept in view. The z → w mode stacks its z and w planes.
- Touch: drag with one finger to move a 2D view, pinch to zoom at the fingers, and pan with two fingers.
  In 3D, one finger orbits, pinch zooms and two fingers slide the surface. Tap a point or curve to probe it.
  Drag a number's point to change it.
- Where the pointer is coarse (a touchscreen), MathLive's on-screen math keyboard opens when a line is
  focused. The layout shrinks to stay above it: `--kb-h`, set in `index.tsx`.

## Stack

- React + Vite + TypeScript, state in zustand (persisted to localStorage)
- [MathLive](https://cortexjs.io/mathlive/) for typeset math input
- [Compute Engine](https://cortexjs.io/compute-engine/) to parse LaTeX into MathJSON
- [complex.js](https://github.com/rawify/Complex.js) for complex arithmetic, mathjs (tree-shaken) for complex Γ
- three.js via @react-three/fiber + drei

## Layout

| Path | Role |
| --- | --- |
| `math/compile.ts` | Expression list → constants, functions and plottable `f(x, y)` |
| `modes.ts` | Plot modes: how w maps to height + colour |
| `graph/buildSurface.ts` | Samples f on the grid → coloured surface geometry |
| `graph/View2D.tsx` | Shared 2D view of the plane: grid, axes, drag, hover |
| `graph/DomainPlot2D.tsx` | Domain mode: domain colouring of w = f(z), built progressively |
| `graph/VectorPlot2D.tsx` | Vector mode: arrows of w = f(z) |
| `graph/vectorOps.ts` | Vector mode: the ∇·F and ∇×F probes (values, drawing, dragging) |
| `graph/RealPlot2D.tsx` | Real mode: graphs y = f(x), x = f(y) and curves of equations; drawGraphs, also used by the Plane, Domain and Vector modes |
| `graph/PlanePlot2D.tsx` | Plane mode: curves z(t) and numbers as points or vectors |
| `graph/ZWPlot2D.tsx` | z → w mode: curves in the z plane and their images in the w plane |
| `graph/drawCurve.ts` | Draw mode: freehand strokes fitted as Fourier / cosine series (`shared/plot2d/fourierFit.ts`, `drawCurve.ts`, `DrawButton.tsx`, shared with the vector tool) |
| `components/ColorMenu.tsx` | The colour menu of a line's swatch: preset colours, a picker, Auto, show/hide |
| `recovery.tsx` | Recovery: a screen after a visit that froze or crashed while loading, a banner after a long freeze or an error (hide all lines / clear saved data / reload) |
| `graph/Parametric3D.tsx` | Parametric mode: 3D curves, their shadows and axes |
| `math/special.ts` | Γ, z!, ζ |
| `math/catalog.ts` | Entries of the Functions panel |
| `components/Graph.tsx` | 3D scene, axes, probe, view controls |
| `components/Sidebar.tsx` | Expression cards, sliders, settings |
