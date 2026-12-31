import { describe, expect, it } from 'vitest';
import { CreateStepsItemRequest } from './api-steps-item.model';
import { buildGoduTransfer, parseGoduTransfer } from './godu-transfer';
import { VideoProvider } from './video-provider.enum';

describe('godu transfer', () => {
  it('copies the content and drops ids that belong to one environment', () => {
    const transfer = buildGoduTransfer(sampleRequest());
    const parsed = parseGoduTransfer(JSON.stringify(transfer));

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }
    expect(parsed.transfer).toMatchObject({
      title: 'Shoulder flow',
      description: 'From the video',
      slug: 'shoulder-flow',
      useVideoContent: true,
      video: {
        provider: VideoProvider.YouTube,
        externalVideoId: 'abcdefghijk',
        creatorExternalAccountId: 'UC123',
      },
    });
    expect(parsed.transfer.steps.map((step) => step.kind)).toEqual(['step', 'card']);
    expect(parsed.transfer.steps.every((step) => step.id == null)).toBe(true);
    expect(JSON.stringify(parsed.transfer)).not.toContain('steps_dev');
    expect(JSON.stringify(parsed.transfer)).not.toContain('usr_dev');
  });

  it('imports a saved steps item and keeps chapter steps', () => {
    const parsed = parseGoduTransfer(
      JSON.stringify({
        id: 'steps_dev',
        createdByUserId: 'usr_dev',
        title: 'Loaf',
        description: 'Written recipe\n\n00:00 Mix',
        slug: 'loaf',
        video: {
          provider: 'youtube',
          externalVideoId: 'abcdefghijk',
          sourceUrl: 'https://www.youtube.com/watch?v=abcdefghijk',
          creatorUsername: 'baker',
          durationSeconds: 90,
        },
        steps: [
          { id: 'step_a', order: 1, title: 'Mix', startSeconds: 0, endSeconds: 30 },
          { id: 'step_b', order: 2, kind: 'step', title: 'Bake', startSeconds: 30, endSeconds: 90 },
        ],
      }),
    );

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }
    expect(parsed.transfer.slug).toBe('loaf');
    expect(parsed.transfer.steps.map((step) => step.title)).toEqual(['Mix', 'Bake']);
    expect(parsed.transfer.steps.every((step) => step.id == null)).toBe(true);
  });

  it('imports a cards-only Godu without a video', () => {
    const parsed = parseGoduTransfer(
      JSON.stringify({
        format: 'godu-transfer',
        version: 1,
        title: 'Cards',
        useVideoContent: false,
        coverImageId: 'img_01COVERIMAGEID0000000000000',
        externalUrl: 'https://example.com/guide',
        steps: [{ kind: 'card', durationSeconds: 20, message: 'Breathe' }],
      }),
    );

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }
    expect(parsed.transfer.useVideoContent).toBe(false);
    expect(parsed.transfer.coverImageId).toBe('img_01COVERIMAGEID0000000000000');
    expect(parsed.transfer.externalUrl).toBe('https://example.com/guide');
    expect(parsed.transfer.video.provider).toBe(VideoProvider.None);
    expect(parsed.transfer.steps[0]).toMatchObject({
      kind: 'card',
      title: 'Breathe',
      message: 'Breathe',
    });
  });

  it('imports an untimed card', () => {
    const parsed = parseGoduTransfer(
      JSON.stringify({
        format: 'godu-transfer',
        version: 1,
        title: 'Cards',
        useVideoContent: false,
        steps: [{ kind: 'card', durationSeconds: null, autoAdvance: false, message: 'Read' }],
      }),
    );

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }
    expect(parsed.transfer.steps[0]).toMatchObject({
      kind: 'card',
      durationSeconds: null,
      autoAdvance: false,
      message: 'Read',
    });
  });

  it('rejects JSON that is not a Godu', () => {
    expect(parseGoduTransfer('')).toEqual({ ok: false, error: 'Paste the Godu JSON first.' });
    expect(parseGoduTransfer('{')).toEqual({ ok: false, error: 'That is not valid JSON.' });
    expect(parseGoduTransfer('{"format":"other","title":"X","steps":[]}')).toEqual({
      ok: false,
      error: 'This JSON is not a Godu export.',
    });
    expect(parseGoduTransfer('{"title":"X"}')).toEqual({
      ok: false,
      error: 'The Godu JSON needs a steps list.',
    });
    expect(
      parseGoduTransfer(
        JSON.stringify({
          title: 'Broken',
          video: { provider: 'youtube', externalVideoId: 'abcdefghijk', sourceUrl: 'https://youtu.be/abcdefghijk' },
          steps: [{ title: '', startSeconds: 5, endSeconds: 1 }],
        }),
      ).ok,
    ).toBe(false);
  });
});

function sampleRequest(): CreateStepsItemRequest {
  return {
    title: 'Shoulder flow',
    description: 'From the video',
    creatorDisplayName: '@baker',
    slug: 'shoulder-flow',
    continuousSoundtrack: false,
    useVideoContent: true,
    video: {
      provider: VideoProvider.YouTube,
      externalVideoId: 'abcdefghijk',
      sourceUrl: 'https://www.youtube.com/watch?v=abcdefghijk',
      creatorExternalAccountId: 'UC123',
      creatorUsername: 'baker',
      thumbnailUrl: 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg',
      durationSeconds: 90,
    },
    steps: [
      {
        id: 'step_old',
        order: 1,
        kind: 'step',
        title: 'Mix',
        description: 'First',
        startSeconds: 0,
        endSeconds: 30,
        autoAdvance: true,
        loopVideo: false,
      },
      {
        id: 'card_old',
        order: 2,
        kind: 'card',
        durationSeconds: 15,
        autoAdvance: true,
        startSeconds: 0,
        endSeconds: 0,
        message: 'Rest',
      },
    ],
  };
}
