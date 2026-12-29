import { type CSSProperties, type ReactNode, type Ref, useId, useMemo } from 'react';
import type { Box } from '../../shared/board/routes';
import { boxLine, type PlacedPath, type Sheet, type Size, typedWidth } from '../../shared/print/sheet';
import { paperColours } from '../../shared/script/paper-colours';
import { goesOn, placeMark, type Stamp } from '../../shared/script/watermark';
import { pictureUrl } from '../pictures';

/** A finished page, drawn from the same positions, in the same order, as the PDF. */
export function SheetView(props: {
  sheet: Sheet;
  paper: Size;
  label: string;
  stamp?: Stamp | null;
  place?: Ref<SVGSVGElement>;
  /** Only takes up its space, for a page that's too far away to see. */
  isBlank?: boolean;
}) {
  const { sheet, paper, label, stamp, place, isBlank } = props;
  const { width, height } = sheet.size ?? paper;
  return (
    <svg
      ref={place}
      className="sheet"
      viewBox={`0 0 ${width} ${height}`}
      style={{ '--sheet-width': width } as CSSProperties}
      role="img"
      aria-label={label}
    >
      {!isBlank && <Drawn sheet={sheet} width={width} height={height} stamp={stamp} />}
    </svg>
  );
}

function Drawn({ sheet, width, height, stamp }: Size & { sheet: Sheet; stamp?: Stamp | null }) {
  return (
    <>
      {sheet.colour && <rect width={width} height={height} fill={paperColours[sheet.colour]} />}
      {sheet.boxes.map(({ fill, stroke = fill ? undefined : 'currentColor', line = boxLine, ...box }, index) => (
        <rect key={index} {...box} fill={fill ?? 'none'} {...(stroke && { stroke, strokeWidth: line })} />
      ))}
      {sheet.paths.map((path, index) => (
        <Within key={index} box={path.within}>
          <PathView path={path} />
        </Within>
      ))}
      {sheet.images.map(({ data, within, ...place }, index) => (
        <Within key={index} box={within}>
          <image href={pictureUrl(data)} preserveAspectRatio="none" {...place} />
        </Within>
      ))}
      {stamp && goesOn(stamp.design, sheet) && <MarkView stamp={stamp} width={width} height={height} />}
      {sheet.texts.map(({ x, y, spans, size = 12, font, colour }, index) => {
        let left = x;
        return spans.map(({ text, bold, italic, underline }, part) => {
          const start = left;
          left += typedWidth(text, size);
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
    </>
  );
}

/** Hides whatever's outside a box. */
const Within = ({ box, children }: { box: Box | undefined; children: ReactNode }) =>
  box ? (
    <svg {...box} viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`} overflow="hidden">
      {children}
    </svg>
  ) : (
    children
  );

function PathView({ path: { d, x = 0, y = 0, scale = 1, fill = 'none', stroke, line = 1, opacity, dashes } }: { path: PlacedPath }) {
  return (
    <path
      d={d}
      transform={x || y || scale !== 1 ? `translate(${x} ${y}) scale(${scale})` : undefined}
      fill={fill}
      opacity={opacity}
      {...(stroke && { stroke, strokeWidth: line, strokeLinejoin: 'round', strokeDasharray: dashes?.join(' ') })}
    />
  );
}

/** The watermark. It all fades together, so letters that touch aren't darker where they do. */
function MarkView({ stamp, width, height }: Size & { stamp: Stamp }) {
  const id = useId();
  const { mark, opacity, angle, scale, spots } = useMemo(() => placeMark(stamp, { width, height }), [stamp, width, height]);
  const { logo } = mark;
  return (
    <g className="watermark" opacity={opacity}>
      <defs>
        <g id={id}>
          {mark.paths.map((path, index) => (
            <PathView key={index} path={path} />
          ))}
          {logo && (
            <image href={pictureUrl(logo.data)} x={logo.x} y={logo.y} width={logo.width} height={logo.height} preserveAspectRatio="none" />
          )}
        </g>
      </defs>
      {spots.map(({ x, y }, index) => (
        <use key={index} href={`#${id}`} transform={`translate(${x} ${y}) rotate(${-angle}) scale(${scale})`} />
      ))}
    </g>
  );
}
