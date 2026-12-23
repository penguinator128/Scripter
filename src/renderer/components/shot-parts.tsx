import { useMemo } from 'react';
import type { ShotList } from '../../shared/script/shot-list';
import { gatherShots, type Shot } from '../../shared/script/shots';
import { pictureUrl } from '../pictures';
import type { Session } from '../session';
import { useStore } from '../store';
import { readPicture } from '../title-art';

// What the shot list and the Inspector share, so a shot looks and works the same in both.

export function useShots({ editor }: Session) {
  const { doc, scenes, settings } = useStore(editor.snapshot);
  const { shotList: list } = settings;
  const shots = useMemo(() => gatherShots(doc, scenes, list), [doc, scenes, list]);
  // Always starts from what's there now, because a box can pass its words on as another one opens.
  const change = (make: (list: ShotList, shots: Shot[]) => ShotList) => {
    const { doc, scenes, settings } = editor.snapshot.value;
    const next = make(settings.shotList, gatherShots(doc, scenes, settings.shotList));
    if (next !== settings.shotList) editor.changeSettings({ shotList: next });
  };
  return { list, shots, change };
}

/** Says how a shot is linked to the script, and asks before the script replaces anything of yours. */
export function ShotLink({ shot, onSettle }: { shot: Shot; onSettle: (takeScript: boolean) => void }) {
  if (shot.hasUpdate) {
    return (
      <div className="shot-update">
        <strong>Update available</strong>
        <p>
          <span className="quiet">Was</span> {shot.seen}
        </p>
        <p>
          <span className="quiet">Now</span> {shot.written.description}
        </p>
        <button onClick={() => onSettle(true)}>Use the Script</button>
        <button onClick={() => onSettle(false)}>Keep Mine</button>
      </div>
    );
  }
  if (shot.isOwn) return <small className="quiet">Not linked to the script</small>;
  return shot.isGone ? <small className="quiet">No longer in the script</small> : null;
}

export function ShotPicture({ shot, onChange }: { shot: Shot; onChange: (name: string) => void }) {
  const { image } = shot.cells;
  return (
    <label className="shot-picture" data-tip={image ? 'Choose another picture' : 'Choose a picture'}>
      {image ? <img src={pictureUrl(image)} alt={`Reference for shot ${shot.number}`} /> : '+ Picture'}
      <input
        type="file"
        accept="image/*"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          const name = file && (await readPicture(file, 640));
          if (name) onChange(name);
        }}
      />
      {image && (
        <button
          type="button"
          className="link"
          onClick={(event) => {
            event.preventDefault();
            onChange('');
          }}
        >
          Remove
        </button>
      )}
    </label>
  );
}
