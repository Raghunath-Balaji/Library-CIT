import { cleanup, fireEvent, waitFor } from '@testing-library/react-native';
import { ADMIN, doc, renderAt } from './__fixtures__/testkit';

// The deployed free app (Hosting or APK): no admin tool on this device, so server-backed actions are hidden.
jest.mock('../adminServer', () => ({
  ...jest.requireActual('../adminServer'),
  adminServerAvailable: () => false
}));
jest.mock('../../../../config/firebase', () => ({ db: {}, auth: {} }));
jest.mock('firebase/firestore', () => ({}));
const mockRepo = { listPage: jest.fn(), getDoc: jest.fn(), saveDraft: jest.fn() };
jest.mock('../../../../services/cms/cmsRepository', () => ({
  cmsRepository: {
    listPage: (...a: unknown[]) => mockRepo.listPage(...a),
    getDoc: (...a: unknown[]) => mockRepo.getDoc(...a),
    saveDraft: (...a: unknown[]) => mockRepo.saveDraft(...a),
    allIds: async () => []
  }
}));
jest.mock('../../../../services/cms/cmsApi', () => ({ cmsApi: { publish: jest.fn(), unpublish: jest.fn(), approve: jest.fn(), packStatus: jest.fn().mockRejectedValue(new Error('x')) } }));

beforeEach(() => {
  jest.clearAllMocks();
  mockRepo.listPage.mockResolvedValue({ items: [doc('a'), doc('p', { status: 'published' })], next: null });
  mockRepo.getDoc.mockResolvedValue(doc('a'));
});
afterEach(() => cleanup());

describe('CMS in the deployed free app', () => {
  it('list: drafts can be edited, publish and unpublish are hidden, the note is shown', async () => {
    const ui = await renderAt({ name: 'list', params: { type: 'article' } }, ADMIN);
    expect(await ui.findByText('Doc a')).toBeTruthy();
    expect(ui.getByTestId('admin-tool-note')).toBeTruthy();
    expect(ui.getByTestId('edit-a')).toBeTruthy();
    expect(ui.queryByTestId('publish-a')).toBeNull();
    expect(ui.queryByTestId('unpublish-p')).toBeNull();
  });

  it('editor: Save draft stays, Validate on server and Publish are hidden', async () => {
    const ui = await renderAt({ name: 'editor', params: { type: 'article', id: 'a' } }, ADMIN);
    await waitFor(() => expect(ui.getByTestId('act-save')).toBeTruthy());
    expect(ui.queryByTestId('act-validate')).toBeNull();
    expect(ui.queryByTestId('act-publish')).toBeNull();
    expect(ui.queryByTestId('act-unpublish')).toBeNull();
  });
});

describe('Team screen in the deployed free app', () => {
  it('shows how to set roles from the library computer instead of the form; clubs stay reachable', async () => {
    const ui = await renderAt({ name: 'team' }, ADMIN);
    expect(await ui.findByTestId('team-owner-note')).toBeTruthy();
    expect(ui.getByText(/set_role\.py --email/)).toBeTruthy();
    expect(ui.queryByTestId('team-email')).toBeNull();
    expect(ui.queryByTestId('team-submit')).toBeNull();
    expect(ui.getByTestId('team-clubs')).toBeTruthy();
  });
});
