import { createRoot } from 'react-dom/client';
import { InstallTest } from './InstallTest';
import './styles.css';

const facts = await window.bridge.getInstallFacts();

createRoot(document.getElementById('root')!).render(<InstallTest facts={facts} />);
