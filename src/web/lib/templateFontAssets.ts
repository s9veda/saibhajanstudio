import type { FontFamilyDefinition } from 'expo-font';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { Inter_800ExtraBold } from '@expo-google-fonts/inter/800ExtraBold';
import { Montserrat_400Regular } from '@expo-google-fonts/montserrat/400Regular';
import { Montserrat_600SemiBold } from '@expo-google-fonts/montserrat/600SemiBold';
import { Montserrat_700Bold } from '@expo-google-fonts/montserrat/700Bold';
import { Poppins_400Regular } from '@expo-google-fonts/poppins/400Regular';
import { Poppins_600SemiBold } from '@expo-google-fonts/poppins/600SemiBold';
import { Poppins_700Bold } from '@expo-google-fonts/poppins/700Bold';
import { Lato_400Regular } from '@expo-google-fonts/lato/400Regular';
import { Lato_700Bold } from '@expo-google-fonts/lato/700Bold';
import { Roboto_400Regular } from '@expo-google-fonts/roboto/400Regular';
import { Roboto_600SemiBold } from '@expo-google-fonts/roboto/600SemiBold';
import { Roboto_700Bold } from '@expo-google-fonts/roboto/700Bold';
import { PlayfairDisplay_400Regular } from '@expo-google-fonts/playfair-display/400Regular';
import { PlayfairDisplay_600SemiBold } from '@expo-google-fonts/playfair-display/600SemiBold';
import { PlayfairDisplay_700Bold } from '@expo-google-fonts/playfair-display/700Bold';
import { Lora_400Regular } from '@expo-google-fonts/lora/400Regular';
import { Lora_600SemiBold } from '@expo-google-fonts/lora/600SemiBold';
import { Lora_700Bold } from '@expo-google-fonts/lora/700Bold';
import { Merriweather_400Regular } from '@expo-google-fonts/merriweather/400Regular';
import { Merriweather_600SemiBold } from '@expo-google-fonts/merriweather/600SemiBold';
import { Merriweather_700Bold } from '@expo-google-fonts/merriweather/700Bold';
import { Oswald_400Regular } from '@expo-google-fonts/oswald/400Regular';
import { Oswald_600SemiBold } from '@expo-google-fonts/oswald/600SemiBold';
import { Oswald_700Bold } from '@expo-google-fonts/oswald/700Bold';
import { BebasNeue_400Regular } from '@expo-google-fonts/bebas-neue/400Regular';
import { Pacifico_400Regular } from '@expo-google-fonts/pacifico/400Regular';
import { DancingScript_400Regular } from '@expo-google-fonts/dancing-script/400Regular';
import { DancingScript_600SemiBold } from '@expo-google-fonts/dancing-script/600SemiBold';
import { DancingScript_700Bold } from '@expo-google-fonts/dancing-script/700Bold';

/**
 * App and template fonts loaded in one useFonts call. Each family groups its
 * faces under one family name so fontWeight selects the matching face on iOS,
 * Android, and web.
 */
export const APP_FONT_DEFINITIONS: FontFamilyDefinition[] = [
  {
    fontFamily: 'Inter',
    fontDefinitions: [
      { path: Inter_400Regular, weight: '400' },
      { path: Inter_500Medium, weight: '500' },
      { path: Inter_600SemiBold, weight: '600' },
      { path: Inter_700Bold, weight: '700' },
      { path: Inter_800ExtraBold, weight: '800' },
    ],
  },
  {
    fontFamily: 'Lato',
    fontDefinitions: [
      { path: Lato_400Regular, weight: '400' },
      { path: Lato_700Bold, weight: '700' },
    ],
  },
  {
    fontFamily: 'Montserrat',
    fontDefinitions: [
      { path: Montserrat_400Regular, weight: '400' },
      { path: Montserrat_600SemiBold, weight: '600' },
      { path: Montserrat_700Bold, weight: '700' },
    ],
  },
  {
    fontFamily: 'Poppins',
    fontDefinitions: [
      { path: Poppins_400Regular, weight: '400' },
      { path: Poppins_600SemiBold, weight: '600' },
      { path: Poppins_700Bold, weight: '700' },
    ],
  },
  {
    fontFamily: 'Roboto',
    fontDefinitions: [
      { path: Roboto_400Regular, weight: '400' },
      { path: Roboto_600SemiBold, weight: '600' },
      { path: Roboto_700Bold, weight: '700' },
    ],
  },
  {
    fontFamily: 'Playfair Display',
    fontDefinitions: [
      { path: PlayfairDisplay_400Regular, weight: '400' },
      { path: PlayfairDisplay_600SemiBold, weight: '600' },
      { path: PlayfairDisplay_700Bold, weight: '700' },
    ],
  },
  {
    fontFamily: 'Lora',
    fontDefinitions: [
      { path: Lora_400Regular, weight: '400' },
      { path: Lora_600SemiBold, weight: '600' },
      { path: Lora_700Bold, weight: '700' },
    ],
  },
  {
    fontFamily: 'Merriweather',
    fontDefinitions: [
      { path: Merriweather_400Regular, weight: '400' },
      { path: Merriweather_600SemiBold, weight: '600' },
      { path: Merriweather_700Bold, weight: '700' },
    ],
  },
  {
    fontFamily: 'Oswald',
    fontDefinitions: [
      { path: Oswald_400Regular, weight: '400' },
      { path: Oswald_600SemiBold, weight: '600' },
      { path: Oswald_700Bold, weight: '700' },
    ],
  },
  {
    fontFamily: 'Bebas Neue',
    fontDefinitions: [
      { path: BebasNeue_400Regular, weight: '400' },
    ],
  },
  {
    fontFamily: 'Pacifico',
    fontDefinitions: [
      { path: Pacifico_400Regular, weight: '400' },
    ],
  },
  {
    fontFamily: 'Dancing Script',
    fontDefinitions: [
      { path: DancingScript_400Regular, weight: '400' },
      { path: DancingScript_600SemiBold, weight: '600' },
      { path: DancingScript_700Bold, weight: '700' },
    ],
  },
];
