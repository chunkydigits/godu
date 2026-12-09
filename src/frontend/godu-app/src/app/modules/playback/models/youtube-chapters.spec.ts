import { chaptersToSteps } from './youtube-chapters';
import { describe, expect, it } from 'vitest';

describe('chaptersToSteps', () => {
  it('uses the next chapter and the video duration as the clip ends', () => {
    const steps = chaptersToSteps(
      [
        { title: 'End', startSeconds: 17 },
        { title: ' Intro ', startSeconds: 0 },
        { title: 'The cool thing', startSeconds: 5 },
      ],
      19,
    );

    expect(steps).toEqual([
      { title: 'Intro', startSeconds: 0, endSeconds: 5, durationSeconds: 5 },
      { title: 'The cool thing', startSeconds: 5, endSeconds: 17, durationSeconds: 12 },
      { title: 'End', startSeconds: 17, endSeconds: 19, durationSeconds: 2 },
    ]);
  });

  it('returns nothing when there are not two playable chapters', () => {
    expect(chaptersToSteps([{ title: 'Only', startSeconds: 0 }], 10)).toEqual([]);
    expect(chaptersToSteps([], 10)).toEqual([]);
  });

  it('drops a chapter that starts at the end of the video', () => {
    const steps = chaptersToSteps(
      [
        { title: 'One', startSeconds: 0 },
        { title: 'Two', startSeconds: 8 },
        { title: 'After', startSeconds: 10 },
      ],
      10,
    );

    expect(steps.map((step) => step.title)).toEqual(['One', 'Two']);
    expect(steps[1].endSeconds).toBe(10);
  });
});
