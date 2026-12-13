import { ApiError } from '../apiClient';
import { renewMessage } from '../loanRenewal';
import { RenewError } from '../../utils/renewal';

jest.mock('../../config/firebase', () => ({ db: {}, auth: {} }));
jest.mock('firebase/firestore', () => ({ doc: jest.fn(), runTransaction: jest.fn(), serverTimestamp: jest.fn(), Timestamp: { fromMillis: jest.fn() } }));

it('maps server codes to student-readable text', () => {
  expect(renewMessage(new ApiError(409, 'already_renewed'))).toMatch(/already renewed/);
  expect(renewMessage(new ApiError(409, 'overdue'))).toMatch(/Overdue/);
  expect(renewMessage(new ApiError(500, 'weird'))).toMatch(/Try again/);
  expect(renewMessage(new Error('x'))).toMatch(/reach the server/);
});

it('maps on-device renewal errors, including the ask-the-desk case', () => {
  expect(renewMessage(new RenewError('already_renewed'))).toMatch(/already renewed/);
  expect(renewMessage(new RenewError('requested_by_other'))).toMatch(/Another student/);
  expect(renewMessage(new RenewError('ask_desk'))).toMatch(/desk/);
});
