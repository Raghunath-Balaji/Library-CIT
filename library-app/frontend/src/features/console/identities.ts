import { SEEDED_ACCOUNTS } from '../../services/devAccounts';

export interface ConsoleIdentity {
  key: string;
  label: string;
  email: string;
  password: string;
}

const find = (email: string) => SEEDED_ACCOUNTS.find((a) => a.profile.email === email)!;
const mk = (key: string, label: string, email: string): ConsoleIdentity => ({ key, label, email, password: find(email).password });

/** The seeded emulator accounts (single source: services/devAccounts.ts, created by `npm run seed:samples`). */
export const CONSOLE_IDENTITIES: ConsoleIdentity[] = [
  mk('student', 'Student (Raghu)', 'raghu@college.edu'),
  mk('student2', 'Second student (Ananya)', 'ananya@college.edu'),
  mk('admin', 'Admin (librarian)', 'librarian@college.edu'),
  mk('editor', 'Editor', 'editor@college.edu'),
  mk('club_owner', 'Club owner (Tech Circle)', 'club@college.edu')
];
