# Vector fields

A tool of [Math Workbench](../../../README.md), at `#/vector-fields`: vector fields in the plane and in space.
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

To stand apart from variables, the unit vectors are written bold with a hat, î ĵ k̂ (`\hat{\mathbf{i}}`). A typed
i, j or k turns into one at once after a number, an operator, a bracket, x, y or z, or at the start of a line;
after any other letter it waits until the line is left, so `sin`, `min` and `pi` still type as words
(`math/units.ts`). ξ is `\xi`.

Other lines define names the fields can use:

- `a = 2`: a value, with a slider when it is a plain number
- `r = \sqrt{x^2+y^2}`: a variable that depends on x, y, z
- `g(x, y) = x y`: a function, called as `g(x, y)` or `g(1, 2)`

An undefined name gets a **Define** button, which adds `name = 1`.

**ƒ Functions** opens a panel of everything the tool understands (field templates, î ĵ k̂, trigonometric and
hyperbolic functions and their inverses, exp and logs, roots, Γ, x!, erf, erfc, |x|, sign, max, min, floor,
ceil, round, mod, atan2, constants π, e, τ and the Euler–Mascheroni γ; a γ = … line of your own replaces it); a click inserts it into the line being edited (`math/catalog.ts`).

## Views

- **2D**: arrows on a lattice of the plane (fixed to the plane, so they slide with it), or **Streamlines**
  (evenly spaced field lines, as in matplotlib's streamplot), or **Flow** (particles drifting along the field,
  leaving fading trails). Drag to move, scroll or pinch to zoom at the
  pointer. Hovering shows F, |F|, ∇·F and ∇×F (the scalar ∂v/∂x − ∂u/∂y) of each field at the pointer. A 3D field
  is shown on the plane z = c (the **z =** box).
- **3D**: arrows filling a box (a 2D field: on the plane z = 0), or **Flow**: particles with trails moving
  through the box. The box is a window onto space showing centre ± R on each axis: it keeps its size on screen,
  and scrolling (or pinching, or the +/− buttons) changes R, so zooming out brings more of the field in.
  Right-drag, Shift + drag or two fingers move the centre, so the field slides through the box; drag to orbit.
  The corners show the box's bounds, and the axes are drawn where they pass through it.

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
| `Sidebar.tsx` | The expression list: lines, sliders, Define buttons, the Functions panel, the how-to |
| `Plot2D.tsx` | 2D view: arrows, streamlines, zoom, the values at the pointer |
| `Plot3D.tsx` | 3D view: instanced arrows in a box, orbit controls |
| `Controls.tsx` | The bar over the plot and the zoom buttons |

It uses the shared 2D view, streamlines, math input, colour maps and 3D labels from `src/shared/`.
