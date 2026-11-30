import { normalizeForMatch } from './date-grammar';

// Pure document grammar. All views retain original Unicode source coordinates.
export interface SourceLine {
  index: number;
  text: string;
  start: number;
  end: number;
}

type SourceDocument = { lines: SourceLine[] };

export const splitSourceLines = (inputText: string): SourceLine[] => {
  const codePoints = Array.from(inputText);
  const lines: SourceLine[] = [];
  let start = 0;
  let index = 0;
  for (let cursor = 0; cursor <= codePoints.length; cursor += 1) {
    if (cursor !== codePoints.length && codePoints[cursor] !== '\n') continue;
    let end = cursor;
    if (end > start && codePoints[end - 1] === '\r') end -= 1;
    lines.push({ index, text: codePoints.slice(start, end).join(''), start, end });
    start = cursor + 1;
    index += 1;
  }
  return lines;
};

export const structuredText = (line: SourceLine): string => normalizeForMatch(line.text
  .replace(/&(?:nbsp|#160|#xA0|#32|#x20);/gi, ' ')
  .replace(/\*\*/g, '')
  .replace(/^[\s▰▱▩▪★✦]+|[\s▰▱▩▪★\\]+$/g, ''));

export const noticeRows = (context: SourceDocument) => context.lines.map(line=>({line,value:structuredText(line).replace(/^[✱✸◟◢ᄂ]\s*/u,'')})).filter(r=>r.value);
export const phase3Rows = (context: SourceDocument) => noticeRows(context).map(r=>({
  line:r.line, value:r.value.replace(/^[⭓▀]\s*/u,'').replace(/^\|\s*/,''),
}));
