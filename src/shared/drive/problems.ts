import { productName } from '../../../package.json';

/** What can go wrong with Google Drive as a whole, and how it's said. */
const messages = {
  offline: 'You’re offline, or Google can’t be reached. Everything’s saved here, and it goes to Google Drive once you’re connected.',
  'sign-in': 'Google would like you to sign in again. Everything’s saved here meanwhile.',
  'no-permission': `${productName} wasn’t given permission to use Google Drive. Sign in again, and tick the box for Google Drive on Google’s page.`,
  full: 'Your Google Drive is full, so your changes can’t go there. Everything’s still saved here.',
  busy: `Google Drive is busy. ${productName} tries again by itself.`,
  'not-set-up': `Google Drive isn’t switched on for this copy of ${productName}. GOOGLE-SETUP.md has a step for it.`,
  'not-allowed': 'Your school or work doesn’t let apps use its Google Drive. A Google account of your own will work.',
  gone: 'That file isn’t in Google Drive any more.',
  damaged: 'It didn’t arrive in one piece. It’s tried again by itself.',
  failed: 'Google Drive couldn’t do that.',
};

export type DriveProblem = keyof typeof messages;

/** You closed Google's page, pressed Cancel, or said no. That isn't a problem, so nothing's said about it. */
export class ChangedMind extends Error {}

export const signInFailed = 'Google couldn’t finish signing you in. Try once more, and if it happens again, wait a little while.';

export class DriveError extends Error {
  constructor(
    readonly kind: DriveProblem,
    message: string = messages[kind],
  ) {
    super(message);
  }
}

/** The reasons Google gives, and what each one means here. */
const reasons: Record<string, DriveProblem> = {
  storageQuotaExceeded: 'full',
  userRateLimitExceeded: 'busy',
  rateLimitExceeded: 'busy',
  dailyLimitExceeded: 'busy',
  quotaExceeded: 'busy',
  accessNotConfigured: 'not-set-up',
  SERVICE_DISABLED: 'not-set-up',
  domainPolicy: 'not-allowed',
  insufficientPermissions: 'no-permission',
  ACCESS_TOKEN_SCOPE_INSUFFICIENT: 'no-permission',
  appNotAuthorizedToFile: 'gone',
};

interface Refusal {
  error?: { message?: string; errors?: { reason?: string }[]; details?: { reason?: string }[] };
}

/** Works out what one of Google's refusals means. */
export async function problemFrom(answer: Response): Promise<DriveError> {
  const { error } = (await answer.json().catch(() => ({}))) as Refusal;
  const said = [...(error?.details ?? []), ...(error?.errors ?? [])].map(({ reason }) => reason ?? '');
  const known = said.map((reason) => reasons[reason]).find(Boolean);
  if (known) return new DriveError(known);
  if (answer.status === 401) return new DriveError('sign-in');
  if (answer.status === 404) return new DriveError('gone');
  if (answer.status === 429 || answer.status >= 500) return new DriveError('busy');
  return new DriveError('failed', `Google Drive couldn’t do that (${error?.message ?? answer.status}).`);
}
