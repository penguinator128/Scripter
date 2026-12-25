import { BrowserBridge } from './bridge';
import { startNewest } from './updates';

// The desktop app gets its bridge from src/preload. Here the page makes its own, then everything
// else is the same.
if (!(await startNewest())) {
  window.bridge = new BrowserBridge();
  await import('../renderer/main');
}
