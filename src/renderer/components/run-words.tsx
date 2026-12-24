import { Fragment, type ReactNode } from 'react';
import type { Run } from '../../shared/convert/inline';

/** Words with their bold, italics and underlines. Any that have changed are picked out. */
export function RunWords({ runs }: { runs: readonly (Run & { isChanged?: boolean })[] }) {
  return runs.map(({ text, bold, italic, underline, isChanged }, index) => {
    let words: ReactNode = text;
    if (bold) words = <b>{words}</b>;
    if (italic) words = <i>{words}</i>;
    if (underline) words = <u>{words}</u>;
    return isChanged ? <mark key={index}>{words}</mark> : <Fragment key={index}>{words}</Fragment>;
  });
}
