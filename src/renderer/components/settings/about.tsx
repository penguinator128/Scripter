import { useEffect, useState } from 'react';
import { description, productName } from '../../../../package.json';
import type { Places } from '../../../shared/bridge';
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
            name: 'Without the internet',
            words: 'offline home screen install',
            isHidden: !isWebsite,
            control: <Offline />,
          },
          {
            name: 'In a browser',
            hint: 'What a browser can’t do, and what happens instead.',
            words: 'website different limits fonts folders',
            isHidden: !isWebsite,
            control: <button onClick={() => app.dialog.set({ kind: 'in-a-browser', isFromSettings: true })}>See What’s Different</button>,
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

const offlineWords: Record<NonNullable<Places['offline']>, string> = {
  ready: 'It’s ready, and opens without it',
  coming: 'Getting ready. It opens without it soon',
  never: 'This window needs the internet to open',
};

/** Whether the website's all here yet. */
function Offline() {
  const [offline, setOffline] = useState<Places['offline']>(null);
  useEffect(() => {
    const look = () => void window.bridge.getPlaces().then((places) => setOffline(places.offline));
    if (offline === null) look();
    if (offline !== 'coming') return;
    const again = setInterval(look, 2000);
    return () => clearInterval(again);
  }, [offline]);
  return <span className="quiet">{offline && offlineWords[offline]}</span>;
}
