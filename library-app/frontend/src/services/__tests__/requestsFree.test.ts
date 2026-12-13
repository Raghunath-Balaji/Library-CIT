jest.mock('firebase/firestore', () => ({}));
jest.mock('../../config/firebase', () => ({ db: {}, auth: {} }));
jest.mock('../catalogRepository', () => ({ loadCatalog: jest.fn() }));
import { dayNumber, normTitle, requestIdFor } from '../requestsFree';

describe('request ids', () => {
  it('normalises like the server (lowercase, non-alphanumerics collapse)', () => {
    expect(normTitle('  Rust:  in ACTION!! ')).toBe('rust in action');
    expect(normTitle('C++ (2nd ed.)')).toBe('c 2nd ed');
  });
  it('is stable across spelling noise and matches the rules id pattern', () => {
    expect(requestIdFor('Rust in Action')).toBe(requestIdFor('  rust IN action! '));
    expect(requestIdFor('Rust in Action')).not.toBe(requestIdFor('Rust in Action 2'));
    for (const t of ['Rust in Action', 'x'.repeat(120) + ' y', 'A: B / C?']) expect(requestIdFor(t)).toMatch(/^[a-z0-9-]{1,100}$/);
  });
  it('day number is the UTC day', () => {
    expect(dayNumber(Date.UTC(2026, 11, 12, 23, 59, 59))).toBe(dayNumber(Date.UTC(2026, 11, 12, 0, 0, 0)));
    expect(dayNumber(Date.UTC(2026, 11, 13))).toBe(dayNumber(Date.UTC(2026, 11, 12)) + 1);
  });
});
