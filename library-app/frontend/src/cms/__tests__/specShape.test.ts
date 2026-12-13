import fs from 'fs';
import path from 'path';
import { describeSpecs } from '../specs';
import { PARKED_SETTINGS } from '../specs/settings';
import { isFull } from '../../config/edition';

const FILE = path.resolve(__dirname, '../../../../seed/fixtures/cms-spec-shape.json');

describe('spec shape file (keeps the python mirror in step)', () => {
  it('matches seed/fixtures/cms-spec-shape.json', () => {
    const shape = JSON.parse(JSON.stringify(describeSpecs()));
    if (process.env.UPDATE_SPEC_SHAPE === '1' && isFull()) fs.writeFileSync(FILE, JSON.stringify(shape, null, 1) + '\n');
    const committed = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    if (!isFull()) committed.settings.fields = committed.settings.fields.filter((f: { key: string }) => !PARKED_SETTINGS.includes(f.key)); // the file is the full edition's shape
    expect({ hint: 'run UPDATE_SPEC_SHAPE=1 npx jest src/cms/__tests__/specShape.test.ts, commit, re-run pytest', shape }).toEqual({
      hint: 'run UPDATE_SPEC_SHAPE=1 npx jest src/cms/__tests__/specShape.test.ts, commit, re-run pytest',
      shape: committed
    });
  });
});
