import { contextBridge, ipcRenderer } from 'electron';
import type { Bridge } from '../shared/bridge';

const listen = (channel: string) => (listener: (detail: never) => void) => {
  ipcRenderer.on(channel, (_event, detail) => listener(detail as never));
};

const bridge: Bridge = {
  start: () => ipcRenderer.invoke('start'),
  getHome: () => ipcRenderer.invoke('get-home'),
  newProject: () => ipcRenderer.invoke('new-project'),
  openProject: (source) => ipcRenderer.invoke('open-project', source),
  save: (project) => ipcRenderer.invoke('save', project),
  saveAs: (project, suggestedName) => ipcRenderer.invoke('save-as', project, suggestedName),
  askAboutDraft: () => ipcRenderer.invoke('ask-about-draft'),
  discardDraft: (projectId) => ipcRenderer.invoke('discard-draft', projectId),
  listBackups: () => ipcRenderer.invoke('list-backups'),
  keepBackup: (project) => ipcRenderer.invoke('keep-backup', project),
  readBackup: (key, current) => ipcRenderer.invoke('read-backup', key, current),
  readImport: () => ipcRenderer.invoke('read-import'),
  saveExport: (contents, suggestedName, format) =>
    ipcRenderer.invoke('save-export', contents, suggestedName, format),
  changePreferences: (change) => ipcRenderer.invoke('change-preferences', change),
  setMenu: (state) => ipcRenderer.send('set-menu', state),
  setTitle: (title) => ipcRenderer.send('set-title', title),
  setTheme: (theme) => ipcRenderer.send('set-theme', theme),
  finishClosing: (answer) => ipcRenderer.send('finish-closing', answer),
  onCommand: listen('command'),
  onOpenFromOutside: listen('open-from-outside'),
  onCloseRequest: listen('close-request'),
};

contextBridge.exposeInMainWorld('bridge', bridge);
