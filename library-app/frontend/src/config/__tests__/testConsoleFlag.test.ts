import { resolveTestConsole } from '../testConsoleFlag';

describe('resolveTestConsole', () => {
  it.each(['development', 'preview'] as const)('enabled in %s with __DEV__', (appEnv) => {
    expect(resolveTestConsole({ flag: 'true', appEnv, isDev: true }).enabled).toBe(true);
  });
  it('disabled with an error in production', () => {
    const r = resolveTestConsole({ flag: 'true', appEnv: 'production', isDev: true });
    expect(r.enabled).toBe(false);
    expect(r.error).toBeTruthy();
  });
  it('disabled with an error when not __DEV__ (release)', () => {
    const r = resolveTestConsole({ flag: 'true', appEnv: 'development', isDev: false });
    expect(r.enabled).toBe(false);
    expect(r.error).toBeTruthy();
  });
  it.each(['TRUE', '1', '', undefined, 'false', ' true'])('flag %p -> disabled, no error', (flag) => {
    const r = resolveTestConsole({ flag: flag as string | undefined, appEnv: 'development', isDev: true });
    expect(r.enabled).toBe(false);
    expect(r.error).toBeUndefined();
  });
});
