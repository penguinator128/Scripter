/** Everything the Stats panel can show, in order. The ones you've switched off are kept by these names. */
export const statGroups = {
  goals: { name: 'Goals' },
  writing: { name: 'Your writing' },
  length: {
    name: 'Length',
    stats: { 'length-pages': 'Pages', 'length-time': 'Running time', 'length-words': 'Words', 'length-shots': 'Shots' },
  },
  scenes: {
    name: 'Scenes',
    stats: {
      'scenes-count': 'How many',
      'scenes-average': 'Average length',
      'scenes-quiet': 'Without dialogue',
      'scenes-longest': 'Longest',
      'scenes-shortest': 'Shortest',
      'scenes-settings': 'Inside and outside',
      'scenes-times': 'Times of day',
    },
  },
  dialogue: {
    name: 'Dialogue',
    stats: {
      'dialogue-share': 'Dialogue and action',
      'dialogue-speeches': 'Speeches',
      'dialogue-average': 'Average speech',
      'dialogue-voiceover': 'Voiceover',
      'dialogue-longest': 'Longest speech',
    },
  },
  characters: { name: 'Characters' },
  locations: { name: 'Locations' },
} as const;

export type StatGroup = keyof typeof statGroups;
export type StatName = { [Group in StatGroup]: (typeof statGroups)[Group] extends { stats: infer Stats } ? keyof Stats : Group }[StatGroup];

/** Every stat in a group. A group that's just one thing goes by its own name. */
export function statsIn(group: StatGroup): [StatName, string][] {
  const { name, ...rest } = statGroups[group];
  return 'stats' in rest ? (Object.entries(rest.stats) as [StatName, string][]) : [[group as StatName, name]];
}

export const statNames = (Object.keys(statGroups) as StatGroup[]).flatMap((group) => statsIn(group).map(([name]) => name));
