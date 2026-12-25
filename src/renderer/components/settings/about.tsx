import { description, productName } from '../../../../package.json';
import { isWebsite, onThisDevice } from '../../../shared/platform';
import type { Details, Section } from './rows';

export function aboutSection({ app }: Details): Section {
  return {
    id: 'about',
    name: 'About',
    icon: 'about',
    usual: {},
    groups: [
      {
        name: productName,
        note: description,
        rows: [
          {
            name: 'Version',
            hint: `${app.info.version}${isWebsite ? ', in your browser' : ''}`,
            words: 'update new release check',
            control: <button onClick={() => void app.checkForUpdates()}>Check for Updates</button>,
          },
          {
            name: 'Help',
            hint: 'How everything works. It opens in your web browser.',
            words: 'guide manual instructions readme',
            control: <button onClick={() => window.bridge.showGuide()}>Open the Guide</button>,
          },
          {
            name: 'Licences',
            hint: `The free software, fonts and dictionaries ${productName} is built with.`,
            words: 'open source credits',
            control: <button onClick={() => window.bridge.showLicences()}>Show Licences</button>,
          },
          {
            name: 'Privacy',
            hint: app.drive
              ? `Everything stays ${onThisDevice}, and in your own Google Drive if you sign in. There’s no tracking, and no adverts.`
              : `Everything stays ${onThisDevice}. There’s no account, no tracking and no adverts.`,
            words: 'data internet offline account tracking',
            control: null,
          },
        ],
      },
    ],
  };
}
