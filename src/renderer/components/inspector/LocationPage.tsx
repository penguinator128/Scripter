import type { Place, PlaceDetail, Setting } from '../../../shared/film/people';
import { placeDetails, settingChoices } from '../../../shared/film/people';
import { castOf, type Location } from '../../../shared/script/cast';
import { formatEighths } from '../../../shared/script/layout';
import { parseHeading } from '../../../shared/script/scenes';
import { changePlace, removePlace } from '../../editor/people-commands';
import { pictureUrl } from '../../pictures';
import { useStore } from '../../store';
import { formatCount } from '../format';
import { Icon } from '../Icon';
import { NameBox, Segments, useCast } from '../people-parts';
import { PicturePicker } from '../PictureBox';
import { TextBox } from '../TextBox';
import type { PartProps } from './Inspector';
import { PersonChips, SceneChips } from './PeopleSections';
import { Facts, Section } from './Section';

const placeKeys: PlaceDetail[] = ['address', 'notes'];
const filmingKeys: PlaceDetail[] = ['power', 'sound', 'light', 'permission'];

/** Everything about one location: what the script says, and what you've found out about the real place. */
export function LocationPage({ app, session, location }: PartProps & { location: Location }) {
  const { editor } = session;
  const { layout } = useStore(editor.settled);
  const { cast } = useCast(session);
  const { name, about, scenes, setting } = location;
  const change = (part: Partial<Place>) => void editor.apply(changePlace(editor.state, about.name, part));
  const box = (key: PlaceDetail) => (
    <div key={key} className="long-box">
      <TextBox
        label={placeDetails[key].name}
        placeholder={'hint' in placeDetails[key] ? (placeDetails[key] as { hint: string }).hint : undefined}
        rows={2}
        value={about[key]}
        session={session}
        onChange={(text) => change({ [key]: text })}
      />
    </div>
  );
  const eighths = scenes.reduce((total, { id }) => total + (layout.scenes.get(id)?.eighths ?? 0), 0);
  const times = [...new Set(scenes.map(({ heading }) => parseHeading(heading).time).filter(Boolean))];
  const people = cast.filter((one) => scenes.some((scene) => castOf([one], scene).length > 0));
  return (
    <>
      <Section app={app} name="location" title="Location">
        <NameBox app={app} session={session} kind="location" value={name} />
        <div className="photos">
          {about.pictures.map((picture, index) => (
            <figure key={picture}>
              <button aria-label={`Photo ${index + 1}, ${name}`} data-tip="See it bigger" onClick={() => app.dialog.set({ kind: 'picture', title: name, pictures: about.pictures, picture })}>
                <img src={pictureUrl(picture)} alt="" />
              </button>
              <button
                className="tiny"
                aria-label={`Remove photo ${index + 1}`}
                data-tip="Take this photo out"
                onClick={() => {
                  change({ pictures: about.pictures.filter((one) => one !== picture) });
                  app.sayWithUndo('Took that photo out.', session);
                }}
              >
                <Icon name="close" />
              </button>
            </figure>
          ))}
          <PicturePicker app={app} label={`Add a photo, ${name}`} isFine onChange={(picture) => change({ pictures: [...about.pictures, picture] })}>
            <Icon name="add" /> Photo
          </PicturePicker>
        </div>
        <Segments<Setting> label="Inside or outside" value={setting} choices={settingChoices} onChange={(setting) => change({ setting })} />
        {about.setting && scenes.length > 0 && (
          <button className="link" data-tip="Works it out from INT. and EXT. in your headings" onClick={() => change({ setting: '' })}>
            Go by the Script
          </button>
        )}
        {placeKeys.map(box)}
        <Facts
          facts={[
            ['Pages', eighths > 0 ? formatEighths(eighths) : ''],
            ['Time of day', times.join(', ')],
          ]}
        />
        <h4>{formatCount(scenes.length, 'scene')}</h4>
        <SceneChips app={app} scenes={scenes} />
        <h4>Characters here</h4>
        {people.length === 0 ? <p className="quiet">Nobody’s here yet.</p> : <PersonChips app={app} people={people} />}
      </Section>
      <Section app={app} name="location-filming" title="Filming There">
        {filmingKeys.map(box)}
        {scenes.length === 0 && (
          <div className="answers">
            <button
              onClick={() => {
                editor.apply(removePlace(editor.state, about.name));
                session.inspect({ kind: 'cursor' });
                app.sayWithUndo(`Took “${name}” out of your locations.`, session);
              }}
            >
              Delete Location
            </button>
          </div>
        )}
      </Section>
    </>
  );
}
