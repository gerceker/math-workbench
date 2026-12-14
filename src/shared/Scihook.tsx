import logo from '../assets/scihook-logo.png';
import './Scihook.css';

// Math Workbench is a Sci-Hook project. The logo is white on transparent, so it is used as a mask
// over the text colour: it follows the theme (dark on light, light on dark).

export const SCIHOOK_URL = 'https://scihook.org/';

/** The Sci-Hook logo, a link to scihook.org; `size` is its height in pixels (the image is 120 × 68). */
export function ScihookLink({ size, className = '' }: { size: number; className?: string }) {
  return (
    <a className={`scihook ${className}`} href={SCIHOOK_URL} target="_blank" rel="noreferrer" title="Sci-Hook (scihook.org)" aria-label="Sci-Hook">
      <span className="scihook-logo" style={{ height: size, width: (size * 120) / 68, maskImage: `url(${logo})`, WebkitMaskImage: `url(${logo})` }} />
    </a>
  );
}
