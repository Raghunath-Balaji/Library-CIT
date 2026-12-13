import mockFx from '../../../../seed/fixtures/parity/stages.json';
import { adminGet, clearFirestore, createUser, signInAs } from '../../../tests/support/emulatorAuth';

const cat = mockFx.catalog as { cols: string[]; rows: any[][]; topics: string[] };
const col = Object.fromEntries(cat.cols.map((k, i) => [k, i]));
const mockTitles = cat.rows.map((r) => ({
  id: r[col.id], title: r[col.title], authors: [r[col.authors]], year: r[col.year] ?? undefined, copies: r[col.copies], issuable: r[col.issuable],
  departments: ['Computer Science'], hasContent: false, acc0: 0, section: '', topics: (r[col.topics] as number[]).map((i) => cat.topics[i])
}));
jest.mock('../catalogRepository', () => ({
  loadCatalog: async () => ({ titles: mockTitles, getTitle: (id: string) => mockTitles.find((t) => t.id === id), availDeptOf: () => 'cse' })
}));
jest.mock('../contentRepository', () => ({ getTopicRows: async () => mockFx.topicRows }));

import { addCustomStage, getProgress, loadRoadmaps, resetRoadmapsForTests } from '../roadmapRepository';

const pack = { schema: 1, rows: [{ id: 'rm1', title: 'Roadmap', stages: [{ id: 's1', title: 'Start' }] }] };

// Free edition: the device computes the suggestions and writes the student's private progress document itself.
(process.env.EXPO_PUBLIC_EDITION === 'full' ? describe.skip : describe)('custom stage on the device (emulator)', () => {
  beforeAll(async () => {
    await createUser('alice@college.edu');
  });
  beforeEach(async () => {
    await clearFirestore();
    resetRoadmapsForTests();
    await loadRoadmaps({ loadPack: async () => JSON.stringify(pack) });
  });

  it('suggests the same books as the server rule and stores the stage in the private doc', async () => {
    const { uid } = await signInAs('alice@college.edu');
    const year = new Date().getFullYear();
    const expected = (mockFx.cases as any[]).find((c) => c.title === 'Python basics' && c.year === year) ?? (mockFx.cases as any[]).find((c) => c.title === 'Python basics');
    const res = await addCustomStage('rm1', 'Python basics', 's1');
    expect(res.stage.topics).toEqual(expected.topics);
    if (expected.year === year) {
      expect(res.stage.suggestedTitleIds).toEqual(expected.suggested);
      expect(res.stage.coverage).toBe(expected.coverage);
    }
    expect(res.books.map((b) => b.id)).toEqual(res.stage.suggestedTitleIds);
    const stored = await adminGet(`users/${uid}/private`, 'roadmapProgress');
    expect(stored.roadmaps.rm1.custom).toHaveLength(1);
    expect(stored.roadmaps.rm1.custom[0].title).toBe('Python basics');
    expect((await getProgress('rm1')).custom.map((c) => c.title)).toEqual(['Python basics']);
  });

  it('a book nobody holds proposes a request; the 6th stage and bad input are refused', async () => {
    await signInAs('alice@college.edu');
    const none = await addCustomStage('rm1', 'Underwater basket weaving', null);
    expect(none.stage.coverage).toBe('none');
    expect(none.request).toMatchObject({ title: 'Underwater basket weaving', roadmapStageRef: `rm1/${none.stage.id}` });
    for (let i = 2; i <= 5; i++) await addCustomStage('rm1', `Topic number ${i}`, null);
    await expect(addCustomStage('rm1', 'One too many', null)).rejects.toMatchObject({ code: 'custom_stage_limit' });
    await expect(addCustomStage('rm1', 'x', null)).rejects.toMatchObject({ code: 'title_invalid' });
    await expect(addCustomStage('rm1', 'Fine title', 'nope')).rejects.toMatchObject({ code: 'after_stage_invalid' });
    await expect(addCustomStage('missing', 'Fine title', null)).rejects.toMatchObject({ code: 'roadmap_not_found' });
  });

  it('keeps stage progress written by setStageStatus when a custom stage is added', async () => {
    const { uid } = await signInAs('alice@college.edu');
    const { setStageStatus } = require('../roadmapRepository');
    await setStageStatus('rm1', 's1', 'done');
    await addCustomStage('rm1', 'Kubernetes', null);
    const stored = await adminGet(`users/${uid}/private`, 'roadmapProgress');
    expect(stored.roadmaps.rm1.progress).toEqual({ s1: 'done' });
    expect(stored.roadmaps.rm1.custom).toHaveLength(1);
  });
});
