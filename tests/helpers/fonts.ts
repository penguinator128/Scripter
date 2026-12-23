import { readFileSync } from 'node:fs';
import type { FontFiles } from '../../src/renderer/export/pdf';

const courier = (style: string) => readFileSync(`node_modules/@expo-google-fonts/courier-prime/${style}/CourierPrime_${style}.ttf`);
const inter = (style: string) => readFileSync(`node_modules/@expo-google-fonts/inter/${style}/Inter_${style}.ttf`);

/** The same fonts that are inside the app. */
export const fonts: FontFiles = {
  regular: courier('400Regular'),
  bold: courier('700Bold'),
  italic: courier('400Regular_Italic'),
  boldItalic: courier('700Bold_Italic'),
  sans: inter('400Regular'),
  sansBold: inter('600SemiBold'),
};
