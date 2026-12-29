import type { App } from './app';
import { keysText } from './components/controls';

export type EditAction = 'cut' | 'copy' | 'paste' | 'paste-plain';

/** Cut, Copy and Paste from a menu. They work on whatever you're typing in. */
export async function runEdit(app: App, action: EditAction): Promise<void> {
  if (window.bridge.edit(action)) return;
  if (action === 'cut' || action === 'copy') document.execCommand(action);
  else await paste(app, action === 'paste-plain');
}

/** Browsers ask you first, or only allow it with the keyboard, so this explains when it can't. */
async function paste(app: App, isPlain: boolean): Promise<void> {
  try {
    const items = await navigator.clipboard.read();
    const read = async (type: string) => {
      const item = items.find(({ types }) => types.includes(type));
      return item ? (await item.getType(type)).text() : '';
    };
    const html = isPlain ? '' : await read('text/html');
    const text = await read('text/plain');
    const field = document.activeElement;
    if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) document.execCommand('insertText', false, text);
    else if (html.includes('data-pm-slice')) app.session.value?.editor.view.pasteHTML(html);
    else app.session.value?.editor.pasteWords(text, !isPlain);
  } catch {
    app.say(`Your browser didn’t let the menu do that. Press ${keysText('CmdOrCtrl+V', app.info.isMac)} instead.`);
  }
}
