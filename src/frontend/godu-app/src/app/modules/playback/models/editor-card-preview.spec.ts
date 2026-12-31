import { describe, expect, it } from 'vitest';
import { buildEditorCardPreview } from './editor-card-preview';

describe('buildEditorCardPreview', () => {
  it('builds a live colour card from the selected entry', () => {
    const preview = buildEditorCardPreview(
      [
        {
          kind: 'card',
          durationSeconds: 90,
          title: 'Hold',
          description: 'Stay tall',
          backgroundColor: '#112233',
          textColor: '#ffffff',
        },
      ],
      0,
    );

    expect(preview?.upNext).toBe(false);
    expect(preview?.remainingSeconds).toBe(90);
    expect(preview?.card).toMatchObject({
      kind: 'card',
      title: 'Hold',
      description: 'Stay tall',
      backgroundColor: '#112233',
      textColor: '#FFFFFF',
      durationSeconds: 90,
    });
  });

  it('keeps a card image on the preview card', () => {
    const preview = buildEditorCardPreview(
      [
        {
          kind: 'card',
          durationSeconds: 20,
          imageId: 'img_01TESTIMAGEID000000000000',
          imageUrl: '/api/images/img_01TESTIMAGEID000000000000',
        },
      ],
      0,
    );

    expect(preview?.card?.imageId).toBe('img_01TESTIMAGEID000000000000');
    expect(preview?.card?.imageUrl).toBe('/api/images/img_01TESTIMAGEID000000000000');
  });

  it('shows the next card as up next when a gap is selected', () => {
    const preview = buildEditorCardPreview(
      [
        { kind: 'gap', durationSeconds: 10, message: 'Breathe' },
        { kind: 'card', durationSeconds: 30, title: 'Next hold', backgroundColor: '#02c998' },
      ],
      0,
    );

    expect(preview?.upNext).toBe(true);
    expect(preview?.gapMessage).toBe('Breathe');
    expect(preview?.gapSeconds).toBe(10);
    expect(preview?.remainingSeconds).toBeNull();
    expect(preview?.card?.title).toBe('Next hold');
  });

  it('uses Godu colours unless the card overrides them', () => {
    const inherited = buildEditorCardPreview(
      [{ kind: 'card', durationSeconds: 20, title: 'Hold', overrideColours: false }],
      0,
      { backgroundColor: '#112233', textColor: '#ffffff' },
    );
    expect(inherited?.card?.backgroundColor).toBe('#112233');
    expect(inherited?.card?.textColor).toBe('#FFFFFF');

    const overridden = buildEditorCardPreview(
      [
        {
          kind: 'card',
          durationSeconds: 20,
          title: 'Hold',
          overrideColours: true,
          backgroundColor: '#445566',
          textColor: '#eeeeee',
        },
      ],
      0,
      { backgroundColor: '#112233', textColor: '#ffffff' },
    );
    expect(overridden?.card?.backgroundColor).toBe('#445566');
    expect(overridden?.card?.textColor).toBe('#EEEEEE');
  });

  it('previews an untimed card without a countdown', () => {
    const preview = buildEditorCardPreview(
      [{ kind: 'card', durationSeconds: null, title: 'Read this', autoAdvance: false }],
      0,
    );

    expect(preview?.remainingSeconds).toBeNull();
    expect(preview?.card?.durationSeconds).toBeNull();
    expect(preview?.card?.autoAdvance).toBe(false);
  });

  it('does not preview a video step', () => {
    expect(
      buildEditorCardPreview([{ kind: 'step', title: 'Squat', startSeconds: 0, endSeconds: 5 }], 0),
    ).toBeNull();
  });
});
