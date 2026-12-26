import { useId, useState } from 'react';
import { afterPress } from '../press';
import { Icon } from './Icon';

export const startingTags = ['VO', 'Flashback', 'Dream', 'Montage', 'Location', 'Stunt', 'Night shoot', 'Extras'];

/** Short tags you type or choose. Ones the script already shows are added faintly, and can't be removed here. */
export function TagBox(props: { tags: string[]; noticed: string[]; known: string[]; onChange: (tags: string[]) => void }) {
  const { tags, noticed, known, onChange } = props;
  const [text, setText] = useState('');
  const id = useId();
  const has = (tag: string) => tags.some((one) => one.toLowerCase() === tag.toLowerCase());
  const add = (value: string) => {
    const tag = value.trim();
    if (tag && !has(tag)) onChange([...tags, tag]);
    setText('');
  };
  return (
    <div className="tag-box">
      {tags.map((tag) => (
        <button key={tag} className="chip" aria-label={`Remove tag ${tag}`} data-tip="Remove this tag" onClick={() => onChange(tags.filter((one) => one !== tag))}>
          {tag} <Icon name="close" />
        </button>
      ))}
      {noticed.filter((tag) => !has(tag)).map((tag) => (
        <span key={tag} className="chip faint" data-tip="Noticed in the script">
          {tag}
        </span>
      ))}
      <input
        type="text"
        aria-label="Add a tag"
        placeholder="Add a tag"
        list={id}
        value={text}
        onChange={(event) => {
          // Choosing from the list fills the whole tag in at once.
          const isChosen = (event.nativeEvent as InputEvent).inputType === 'insertReplacementText';
          if (isChosen) add(event.target.value);
          else setText(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== ',') return;
          event.preventDefault();
          add(text);
        }}
        onBlur={() => afterPress(() => add(text))}
      />
      <datalist id={id}>
        {known.filter((tag) => !has(tag)).map((tag) => (
          <option key={tag} value={tag} />
        ))}
      </datalist>
    </div>
  );
}
