# Multivariable calculator

A tool of [Math Workbench](../../../README.md), at `/multivariable` (earlier `/vector-fields`, which still leads
here): vector fields in the plane and in space, and the calculus of several variables around them. It was
called Vector fields until alpha-0.18.0; scalar functions f(x, y) (surfaces, contours) are planned in it too,
rather than in a tool of their own.
Paths below are relative to this folder, `src/tools/vector/`.

## Writing a field

One field per line, in any of these forms:

| | 2D | 3D |
| --- | --- | --- |
| a list | `(u, v)` | `(u, v, w)` |
| named | `F = (u, v)` | `F = (u, v, w)` |
| with its coordinates | `F(x, y) = (u, v)` | `F(x, y, z) = (u, v, w)` |
| with unit vectors | `F = u i + v j` | `F = u i + v j + w k` |

u, v, w are expressions in x, y (and z). Also accepted: `\vec F`, `F_1`, `\hat i` / `\vec i` / bold i, and a factor
in front of a list, `F = a(−y, x)` or `F = \frac{1}{r}(x, y)`. An unnamed field is called F, F₁, F₂, … (skipping
names in use). In a field written with i, j, k those letters are the unit vectors.

To stand apart from variables, the unit vectors are written bold with a hat, î ĵ k̂. Each is one symbol in
the line, `\ui`, `\uj`, `\uk` (MathLive macros in `math/units.ts`; the caret steps over them, Backspace
removes one whole): drawn with a dotless ı and ȷ so the hat sits where the dot would be, and k̂'s hat moved
over the k. The compiler reads them as i, j, k, and lines saved in older forms are updated on load. A typed
i, j or k turns into one at once after a number, an operator, a bracket, x, y, z, t (or a, b, c, g, o, q, u,
w), or at the start of a line;
after any other letter it waits until the line is left, so `sin`, `min` and `pi` still type as words
(`math/units.ts`). ξ is `\xi`.

Other lines define names the fields can use:

- `a = 2`: a value, with a slider when it is a plain number
- `r = \sqrt{x^2+y^2}`: a variable that depends on x, y, z
- `g(x, y) = x y`: a function, called as `g(x, y)` or `g(1, 2)`

### Vectors

Vectors can be named and used in other lines: `a = (2, 1)`, `b = î − 2ĵ`, then `F = a + (−y, x)`,
`G = 2F`, `H = F / |F|`, `F = x a + y b`. They add, subtract, and multiply or divide by numbers; `|a|` is a
length (a number). A named vector that does not depend on x, y, z and has a **lowercase** name is a constant
vector: its card shows its value and length, and it is drawn as one arrow from the origin. With a capital
name (`F = a`) it is a field: the same arrow everywhere.

Two vectors multiply with **·** (dot product, a number; type `*`) or **×** (cross product, a 3D vector; type
`cross`, since `ti` is t î): `a · b`, `a × b`, `F = a × (x, y, z)`, `|a × b|`, `r(t) = a × (cos t, sin t, 0)`.
A 2D vector has z = 0 in a cross product. × binds first, then the factors go left to right, so `a · b × c` is
a · (b × c). A line that is only a number, like `a · b`, shows its value, and so does one that is only a vector worked
out from named vectors (`a × b`, `2a − b`: drawn as an arrow from the origin, listed as "line 4"; a vector
written out, `(1, 0)`, is still a uniform field); side by side (`a b`) two vectors
are an error, to say which product. Before parsing, `\times` becomes `\cdot \operatorname{CrossMark} \cdot`
(Compute Engine reads × and · alike), so it stays in the same product with the same precedence.

The bar over the plot chooses how constant vectors are drawn: **Vectors** (arrows from the origin) or
**Points** (the point at each tip; a ball in 3D). In the 2D view a constant vector whose line is written
out in numbers (`a = (2, 1)`, `b = 2î − ĵ`, also with fractions) can be dragged by its tip or point, as
numbers can in the complex grapher: the line is rewritten in the same form, rounded for the zoom (a 3D
vector keeps its z). One worked out from others (`c = 2b`) stays where it is; dragging there moves the view.

The sliders button in the column of view buttons at the plot's top right opens the graph's settings, in a panel
beside it that stays open while the plot is used (the button or Esc closes it): the half-width of the view (2D, 10⁻⁴ to 10⁵, as far as zoom goes) or of the box (3D),
the colour scale of |F| (picked from what is in view while **Zoom scales colour** is on; a value typed in fixes
it), how dense the field is drawn (also in the bar over the plot), **Grid & frame** (the 2D grid; the 3D box
and its grid, which lies in the plane z = 0 like the complex plane in the complex grapher, or on the nearest
face of the box when z = 0 is outside it) and arrow length ∝ |F|. The sliders button over the list holds what is not about the graph:
the built-in constants.

