import { browserLimits } from '../../shared/browser-limits';
import type { App } from '../app';
import { Dialog, startsHere } from './Dialog';

/** What a browser can't do, and what the website does instead. */
export function BrowserDialog({ app, onClose }: { app: App; onClose: () => void }) {
  return (
    <Dialog title="What’s Different in a Browser" className="in-browser" onClose={onClose}>
      <p className="quiet">Everything else works the way it does in the desktop app.</p>
      <div className="limits" role="region" aria-label="What’s different" tabIndex={0}>
        <dl>
          {browserLimits
            .filter(({ isAboutDrive }) => !isAboutDrive || app.drive)
            .map(({ about, cannot, instead }) => (
              <div key={about}>
                <dt>{about}</dt>
                <dd>
                  {cannot} <span>{instead}</span>
                </dd>
              </div>
            ))}
        </dl>
      </div>
      <footer>
        <button className="main" onClick={onClose} ref={startsHere}>
          OK
        </button>
      </footer>
    </Dialog>
  );
}
