import { readDataAddress } from '../shared/film/parts';
import type { Watermark } from '../shared/script/watermark';
import { keepPicture } from './pictures';

/** A watermark you've saved, ready for a film. Its logo becomes one of the film's own pictures. */
export function intoFilm(design: Watermark | null): Watermark | null {
  const logo = design?.logo;
  const found = logo && readDataAddress(logo.picture);
  return design && logo && found ? { ...design, logo: { ...logo, picture: keepPicture(found.bytes, found.type) } } : design;
}
