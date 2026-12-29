import { version as thisVersion } from '../../../package.json';
import { type NoteBlock, readNotes, type VersionNotes, type Words } from '../../shared/updates/notes';

/** Every version's notes come with the app, so they can always be read. */
const all = import.meta.glob<string>('../../../release-notes/v*.md', { query: '?raw', import: 'default', eager: true });

/** What's new in the version you're using. */
export const notesHere: VersionNotes[] = Object.entries(all)
  .filter(([path]) => path.endsWith(`/v${thisVersion}.md`))
  .map(([, text]) => ({ version: thisVersion, text }));

function NoteWords({ words }: { words: Words }) {
  return words.map(({ text, isBold }, index) => (isBold ? <b key={index}>{text}</b> : text));
}

function Block({ block }: { block: NoteBlock }) {
  if (block.kind === 'heading') return <h6><NoteWords words={block.words} /></h6>;
  if (block.kind === 'paragraph') return <p><NoteWords words={block.words} /></p>;
  const items = block.items.map(({ words, inside }, index) => (
    <li key={index}>
      <NoteWords words={words} />
      {inside.map((one, place) => <Block key={place} block={one} />)}
    </li>
  ));
  return block.isNumbered ? <ol>{items}</ol> : <ul>{items}</ul>;
}

/** What's new, in the same words as the Releases page. */
export function ReleaseNotes({ notes }: { notes: VersionNotes[] }) {
  return (
    <div className="release-notes">
      {notes.map(({ version, text }) => {
        const blocks = readNotes(text);
        return (
          <section key={version} aria-label={`What’s new in ${version}`}>
            {notes.length > 1 && <h5>{version}</h5>}
            {blocks.map((block, index) => <Block key={index} block={block} />)}
            {blocks.length === 0 && <p>Small changes and fixes.</p>}
          </section>
        );
      })}
    </div>
  );
}
