import { contextBridge, ipcRenderer } from 'electron';
import type { Bridge } from '../shared/bridge';

const bridge: Bridge = {
  getInstallFacts: () => ipcRenderer.invoke('get-install-facts'),
};

contextBridge.exposeInMainWorld('bridge', bridge);
