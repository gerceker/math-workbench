// The vector field tool of Math Workbench: loaded on its own when its page is opened.
import * as THREE from 'three';
import { MathfieldElement } from 'mathlive';
import 'mathlive/fonts.css';
import './styles.css';
import App from './App';

// Fonts come from the bundled CSS above; don't let MathLive fetch them at runtime.
MathfieldElement.fontsDirectory = null;
MathfieldElement.soundsDirectory = null;

// Math convention: z is up.
THREE.Object3D.DEFAULT_UP.set(0, 0, 1);

export default App;
