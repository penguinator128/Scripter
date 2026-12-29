import { contextBridge, ipcRenderer } from 'electron';
import type { Bridge } from '../shared/bridge';

const listen = (channel: string) => (listener: (detail: never) => void) => {
  ipcRenderer.on(channel, (_event, detail) => listener(detail as never));
};

const bridge: Bridge = {
  start: () => ipcRenderer.invoke('start'),
  getHome: () => ipcRenderer.invoke('get-home'),
  changeFilm: (key, action) => ipcRenderer.invoke('change-film', key, action),
  showFilm: (key) => ipcRenderer.send('show-film', key),
  lookAtFilm: (id) => ipcRenderer.invoke('look-at-film', id),
  createFilm: (parts, name, isNew) => ipcRenderer.invoke('create-film', parts, name, isNew),
  openFilm: (source) => ipcRenderer.invoke('open-film', source),
  save: (film, change, isFull) => ipcRenderer.invoke('save', film, change, isFull),
  saveAs: (film, change, suggestedName) => ipcRenderer.invoke('save-as', film, change, suggestedName),
  renameFilm: (film, name) => ipcRenderer.invoke('rename-film', film, name),
  closeFilm: (film, isBlank) => ipcRenderer.invoke('close-film', film, isBlank),
  listBackups: () => ipcRenderer.invoke('list-backups'),
  keepBackup: (film, change) => ipcRenderer.invoke('keep-backup', film, change),
  readBackup: (key) => ipcRenderer.invoke('read-backup', key),
  readImport: () => ipcRenderer.invoke('read-import'),
  saveExport: (contents, suggestedName, format, film) =>
    ipcRenderer.invoke('save-export', contents, suggestedName, format, film),
  saveExports: (files, _suggestedName, format, film) => ipcRenderer.invoke('save-exports', files, format, film),
  changePreferences: (change) => ipcRenderer.invoke('change-preferences', change),
  getWriting: () => ipcRenderer.invoke('get-writing'),
  addWriting: (more) => ipcRenderer.invoke('add-writing', more),
  forgetWriting: () => ipcRenderer.invoke('forget-writing'),
  getPlaces: () => ipcRenderer.invoke('get-places'),
  chooseFolder: (name) => ipcRenderer.invoke('choose-folder', name),
  resetFolder: (name) => ipcRenderer.invoke('reset-folder', name),
  showFolder: (name) => ipcRenderer.send('show-folder', name),
  setMenu: (state) => ipcRenderer.send('set-menu', state),
  setTitle: (title) => ipcRenderer.send('set-title', title),
  setLook: (look) => ipcRenderer.send('set-look', look),
  finishClosing: (answer) => ipcRenderer.send('finish-closing', answer),
  showLicences: () => ipcRenderer.send('show-licences'),
  showGuide: () => ipcRenderer.send('show-guide'),
  edit: (action) => {
    ipcRenderer.send('edit', action);
    return true;
  },
  needsCopy: async () => null,
  drive: {
    signIn: () => ipcRenderer.invoke('drive-sign-in'),
    cancelSignIn: () => ipcRenderer.send('drive-cancel-sign-in'),
    openSignIn: () => ipcRenderer.send('drive-open-sign-in'),
    signOut: () => ipcRenderer.invoke('drive-sign-out'),
    sync: () => ipcRenderer.invoke('drive-sync'),
    wake: () => ipcRenderer.send('drive-wake'),
    keep: (film, isOn) => ipcRenderer.invoke('drive-keep', film, isOn),
    look: (film) => ipcRenderer.invoke('drive-look', film),
    settle: (film, choice, version) => ipcRenderer.invoke('drive-settle', film, choice, version),
    showFolder: () => ipcRenderer.send('drive-show-folder'),
    onState: (listener) => {
      listen('drive-state')(listener);
      ipcRenderer.send('drive-watch');
    },
  },
  updates: {
    begin: () => ipcRenderer.invoke('update-begin'),
    look: () => ipcRenderer.invoke('update-look'),
    download: () => ipcRenderer.invoke('update-download'),
    stopDownload: () => ipcRenderer.send('update-stop'),
    install: (view, withoutMissed) => ipcRenderer.invoke('update-install', view, withoutMissed),
    openPage: (page) => ipcRenderer.send('update-page', page),
    listSets: () => ipcRenderer.invoke('list-sets'),
    lookInSet: (key) => ipcRenderer.invoke('look-in-set', key),
    bringBack: (key, wanted) => ipcRenderer.invoke('bring-back', key, wanted),
    undoBringBack: (undo) => ipcRenderer.invoke('undo-bring-back', undo),
    showSet: (key) => ipcRenderer.send('show-set', key),
    onState: (listener) => {
      listen('update-state')(listener);
      ipcRenderer.send('update-watch');
    },
  },
  onFileReady: () => {},
  onCommand: listen('command'),
  onOpenFromOutside: listen('open-from-outside'),
  onCloseRequest: listen('close-request'),
  onHide: () => {},
};

contextBridge.exposeInMainWorld('bridge', bridge);