**Divergence and curl**: a line `∇·F` or `∇×F` (type the words div and curl: they turn into ∇· and ∇×; or
pick them from the Functions panel; also `∇·(F(x, y, z))`, and named, `D = ∇·F`, `G = ∇×F`; `div(F)` written
with the word still reads) works the field out numerically at every point:

- 2D view: a heat map under the arrows, blue where negative, pale near 0, red where positive, on a scale
  symmetric about 0 taken from the view. `∇·F` is ∂u/∂x + ∂v/∂y (+ ∂w/∂z); `∇×F` of a 2D field is
  ∂v/∂x − ∂u/∂y, of a 3D field its z part (on the plane z = …). Over a heat map a lone field's arrows are drawn
  in one plain colour; hovering shows the value at the pointer.
- 3D view: `∇·F` fills the box with dots coloured the same way, clearer the nearer the value is to 0, so
  the box can be looked through (a 2D field's: one layer at z = 0). `∇×F` is a new field, drawn with arrows
  like any other, and a named one (`G = ∇×F`) can be used in other lines.

**Partial derivatives** are written with ∂ (type del: ∂ is offered beside it as Greek letters are, and Enter
takes it; then / for the fraction; or pick them from the Functions panel):
`∂f/∂x` of a name, `∂/∂x (x²y)` of what follows (as `d/dx` reads: `∂/∂x x²y` too, up to a + or −), `∂_x f`, and
higher orders `∂²f/∂x²`, `∂²f/∂x∂y`, `∂³f/∂x²∂z` (up to the third). Of a number they give a number at each point,
to use in fields, `F = (∂f/∂x, ∂f/∂y)` (the gradient of f), or to name, `h = ∂f/∂x`; of a vector they give a vector,
component by component, so `G = ∂F/∂x` is a new field. A function of the coordinates is differentiated at them:
`∂g/∂x` with `g(x, y) = x y` is ∂/∂x of g(x, y). With a point after it, `∂f/∂x(1, 2)` is the value there (a vector
for a field). They are nested central differences, the step growing with the order so rounding stays small;
what is below the rounding of the differences comes out as exactly 0, so `∂²x/∂x²` is 0.

**Circulation** (line integrals of a field along a curve, 2D or 3D): `∮_C F · dr` with the name of a curve of the
list under ∮ (C, C₁, … for unnamed ones, or its own name, `r`), any vector after it (`∮_C (−y, x) · dr`), and
`dr`, `d\vec r` or `d\mathbf r` at the end (also `ds` or `dl`, the step along the curve as a vector, or d and the
curve's own name, `∮_C F · dC`; any other differential, such as `dx` or `dd`, is an error). Type `oint` (∮) or `int` (∫): the symbol is offered beside the letters as Greek
letters are, Enter takes it and leaves the caret in the slot under it for the curve's name; or pick it from the
Functions panel. `∫_C` reads the same; ∮ only says the curve is closed. The value is
∫ F(r(t)) · r′(t) dt over the curve's own interval of t (its card's `a ≤ t ≤ b`), so it follows the curve's
direction (the arrowhead on it): `∮_C (−y, x) · dr` around the unit circle is 2π, and 0 for a gradient field such as
`(x, y)`. A line holds it as a number (`= 6.28319`), or names it, `W = ∫_C F · dr`, to use in other lines. It is
worked out by 5-point Gauss–Legendre quadrature on 120 panels (600 points, as the complex grapher's contour
integrals), with r′(t) by a 4-point central difference: about 10 correct digits for smooth fields and curves.
A field that blows up on the curve gives an error; one with a singularity the nodes happen to miss can still come
out finite, so watch for poles on the curve.

**Along the arc length**, with no dot: `∫_C f ds` is ∫ f(r(t)) |r′(t)| dt, a number (`∫_C ds` alone is the length of C:
2π for the unit circle, `∮_C x² ds` = π). Of a vector it is a vector, worked out component by component:
`∮_C g ds` for a field g gives (∫ u ds, ∫ v ds), shown as a vector (an arrow from the origin); `a = ∫_C F ds` names
it. Same quadrature as above; it works for 2D and 3D curves (a helix's length, `∫_h ds`).

**Flux** across a plane curve: `∮_C F · n ds` (also `∫_C`, and n written `\hat n`, `\vec n` or `\mathbf n`; type
`F*nds` after the curve's name). n is the unit normal to the right of the curve's direction, so around an
anticlockwise loop it points out, and the value is ∫ F · n |r′| dt = ∫ (u y′ − v x′) dt over the curve's interval
of t, by the same quadrature. By the divergence theorem it equals the integral of ∇·F over the inside of a closed
loop: `∮_C (x, y) · n ds` around the unit circle is 2π, `(−y, x)` gives 0, and the point source (x, y)/(x² + y²)
gives 2π for any loop around the origin. A 3D curve gives an error: in 3D, flux goes through a surface, which the
tool can't draw yet.

A field is evaluated at a point by calling it: `F(2, 3)` is a vector, `G = F(2x, y)` a new field, and the
divergence or curl of a constant vector is a number or vector, `∇·F(2, 3) = 0`.

The value at one point is written with the point after the bracketed operator: `(∇·F)(1, 2)` (`(∇×F)(1, 2, 3)`
of a 3D field is a vector; `∇·(F)(1, 2)` and `div(F)(1, 2)` read the same). It shows `∇·F = 4 at (1, 2)`. `∇·F`
alone is always the whole field. The complex grapher writes its probes the same way, `(∇·w)(1+i)`. Lines saved
with the words, `div(F)`, are written with ∇ when the page loads.

In the 2D view each such line is a probe on the plane, as in the complex grapher: a dot at the point and a marker
beside it, arrows out (source) or in (sink) for ∇·F and a turning arrow (anticlockwise when positive) for ∇×F,
with the value. Drag the **∇·F** or **∇×F** chip of the bar over the plot onto the plane, or click it, to add a
line at that point (for the first field shown); drag a probe to move it (its line is rewritten) or off the plane
to remove it; × removes them all. A 3D field's probes show on the plane z = … they are in.

When several heat maps are shown, the first one in the list is drawn. The line's swatch hides it.

**Gradient**, ∇ alone (type `grad`), of a function: a name of the list, `f(x, y) = x² − y²` (or `f(x, y, z)`, or
`h = x² + y²`), or an expression, `∇(x² + y² + z²)`. It has the same two uses:

- `∇f` is a field, (∂f/∂x, ∂f/∂y), or with z (∂f/∂x, ∂f/∂y, ∂f/∂z): 3D when f takes x, y, z or uses z. Named,
  `G = ∇f`, other lines use it (`∮_C G · dr` is 0 around any loop, `∇×G` is 0).
- `∇f(1, 2)` (also `(∇f)(1, 2)`, `grad(f)(1, 2)`) is the vector at that point: the line shows `∇f = (2, −2) at
  (1, 1)`, and the plot an arrow from the point (a dot) in the direction f grows fastest, as long as |∇f|. Written
  in numbers, the point can be dragged in the 2D view (the line is rewritten). A function of x, y, z needs a point
  (x, y, z); its arrow shows in 2D on the plane z = … it is in. `v = ∇f(1, 2)` is a vector other lines can use.

Of a vector field, ∇ says to take ∇·F or ∇×F instead. The partial derivatives are central differences, as for
∇· and ∇×; the values at a point are rounded to 10 significant digits.

**drop points** (2D view, the bar over the plot; Esc leaves it): a click on the plane drops a point there and a drag
a row of them, and each moves with the field as its velocity, dr/dt = F(r) (the first field, on the plane z = … for
a 3D one), with a fading trail. The bar under the plot shows the clock t, pauses and runs it, sets its speed
(¼× to 4×), puts every point back where it was dropped (t = 0) and removes them. Up to 400 points
move at once: past that, a new point takes the place of one that has cracked and gone, or else of the oldest. A point that runs into a place where |F|
blows up (a source or sink of 1/r, say) cracks into shards and shows an ∞ where it hit for a
moment; a point that reaches a
place where F is undefined stops there.

A name that holds a vector, a field or a curve is written bold with an arrow, **a⃗** (`\vec{\mathbf{a}}`),
wherever it appears; other names stay plain. This happens as you type, in the line being edited too (the
caret stays where it was). If a name stops being a vector (`a = 3`), the arrow comes off again.

### Curves

A vector in t is a parametric curve, as in the complex grapher (also built from vectors: `r = a + t b` is a
line):

| | 2D | 3D |
| --- | --- | --- |
| a list | `(cos t, sin t)` | `(cos t, sin t, t)` |
| named | `r = (…)` · `r(t) = (…)` | `r(t) = (x(t), y(t), z(t))` |
| with unit vectors | `x(t) î + y(t) ĵ` | `r(t) = x(t) î + y(t) ĵ + z(t) k̂` |

Unnamed curves are C, C₁, C₂, … in order; `r(s) = …` uses s as its parameter. A curve may use numbers,
sliders and functions of the list, but not x, y, z. Each curve's card has its own interval `a ≤ t ≤ b`
(numbers or multiples of π; empty means 0 … 2π). It is drawn over the field with an arrowhead halfway along,
pointing the way t increases (the orientation line integrals will use); in 2D a 3D curve is seen from above,
and in 3D it is cut where it leaves the box. A line `t = …` makes t a number instead. Sampling for drawing
(and later integration) is in `curves.ts`.

**draw** (2D view, the bar over the plot; click it again or Esc to stop), as in the complex grapher: a drag on
the plane draws a stroke, and when you let go it becomes a curve line `(x(t), y(t))` in sines and cosines of t, the
fewest terms that stay within a couple of pixels of the stroke. A stroke that ends near its start is a closed curve,
once around for 0 ≤ t ≤ 2π; an open one runs over 0 ≤ t ≤ π, slowing to a stop at each end (cosines only). Drawing
and dropping points both take the drag, so turning one on turns the other off. The fitting is shared with the
complex grapher (`shared/plot2d/fourierFit.ts`), which writes the same curve as z = Σ cₖ e^{ikt}.

### Graphs and surfaces

x, y and z are the coordinates, so a line that sets one of them is a graph rather than a variable:

| | 2D view | 3D view |
| --- | --- | --- |
| `y = f(x)` (or `x = f(y)`) | a line | a curve on the plane z = 0, or with **extend 3D** (a box on its card) the wall {(x, f(x), z)} through the box |
| `z = f(x, y)`, or a function of x and y: `f(x, y) = x^2 + y^2` (which other lines can still call: `∇f`, `f(1, 2)`) | its level curves: about a dozen at a round step (1, 2 or 5 × 10ⁿ) fitted to the values in view, or, when that would leave one big blank patch (x² + y zoomed far out: huge at the sides, small in the middle), levels that split the view into about equal areas, each still rounded | a shaded surface with grid lines, cut at the box |

Any other equation is a curve or a surface (its zero set: where the two sides are equal):

| | 2D view | 3D view |
| --- | --- | --- |
| of x and y: `x^2 + y^2 = 1`, `xy = 1`, `|F| = 1`, and a graph using its own coordinate, `y = sin(xy)` | a curve | a curve on the plane z = 0, or with **extend 3D** a wall along z through it |
| with z: `x^2 + y^2 + z^2 = 1`, `xyz = 1`, `y = x + z` | its cut by the plane z = c (the **z =** box) | a shaded surface |

They may use numbers, sliders and functions of the list; `y = 2` is a horizontal line. Curves are marching squares
(`src/shared/plot2d/implicit.ts`, shared with the complex grapher: a grid of about 4 px in 2D, 220 × 220 over the
box in 3D), each crossing placed by interpolation and a step of regula falsi. Surfaces are surface nets
(`math/implicitMesh.ts`): one vertex in each grid cell the surface passes through, moved onto the surface by
Newton steps along ∇F, its normal ∇F there (so a sphere is round and shades smoothly), and a quad around each
grid edge the surface crosses. The grid reaches a cell past the box and clipping planes cut the surface at the box
walls. The meshing runs in a worker (`implicitWorker.ts`, which compiles the same lines): a coarse mesh (40 cells
across) at once, then a fine one (104); a newer request (the view moved, a line changed) stops the one under way.
While the view moves or zooms, the last mesh is moved and scaled to match until the new one comes, so nothing
waits for the meshing. A sign change across a pole (`1/x = y` at x = 0) is a jump, not a zero, and is not drawn.
In 2D a graph is broken where it jumps across the view (the asymptotes of
tan x), the level curves are marching squares on a grid of about 5 px (`graphs2d.ts`); the 3D wall and
surface are in `Graphs3D.tsx`.

An undefined name gets a **Define** button, which adds `name = 1`.

**ƒ Functions** opens a panel of everything the tool understands (field templates, î ĵ k̂, · and ×; under **Calculus** ∇·, ∇× and the ∂ partial
derivatives; trigonometric and
hyperbolic functions and their inverses, exp and logs, roots, Γ, x!, erf, erfc, |x|, sign, max, min, floor,
ceil, round, mod, atan2 (also written arctan(y, x)), constants π, e, τ, the Euler–Mascheroni γ and the golden ratio ϕ; each can be turned off with the sliders button over the list, under **Built-in constants**, and its letter is then a name of your own); a click inserts it into the line being edited (`math/catalog.ts`).

A line is moved up or down the list by dragging its number (01, 02, …); the empty line at the end stays last.

## Views

- **2D**: arrows on a lattice of the plane (fixed to the plane, so they slide with it), or **Streamlines**
  (evenly spaced field lines, as in matplotlib's streamplot), or **Flow** (particles drifting along the field,
  leaving fading trails). Drag to move, scroll or pinch to zoom at the
  pointer. Hovering shows F, |F|, ∇·F and ∇×F (the scalar ∂v/∂x − ∂u/∂y) of each field at the pointer. A 3D field
  is shown on the plane z = c (the **z =** box). The two buttons under the zoom buttons switch the grid between
  Cartesian (squares, x and y numbers) and polar (circles r = const and rays every 15°, with r and θ labels); in
  polar the probe also shows r and θ of the pointer. Fields are still written in x and y. The same buttons in 3D
  put circles and rays on the box's floor, around the point under the z axis.
- **3D**: arrows filling a box (a 2D field: on the plane z = 0), or **Flow**: particles with trails moving
  through the box. The box is a window onto space showing centre ± R on each axis: it keeps its size on screen,
  and scrolling (or pinching, or the +/− buttons) changes R, so zooming out brings more of the field in.
  Right-drag, Shift + drag or two fingers move the centre, so the field slides through the box; drag to orbit.
  The corners show the box's bounds, and the axes are drawn where they pass through it: thick, over the field,
  with numbers every 1, 2 or 5 × 10ⁿ and short tick marks, as in the complex grapher's 3D views.
  The cube slider in the bar goes from orthographic (left: parallel edges stay parallel) to strong perspective
  (right), keeping the box's size on screen; its end buttons jump to either end, a double click restores the default.

One field is coloured by |F| (plasma; the scale is about the 95th percentile of |F| in view, so a singularity
doesn't wash it out). Several fields each get their own colour, and in 2D they sit side by side in each cell.
**length ∝ |F|** makes arrow length grow with |F| instead of all being equal; **density** sets how many arrows
(or how close the streamlines are, or how many particles). Flow follows the first visible field; particles move
faster and brighter where |F| is larger, and start again somewhere else after a few seconds.

Divergence and curl are central differences: ∇·F = ∂u/∂x + ∂v/∂y (+ ∂w/∂z), and in 3D
∇×F = (∂w/∂y − ∂v/∂z, ∂u/∂z − ∂w/∂x, ∂v/∂x − ∂u/∂y).

## Layout

| File | |
| --- | --- |
| `math/compile.ts` | The expression list → fields (x, y, z) ↦ (u, v, w), values, variables, functions; divergence and curl |
| `store.ts` | Lines and settings, saved under `math-workbench:vector` |
| `App.tsx` | Compiles the lines, the top bar (2D / 3D) and the page |
| `Sidebar.tsx` | The expression list: lines, sliders, curve intervals, Define buttons, the Functions panel, the how-to |
| `math/decorate.ts` | Writes the names that hold vectors as bold with an arrow |
| `math/drag.ts` | Which vectors can be dragged, and their line rewritten for a new value |
| `curves.ts` | Points along a curve, and where its direction arrow goes |
| `Plot2D.tsx` | 2D view: arrows, streamlines, zoom, the values at the pointer, dragging vectors, drawing curves |
| `Plot3D.tsx` | 3D view: instanced arrows in a box, orbit controls |
| `graphs2d.ts` | 2D view: graphs y = f(x), x = f(y) as lines, and the level curves of z = f(x, y) |
| `Implicit3D.tsx` | 3D view: equations, surfaces F(x, y, z) = 0 (meshed in `implicitWorker.ts` by `math/implicitMesh.ts`, surface nets) and curves F(x, y) = 0 on z = 0 or as walls |
| `Graphs3D.tsx` | 3D view: graph walls along z and surfaces z = f(x, y), cut at the box |
| `HeatCloud.tsx` | div in the 3D view: see-through coloured dots filling the box |
| `Controls.tsx` | The bar over the plot and the zoom buttons |
| `SettingsPanel.tsx` | The settings under the list's header (view size, colour scale, density, grid, constants) |

It uses the shared 2D view, streamlines, math input, colour maps and 3D labels from `src/shared/`.
