import { describe, expect, it } from 'vitest';
import { externalUrlLabel, isExternalUrl, normaliseExternalUrl } from './external-url';

describe('external url helpers', () => {
  it('adds https to a bare host', () => {
    expect(normaliseExternalUrl('example.com/guide')).toBe('https://example.com/guide');
  });

  it('keeps an absolute https URL', () => {
    expect(normaliseExternalUrl('https://godu.it/about')).toBe('https://godu.it/about');
  });

  it('rejects a non-http scheme', () => {
    expect(normaliseExternalUrl('javascript:alert(1)')).toBeNull();
    expect(isExternalUrl('javascript:alert(1)')).toBe(false);
  });

  it('treats a blank value as valid and empty', () => {
    expect(isExternalUrl('')).toBe(true);
    expect(normaliseExternalUrl('  ')).toBeNull();
  });

  it('labels a URL with its host', () => {
    expect(externalUrlLabel('https://www.example.com/guide')).toBe('example.com');
  });
});
