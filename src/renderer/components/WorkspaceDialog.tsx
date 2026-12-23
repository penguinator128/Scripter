import { type FormEvent, useState } from 'react';
import type { App } from '../app';
import { Dialog } from './Dialog';

export function WorkspaceDialog({ app, onClose }: { app: App; onClose: () => void }) {
  const [name, setName] = useState(app.preferences.value.workspace);
  const typed = name.trim();
  const exists = app.workspaces.some((one) => one.name === typed);
  const save = (event: FormEvent) => {
    event.preventDefault();
    app.saveWorkspace(typed);
    onClose();
  };
  return (
    <Dialog title="Save Workspace" className="small" onClose={onClose}>
      <form onSubmit={save}>
        <label className="field">
          Name
          <input type="text" value={name} autoFocus onChange={(event) => setName(event.target.value)} />
        </label>
        <p className="quiet">
          {exists ? 'This updates the workspace that already has this name.' : 'Keeps the panels just as they are now.'}
        </p>
        <footer>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="main" disabled={!typed}>
            Save
          </button>
        </footer>
      </form>
    </Dialog>
  );
}
