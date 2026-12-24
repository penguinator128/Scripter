import { characterWidth, type PaperSize } from '../../shared/script/layout';
import { paperColours } from '../../shared/script/paper-colours';
import { boxLine, type Sheet, watermarkOpacity } from '../../shared/script/sheets';
import { columns } from '../../shared/script/wrap';
import { pictureUrl } from '../pictures';

/** A finished page, drawn from the same positions the PDF uses. */
export function SheetView({ sheet, paper, label }: { sheet: Sheet; paper: PaperSize; label: string }) {
  return (
    <svg className="sheet" viewBox={`0 0 ${paper.width} ${paper.height}`} role="img" aria-label={label}>
      {sheet.colour && <rect width={paper.width} height={paper.height} fill={paperColours[sheet.colour]} />}
      {sheet.watermark && (
        <text
          className="watermark"
          transform={`translate(${paper.width / 2} ${paper.height / 2}) rotate(${-sheet.watermark.angle})`}
          y={sheet.watermark.size * 0.3}
          fontSize={sheet.watermark.size}
          fontWeight={700}
          textAnchor="middle"
          opacity={watermarkOpacity}
        >
          {sheet.watermark.text}
        </text>
      )}
      {sheet.images.map(({ data, ...place }, index) => (
        <image key={index} href={pictureUrl(data)} {...place} />
      ))}
      {sheet.boxes.map(({ fill, stroke = 'currentColor', ...box }, index) => (
        <rect key={index} {...box} fill={fill ?? 'none'} {...(!fill && { stroke, strokeWidth: boxLine })} />
      ))}
      {sheet.texts.map(({ x, y, spans, size = 12, font, colour }, index) => {
        let left = x;
        return spans.map(({ text, bold, italic, underline }, part) => {
          const start = left;
          left += columns(text) * characterWidth * (size / 12);
          return (
            <text
              key={`${index}.${part}`}
              className={font}
              x={start}
              y={y}
              fill={colour}
              fontSize={size === 12 ? undefined : size}
              fontWeight={bold ? 700 : 400}
              fontStyle={italic ? 'italic' : 'normal'}
              textDecoration={underline ? 'underline' : undefined}
              // Some start with a space, such as the one before (V.O.).
              xmlSpace="preserve"
            >
              {text}
            </text>
          );
        });
      })}
    </svg>
  );
}
