import fx from '../../../../seed/fixtures/parity/stages.json';
import { Corpus, normalisePhrase, suggestStage } from '../stageSuggest';

const cat = fx.catalog as { cols: string[]; rows: any[][]; topics: string[] };
const c = Object.fromEntries(cat.cols.map((k, i) => [k, i]));
const corpus = new Corpus(
  cat.rows.map((r) => ({ id: r[c.id], title: r[c.title], year: r[c.year], copies: r[c.copies], topics: (r[c.topics] as number[]).map((i) => cat.topics[i]) })),
  fx.topicRows as any[]
);

describe('stage suggestions: parity with roadmaps/suggest.py', () => {
  const cases = fx.cases as any[];
  it('has the fixture cases', () => expect(cases.length).toBeGreaterThanOrEqual(50));
  it.each(cases.map((x, i) => [i, x.title, x.year]))('case %i: %s (%i)', (i) => {
    const x = cases[i as number];
    const topics = corpus.resolveTopics(x.title);
    expect(topics).toEqual(x.topics);
    const res = suggestStage({ title: x.title, description: '' }, corpus, x.year, topics);
    expect(res.suggested).toEqual(x.suggested);
    expect(res.coverage).toBe(x.coverage);
    expect(res.candidates.map((k) => [k.id, k.score])).toEqual(x.candidates);
  });
});

it('normalisePhrase folds plurals and symbols like the server', () => {
  expect(normalisePhrase('C++ & Databases, SQL!')).toBe('cpp and database sql');
  expect(normalisePhrase('Libraries and Categories')).toBe('library and category');
});
