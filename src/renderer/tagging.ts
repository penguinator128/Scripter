import type { ItemCategory } from '../shared/film/items';
import { settingsOf } from '../shared/script/schema';
import { mentionsOf } from '../shared/script/tags';
import { newId } from '../shared/id';
import type { App } from './app';
import { formatCount } from './components/format';
import type { MenuChoice } from './components/PopupMenu';
import { newCategory, tagAt, tagMentions, tagWords, untag, type Words, wordsToTag } from './editor/tag-commands';
import type { Session } from './session';

/** Tags some words, then offers to tag them everywhere else they turn up. */
export function tagAs(app: App, session: Session, words: Words, category: ItemCategory): void {
  const { change, item } = tagWords(session.editor.state, words, { category: category.id }, session.hasOtherScripts);
  session.editor.apply(newCategory(change, category));
  offerOthers(app, session, item.id, `“${item.name}” is in ${category.name}.`);
}

/** Says how many other places an element's name turns up in, with a way to tag them all. */
function offerOthers(app: App, session: Session, id: string, text: string): void {
  const { editor } = session;
  const item = settingsOf(editor.doc).items.find((one) => one.id === id);
  const others = item ? mentionsOf(editor.doc, item.name).length : 0;
  if (!item || others === 0) return app.say(text);
  app.say(`${text} It’s in ${formatCount(others, 'other place')} too.`, {
    name: others === 1 ? 'Tag That Too' : 'Tag Those Too',
    run: () => void editor.apply(tagMentions(editor.state, item)),
  });
}

const shorten = (text: string) => (text.length > 40 ? `${text.slice(0, 38).trim()}…` : text);

/** What you can tag the words you're on as. Null when there aren't any. */
export function tagMenu(app: App, session: Session): { message: string; choices: MenuChoice[] } | null {
  const { state } = session.editor;
  const words = wordsToTag(state);
  if (!words) return null;
  const { itemCategories } = settingsOf(state.doc);
  const found = tagAt(state);
  // Part of a tag can be tagged as something else, so only the whole of it is ticked.
  const now = found?.tag.from === words.from && found.tag.to === words.to ? found : null;
  const add = async () => {
    const name = await app.askFor({ title: 'New Category', label: 'Name', value: '', button: 'Add and Tag' });
    if (!name) return;
    const known = itemCategories.find((one) => one.name.toLowerCase() === name.toLowerCase());
    tagAs(app, session, words, known ?? { id: newId(), name, colour: '' });
  };
  return {
    message: `“${shorten(words.text)}”`,
    choices: [
      ...itemCategories.map((category) => ({
        name: category.name,
        colour: category.colour,
        isTicked: now?.item.category === category.id,
        run: () => tagAs(app, session, words, category),
      })),
      { name: 'New Category…', separate: true, run: () => void add() },
      ...(now
        ? [
            { name: 'Open in the Inspector', separate: true, run: () => app.inspect({ kind: 'item' as const, id: now.item.id }) },
            { name: 'Remove Tag', run: () => void session.editor.apply(untag(session.editor.state, now.tag, session.hasOtherScripts)) },
          ]
        : []),
    ],
  };
}
