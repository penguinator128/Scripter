import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { productName } from '../../../package.json';
import type { Project } from '../../shared/project';
import { newId, readScript } from '../../shared/script/schema';
import { upgradeTitlePage } from '../../shared/script/title-page';

/**
 * A .scripter file is an ordinary zip with project.json inside. Images will sit next to it later.
 *
 * When the format changes, add 1 to this number and add a step to `upgrades`, so older projects
 * always open.
 */
export const fileVersion = 2;

/** upgrades[1] turns version 1 into version 2, and so on. */
const upgrades: Record<number, (data: Record<string, unknown>) => Record<string, unknown>> = {
  1: (data) => {
    const script = data.script as { attrs?: Record<string, unknown> };
    const titlePage = script?.attrs?.titlePage as Record<string, string> | undefined;
    if (!titlePage) return data;
    const attrs = { ...script.attrs, titlePage: upgradeTitlePage(titlePage, newId) };
    return { ...data, script: { ...script, attrs } };
  },
};

const format = 'scripter-project';

/** A problem worth showing, in plain English. */
export class ProjectFileError extends Error {}

export function encodeProject(project: Project): Uint8Array {
  const data = { format, version: fileVersion, id: project.id, script: project.script };
  return zipSync({ 'project.json': strToU8(JSON.stringify(data)) });
}

export function decodeProject(bytes: Uint8Array): Project {
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(strFromU8(unzipSync(bytes)['project.json']!));
  } catch {
    throw new ProjectFileError(`This file is damaged, or it isn't a ${productName} project.`);
  }
  if (data.format !== format || typeof data.version !== 'number' || typeof data.id !== 'string') {
    throw new ProjectFileError(`This isn't a ${productName} project.`);
  }
  if (data.version > fileVersion) {
    throw new ProjectFileError(
      'This project was saved by a newer version of the app. Update the app, then open it again.',
    );
  }
  for (let version = data.version; version < fileVersion; version++) data = upgrades[version]!(data);
  try {
    readScript(data.script);
  } catch {
    throw new ProjectFileError('Part of this project is damaged, so it can’t be opened safely.');
  }
  return { id: data.id as string, script: data.script };
}
