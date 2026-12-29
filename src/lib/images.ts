import type { CoverTheme } from '../../shared/types.ts';

export const APP_IMAGES = {
  authHero: '/src/assets/images/auth_hero_travel_1798527893067.jpg',
  goa: '/src/assets/images/dest_goa_beach_1798527893194.jpg',
  manali: '/src/assets/images/dest_mountain_manali_1798527895078.jpg',
  jaipur: '/src/assets/images/dest_jaipur_heritage_1798527895452.jpg',
  kerala: '/src/assets/images/dest_kerala_backwaters_1798527895536.jpg',
  planner: '/src/assets/images/planner_hero_map_1798527894644.jpg',
} as const;

export const COVER_THEME_OPTIONS: Array<{
  id: CoverTheme;
  label: string;
  image: string;
  fallbackGradient: string;
}> = [
  {
    id: 'goa',
    label: 'Coastal Beach',
    image: APP_IMAGES.goa,
    fallbackGradient: 'from-[#0E7490] via-[#0F766E] to-[#1C1917]',
  },
  {
    id: 'manali',
    label: 'Mountain Valley',
    image: APP_IMAGES.manali,
    fallbackGradient: 'from-[#0E7490] via-[#475569] to-[#1C1917]',
  },
  {
    id: 'jaipur',
    label: 'Heritage City',
    image: APP_IMAGES.jaipur,
    fallbackGradient: 'from-[#C2410C] via-[#9A3412] to-[#1C1917]',
  },
  {
    id: 'kerala',
    label: 'Backwaters',
    image: APP_IMAGES.kerala,
    fallbackGradient: 'from-[#0F766E] via-[#115E59] to-[#1C1917]',
  },
];

export function getCoverImage(theme: CoverTheme): string {
  switch (theme) {
    case 'manali':
      return APP_IMAGES.manali;
    case 'jaipur':
      return APP_IMAGES.jaipur;
    case 'kerala':
      return APP_IMAGES.kerala;
    case 'planner':
      return APP_IMAGES.planner;
    case 'goa':
    default:
      return APP_IMAGES.goa;
  }
}

export function getCoverGradient(theme: CoverTheme): string {
  const found = COVER_THEME_OPTIONS.find((t) => t.id === theme);
  return found?.fallbackGradient ?? 'from-[#0F766E] to-[#1C1917]';
}
