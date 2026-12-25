import { type BrowserWindow, type IpcMainInvokeEvent, ipcMain } from 'electron';

export type Answer = <Details extends unknown[], Result>(channel: string, work: (...details: Details) => Result) => void;

/** Answers what the app's own window asks for, and nobody else. */
export const answerFor =
  (getWindow: () => BrowserWindow | null): Answer =>
  <Details extends unknown[]>(channel: string, work: (...details: Details) => unknown) => {
    ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...details: unknown[]) => {
      if (event.sender !== getWindow()?.webContents) throw new Error('Unknown window');
      return work(...(details as Details));
    });
  };
