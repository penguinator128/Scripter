import fontkit, { type Font } from '@pdf-lib/fontkit';
import type { MarkFont, MarkWeight } from '../../shared/script/watermark';
import { decode } from '../decode';

type File = () => Promise<{ default: string }>;

/** Each one's only loaded when a watermark uses it. They're all inside the app, so nothing is downloaded. */
const files: Record<MarkFont, Partial<Record<MarkWeight, File>>> = {
  inter: {
    light: () => import('../../../node_modules/@expo-google-fonts/inter/300Light/Inter_300Light.ttf?inline'),
    regular: () => import('../../../node_modules/@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf?inline'),
    bold: () => import('../../../node_modules/@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf?inline'),
    heavy: () => import('../../../node_modules/@expo-google-fonts/inter/900Black/Inter_900Black.ttf?inline'),
  },
  courier: {
    regular: () => import('../../../node_modules/@expo-google-fonts/courier-prime/400Regular/CourierPrime_400Regular.ttf?inline'),
    bold: () => import('../../../node_modules/@expo-google-fonts/courier-prime/700Bold/CourierPrime_700Bold.ttf?inline'),
  },
  garamond: {
    regular: () => import('../../../node_modules/@expo-google-fonts/eb-garamond/400Regular/EBGaramond_400Regular.ttf?inline'),
    bold: () => import('../../../node_modules/@expo-google-fonts/eb-garamond/700Bold/EBGaramond_700Bold.ttf?inline'),
  },
  cinzel: {
    regular: () => import('../../../node_modules/@expo-google-fonts/cinzel/400Regular/Cinzel_400Regular.ttf?inline'),
    bold: () => import('../../../node_modules/@expo-google-fonts/cinzel/700Bold/Cinzel_700Bold.ttf?inline'),
    heavy: () => import('../../../node_modules/@expo-google-fonts/cinzel/900Black/Cinzel_900Black.ttf?inline'),
  },
  oswald: {
    light: () => import('../../../node_modules/@expo-google-fonts/oswald/300Light/Oswald_300Light.ttf?inline'),
    regular: () => import('../../../node_modules/@expo-google-fonts/oswald/400Regular/Oswald_400Regular.ttf?inline'),
    bold: () => import('../../../node_modules/@expo-google-fonts/oswald/700Bold/Oswald_700Bold.ttf?inline'),
  },
};

const loaded = new Map<string, Promise<Font>>();

export function markFont(font: MarkFont, weight: MarkWeight): Promise<Font> {
  const key = `${font} ${weight}`;
  let found = loaded.get(key);
  if (!found) {
    const file = files[font][weight] ?? files[font].regular!;
    found = file().then(({ default: address }) => fontkit.create(decode(address)));
    loaded.set(key, found);
  }
  return found;
}
