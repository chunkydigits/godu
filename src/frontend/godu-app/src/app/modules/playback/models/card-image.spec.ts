import { describe, expect, it } from 'vitest';
import { environment } from '../../../../environments/environment';
import { isCardImageId, resolveCardImageSrc } from './card-image';

describe('card image helpers', () => {
  it('accepts uploaded image ids', () => {
    expect(isCardImageId('img_01TESTIMAGEID000000000000')).toBe(true);
    expect(isCardImageId('../secret')).toBe(false);
  });

  it('prefixes a relative API image path', () => {
    expect(resolveCardImageSrc('/api/images/img_01TESTIMAGEID000000000000')).toBe(
      `${environment.apiBaseUrl}/api/images/img_01TESTIMAGEID000000000000`,
    );
  });

  it('builds a URL from an image id when the path is missing', () => {
    expect(resolveCardImageSrc(null, 'img_01TESTIMAGEID000000000000')).toBe(
      `${environment.apiBaseUrl}/api/images/img_01TESTIMAGEID000000000000`,
    );
  });
});
