import { useState } from 'react';
import { pictureUrl } from '../pictures';
import { Dialog, startsHere } from './Dialog';
import { Icon } from './Icon';

/** One picture as big as it goes, with the others a click or an arrow key away. */
export function PicturesDialog(props: { title: string; pictures: string[]; picture: string; onClose: () => void }) {
  const { title, pictures, onClose } = props;
  const [index, setIndex] = useState(Math.max(0, pictures.indexOf(props.picture)));
  const move = (step: number) => setIndex((index + step + pictures.length) % pictures.length);
  const hasMore = pictures.length > 1;
  return (
    <Dialog title={title} className="pictures" onClose={onClose}>
      <img src={pictureUrl(pictures[index]!)} alt={`${title}, photo ${index + 1}`} />
      <footer
        onKeyDown={({ key }) => {
          if (hasMore && key === 'ArrowLeft') move(-1);
          if (hasMore && key === 'ArrowRight') move(1);
        }}
      >
        {hasMore && (
          <>
            <button aria-label="Previous photo" data-tip="Previous photo" onClick={() => move(-1)}>
              <Icon name="back" />
            </button>
            <span className="quiet" role="status">
              {index + 1} of {pictures.length}
            </span>
            <button aria-label="Next photo" data-tip="Next photo" onClick={() => move(1)}>
              <Icon name="forward" />
            </button>
          </>
        )}
        <span className="spring" />
        <button className="main" ref={startsHere} onClick={onClose}>
          Close
        </button>
      </footer>
    </Dialog>
  );
}
