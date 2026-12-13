import type { FeatureRow } from '../types';

/** Features that exist only in the full edition. In the free edition these rows read `parked` (see FUTURE.md). */
export const PARKED_ROWS: FeatureRow[] = [
  { id: 'push-reminders', name: 'Push reminders', phase: 'Parked', status: 'built', parkedInFree: true,
    howToTry: 'Sign in on a device, allow notifications in Settings, run the morning job. Needs Expo push and the cloud scheduler.' },
  { id: 'email-reminders', name: 'Email reminders', phase: 'Parked', status: 'built', parkedInFree: true,
    // audit:allow label text for the parked-feature row
    howToTry: 'Turn on email reminders in Settings and run the morning job. Needs the Brevo sender.' },
  { id: 'leaderboard', name: 'Monthly leaderboard', phase: 'Parked', status: 'built', parkedInFree: true,
    howToTry: 'Opt in on the Dashboard and run the nightly job. Needs a server job that reads every student.' },
  { id: 'tech-weekly-drafts', name: 'Tech Weekly candidate drafts', phase: 'Parked', status: 'built', parkedInFree: true,
    howToTry: 'Use Draft this week in the Tech Weekly editor. Needs the weekly job and the note writer.' },
  { id: 'search-miss-insights', name: 'Search-miss insights', phase: 'Parked', status: 'built', parkedInFree: true,
    howToTry: 'Search for something the catalog lacks and look at the insights list. Needs the cloud API.' }
];
