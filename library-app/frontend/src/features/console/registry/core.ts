import type { FeatureRow } from '../types';

/** Features that exist today. Hosts: student screens open from the student map, admin screens from the admin profile tab. */
export const CORE_ROWS: FeatureRow[] = [
  { id: 'explore-search', name: 'Explore and search', phase: 'V5', status: 'partial', host: 'student', target: 'explore:search',
    howToTry: 'Type a title, author, topic or call number. Not yet: ISBN, chapters, stages.' },
  { id: 'title-info', name: 'Title info', phase: 'V5', status: 'partial', host: 'student', target: 'explore:title',
    howToTry: 'Opens a sample title: summary, topics, chapters, copies. Coverage line shows what is missing.' },
  { id: 'notices', name: 'Notices', phase: 'V11', status: 'built', host: 'student', target: 'notices',
    howToTry: 'Run the morning job as admin, then sign in as the student to see due-soon and overdue notices.' },
  { id: 'dashboard', name: 'Dashboard', phase: 'V10', status: 'partial', host: 'student', target: 'explore:dashboard',
    howToTry: 'Run the nightly job, then open it as a sample student: level, streak, badges, opt-in board.' },
  { id: 'renewals', name: 'Loans and renewals', phase: 'V11', status: 'built', host: 'student', target: 'collections',
    howToTry: 'Sign in as the first student, open My books and renew the active loan once; a second renew is refused.' },
  { id: 'shelf-tools', name: 'Shelf tools and audit', phase: 'V3', status: 'built', host: 'admin', target: 'admin:shelf-tools',
    howToTry: 'Admin: shelf setup (sections, bays) and the shelf audit scanner.' },
  { id: 'qr-labels', name: 'QR labels', phase: 'V2', status: 'built', host: 'admin', target: 'admin:labels',
    howToTry: 'Admin: pick copies and print the label sheet.' },
  { id: 'cms', name: 'Content and settings (CMS)', phase: 'V4', status: 'built', host: 'admin', target: 'admin:cms',
    howToTry: 'Admin: drafts, publish, bulk import, topics, settings, team, packs and rollback.' }
];
