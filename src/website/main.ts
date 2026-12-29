import { BrowserBridge } from './bridge';
import { readSettings } from './settings';
import { startNewest } from './updates';

// The page is dark from the first moment, unless you'd rather it wasn't.
const { theme } = readSettings();
document.documentElement.style.colorScheme = theme === 'auto' ? 'light dark' : theme;

// The desktop app gets its bridge from src/preload. Here the page makes its own, then everything
// else is the same.
if (!(await startNewest())) {
  window.bridge = new BrowserBridge();
  await import('../renderer/main');
}
