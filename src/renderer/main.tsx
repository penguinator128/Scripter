import { createRoot } from 'react-dom/client';
import { isWebsite } from '../shared/platform';
import { App } from './app';
import { followBack } from './back';
import { Shell } from './components/Shell';
import './styles.css';
import './script-page.css';
import './touch.css';

const app = new App(await window.bridge.start());
createRoot(document.getElementById('root')!).render(<Shell app={app} />);
const hasStarted = app.start();
if (isWebsite) followBack(app, hasStarted);
await hasStarted;
