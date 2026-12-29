import { pictureUrl } from '../pictures';
import { Icon } from './Icon';

/** A small picture of somebody, or an outline until they've got one. */
export function Portrait({ picture }: { picture: string }) {
  return (
    <span className="portrait" aria-hidden="true">
      {picture ? <img src={pictureUrl(picture)} alt="" draggable={false} /> : <Icon name="character" />}
    </span>
  );
}
