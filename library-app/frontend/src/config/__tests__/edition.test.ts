import { parseEdition } from '../edition';
import { assertSafeBuild, parseEdition as configParse } from '../../../app.config';

const env = (o: Record<string, string>) => o as unknown as NodeJS.ProcessEnv;

describe('parseEdition', () => {
  it('defaults to free', () => {
    expect(parseEdition(undefined)).toEqual({ edition: 'free' });
    expect(parseEdition('')).toEqual({ edition: 'free' });
  });
  it('accepts free and full', () => {
    expect(parseEdition('free').edition).toBe('free');
    expect(parseEdition('full').edition).toBe('full');
  });
  it('unknown value is free with an error message', () => {
    const r = parseEdition('Full ');
    expect(r.edition).toBe('free');
    expect(r.error).toMatch(/Unknown/);
  });
  it('app.config mirror matches the runtime parser', () => {
    for (const v of [undefined, '', 'free', 'full', 'FULL', 'paid']) expect(configParse(v)).toBe(parseEdition(v).edition);
  });
});

describe('build guard for the full edition', () => {
  it('refuses production + full', () => {
    expect(() => assertSafeBuild(env({ EXPO_PUBLIC_APP_ENV: 'production', EXPO_PUBLIC_EDITION: 'full' }))).toThrow(/ALLOW_FULL_EDITION/);
    expect(() => assertSafeBuild(env({ EXPO_PUBLIC_EDITION: 'full' }))).toThrow(/ALLOW_FULL_EDITION/);
  });
  it('allows production + full only with the explicit override', () => {
    expect(() => assertSafeBuild(env({ EXPO_PUBLIC_APP_ENV: 'production', EXPO_PUBLIC_EDITION: 'full', ALLOW_FULL_EDITION: 'true' }))).not.toThrow();
  });
  it('allows production + free and development + full', () => {
    expect(() => assertSafeBuild(env({ EXPO_PUBLIC_APP_ENV: 'production', EXPO_PUBLIC_EDITION: 'free' }))).not.toThrow();
    expect(() => assertSafeBuild(env({ EXPO_PUBLIC_APP_ENV: 'development', EXPO_PUBLIC_EDITION: 'full' }))).not.toThrow();
  });
});

describeEdition('free', 'runtime constant', () => {
  it('EDITION is free by default', () => {
    expect(require('../edition').EDITION).toBe('free');
  });
});
describeEdition('full', 'runtime constant', () => {
  it('EDITION is full when EXPO_PUBLIC_EDITION=full', () => {
    expect(require('../edition').EDITION).toBe('full');
  });
});
