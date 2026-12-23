import { createRoot } from 'react-dom/client';
import { App } from './app';
import { Shell } from './components/Shell';
import './styles.css';
import './script-page.css';

const app = new App(await window.bridge.start());
createRoot(document.getElementById('root')!).render(<Shell app={app} />);
await app.start();
