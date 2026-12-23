/** The usual stages of making a film, for its Status box. You can write your own instead. */
export const filmStatuses = ['Idea', 'Writing', 'Rewriting', 'Pre-production', 'Filming', 'Editing', 'Finished'];

/** Offered as you type someone's job. */
export const crewRoles = [
  'Director', 'Producer', 'Writer', '1st AD', 'Director of Photography', 'Camera Operator', '1st AC', 'Gaffer',
  'Sound Recordist', 'Boom Operator', 'Production Designer', 'Costume', 'Hair and Makeup', 'Script Supervisor',
  'Editor', 'Sound Designer', 'Composer', 'Runner',
];

export interface CrewMember {
  id: string;
  role: string;
  name: string;
  /** A phone number or an email, or anything else. */
  contact: string;
}

/** What you've written about the film itself. Anything you leave blank stays blank. */
export interface FilmDetails {
  /** The names of its picture, and of a small copy for the first screen. */
  picture: string | null;
  smallPicture: string | null;
  logline: string;
  synopsis: string;
  description: string;
  notes: string;
  genre: string;
  /** In your own words, such as "10 minutes". */
  length: string;
  /** Written as 2026-12-31. */
  deadline: string;
  status: string;
  crew: CrewMember[];
}

export const emptyDetails: FilmDetails = {
  picture: null,
  smallPicture: null,
  logline: '',
  synopsis: '',
  description: '',
  notes: '',
  genre: '',
  length: '',
  deadline: '',
  status: '',
  crew: [],
};

export const hasDetails = (details: FilmDetails): boolean =>
  Object.values(details).some((value) => (Array.isArray(value) ? value.length > 0 : Boolean(value)));
