/** What the Characters panel can show. */
export const castViews = { characters: 'Characters', map: 'Map', locations: 'Locations' } as const;
export type CastView = keyof typeof castViews;
