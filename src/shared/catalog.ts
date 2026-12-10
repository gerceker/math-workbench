// What a tool's Functions panel (FunctionsPanel.tsx) offers, and helpers to write it.

/** `latex` is what gets inserted: #0 becomes the current selection (or an empty slot to type
 *  into) and #? another empty slot. `label` is how the button shows it. */
export type CatalogItem = { label: string; latex: string; title: string };
export type CatalogGroup = { name: string; items: CatalogItem[] };

export const call = (fn: string) => `${fn}\\left(#0\\right)`;
export const item = (label: string, latex: string, title: string): CatalogItem => ({ label, latex, title });
export const op = (name: string) => `\\operatorname{${name}}`;
