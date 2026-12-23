import { pictureUrl } from '../pictures';
import { readPicture } from '../title-art';

/** A picture you can choose, change and take out. */
export function PictureBox({ picture, alt, onChange }: { picture: string; alt: string; onChange: (picture: string) => void }) {
  return (
    <label className="picture-box" data-tip={picture ? 'Choose another picture' : 'Choose a picture'}>
      {picture ? <img src={pictureUrl(picture)} alt={alt} /> : '+ Picture'}
      <input
        type="file"
        accept="image/*"
        aria-label={`Picture, ${alt}`}
        onChange={async (event) => {
          const file = event.target.files?.[0];
          const name = file && (await readPicture(file, 640));
          if (name) onChange(name);
        }}
      />
      {picture && (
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
