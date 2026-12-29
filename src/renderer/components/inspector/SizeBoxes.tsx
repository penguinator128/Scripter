import { useId, useState } from 'react';

type Size = { width: number; height: number };
const most = 20_000;
const names = { width: 'Width', height: 'Height' } as const;

/** How big something on the board or beside the page is, to type instead of dragging its edges. */
export function SizeBoxes({ size, least, onChange }: { size: Size; least: Size; onChange: (part: Partial<Size>) => void }) {
  return (
    <div className="pairs">
      {(['width', 'height'] as const).map((side) => (
        <SizeBox key={side} name={names[side]} value={Math.round(size[side])} least={least[side]} onChange={(value) => onChange({ [side]: value })} />
      ))}
    </div>
  );
}

function SizeBox({ name, value, least, onChange }: { name: string; value: number; least: number; onChange: (value: number) => void }) {
  const id = useId();
  const [typed, setTyped] = useState<string | null>(null);
  const put = (text: string) => {
    setTyped(null);
    const wanted = Math.round(Math.max(least, Math.min(most, Number(text))));
    if (text.trim() && Number.isFinite(wanted) && wanted !== value) onChange(wanted);
  };
  return (
    <div>
      <label htmlFor={id}>{name}</label>
      <input
        id={id}
        type="number"
        min={least}
        max={most}
        step={10}
        value={typed ?? value}
        // The arrows change it straight away. What you type waits until you've finished the number.
        onChange={({ target, nativeEvent }) => ((nativeEvent as InputEvent).inputType ? setTyped(target.value) : put(target.value))}
        onKeyDown={(event) => event.key === 'Enter' && typed !== null && put(typed)}
        onBlur={() => typed !== null && put(typed)}
      />
    </div>
  );
}
