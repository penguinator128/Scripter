import { BrowserBridge } from './bridge';

// The desktop app gets its bridge from src/preload. Here the page makes its own, then everything
// else is the same.
window.bridge = new BrowserBridge();
await import('../renderer/main');
