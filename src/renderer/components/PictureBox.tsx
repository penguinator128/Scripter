import { pictureUrl } from '../pictures';
import { readPicture } from '../title-art';

interface Props {
  picture: string;
  alt: string;
  /** Kept big enough to fill a storyboard. */
  isFine?: boolean;
  /** Opens the sketch pad, for a picture you could draw. */
  onSketch?: () => void;
  onChange: (picture: string) => void;
}

/** A picture you can choose, change and take out. */
export function PictureBox({ picture, alt, isFine, onSketch, onChange }: Props) {
  return (
    <div className="picture-box">
      <PicturePicker label={`Picture, ${alt}`} hint={picture ? 'Choose another picture' : 'Choose a picture'} isFine={isFine} onChange={onChange}>
        {picture ? <img src={pictureUrl(picture)} alt={alt} /> : '+ Picture'}
      </PicturePicker>
      {onSketch && (
        <button type="button" className="link" onClick={onSketch}>
          {picture ? 'Draw on It' : 'Sketch'}
        </button>
      )}
      {picture && (
        <button type="button" className="link" onClick={() => onChange('')}>
          Remove
        </button>
      )}
    </div>
  );
}

/** Chooses a picture from your files when you click what's inside it. */
export function PicturePicker(props: {
  label: string;
  hint?: string;
  isFine?: boolean;
  className?: string;
  children: React.ReactNode;
  onChange: (picture: string) => void;
}) {
  const { label, hint, isFine, className, children, onChange } = props;
  return (
    <label className={`picture-picker ${className ?? ''}`} data-tip={hint}>
      {children}
      <input
        type="file"
        accept="image/*"
        aria-label={label}
        onChange={async ({ target }) => {
          const file = target.files?.[0];
          const name = file && (await readPicture(file, isFine ? 1280 : 640));
          target.value = '';
          if (name) onChange(name);
        }}
      />
    </label>
  );
}
