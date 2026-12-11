// Small rewrites of MathLive's LaTeX that both tools need before parsing.

/** A bracket pair with an invisible side, \left. … \right) or \left( … \right., as plain brackets:
 *  ( typed alone before some text and ) after it (or the other way round) come out as
 *  `(\left.\cos x\right)`, which reads as two ( and one ). Pairs with both sides are left alone. */
export function openFences(latex: string): string {
  const re = /\\(left|right)\s*(\\[a-zA-Z]+|\\[{}|]|[^\s\\])/g;
  const stack: { at: number; len: number; delim: string }[] = [];
  const edits: { at: number; len: number; text: string }[] = [];
  for (let m; (m = re.exec(latex));) {
    const tok = { at: m.index, len: m[0].length, delim: m[2] };
    if (m[1] === 'left') { stack.push(tok); continue; }
    const open = stack.pop();
    if (!open || (open.delim !== '.' && tok.delim !== '.')) continue;
    edits.push({ at: open.at, len: open.len, text: open.delim === '.' ? '' : open.delim });
    edits.push({ at: tok.at, len: tok.len, text: tok.delim === '.' ? '' : tok.delim });
  }
  edits.sort((a, b) => b.at - a.at);
  let out = latex;
  for (const e of edits) out = out.slice(0, e.at) + e.text + out.slice(e.at + e.len);
  return out;
}
