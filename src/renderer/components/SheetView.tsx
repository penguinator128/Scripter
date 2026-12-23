import type { PaperSize } from '../../shared/script/layout';
import { boxLine, characterWidth, type Sheet } from '../../shared/script/sheets';
import { columns } from '../../shared/script/wrap';

/** A finished page, drawn from the same positions the PDF uses. */
export function SheetView({ sheet, paper, label }: { sheet: Sheet; paper: PaperSize; label: string }) {
  return (
    <svg className="sheet" viewBox={`0 0 ${paper.width} ${paper.height}`} role="img" aria-label={label}>
      {sheet.boxes.map((box, index) => (
        <rect key={index} {...box} fill="none" stroke="currentColor" strokeWidth={boxLine} />
      ))}
      {sheet.texts.map(({ x, y, spans }, index) => {
        let left = x;
        return spans.map(({ text, bold, italic, underline }, part) => {
          const start = left;
          left += columns(text) * characterWidth;
          return (
            <text
              key={`${index}.${part}`}
              x={start}
              y={y}
              fontWeight={bold ? 700 : 400}
              fontStyle={italic ? 'italic' : 'normal'}
              textDecoration={underline ? 'underline' : undefined}
            >
              {text}
            </text>
          );
        });
      })}
    </svg>
  );
}
