import bold from '../../../node_modules/@expo-google-fonts/courier-prime/700Bold/CourierPrime_700Bold.ttf?inline';
import boldItalic from '../../../node_modules/@expo-google-fonts/courier-prime/700Bold_Italic/CourierPrime_700Bold_Italic.ttf?inline';
import italic from '../../../node_modules/@expo-google-fonts/courier-prime/400Regular_Italic/CourierPrime_400Regular_Italic.ttf?inline';
import regular from '../../../node_modules/@expo-google-fonts/courier-prime/400Regular/CourierPrime_400Regular.ttf?inline';
import type { FontFiles } from './pdf';

const decode = (dataUrl: string) =>
  Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), (character) =>
    character.charCodeAt(0),
  );

/** Courier Prime, from inside the app. Nothing is downloaded. */
export const fontFiles = (): FontFiles => ({
  regular: decode(regular),
  bold: decode(bold),
  italic: decode(italic),
  boldItalic: decode(boldItalic),
});
