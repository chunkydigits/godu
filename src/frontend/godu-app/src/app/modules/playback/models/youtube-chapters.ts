export interface YouTubeChapter {
  title: string;
  startSeconds: number;
}

export interface ChapterStep {
  title: string;
  startSeconds: number;
  endSeconds: number;
  /** Chapter length, used as the step countdown so playback advances at the boundary. */
  durationSeconds: number;
}

/**
 * Turns YouTube chapters into clip steps. The last chapter ends at the video
 * duration. Fewer than two usable chapters is not a step list.
 */
export function chaptersToSteps(
  chapters: readonly YouTubeChapter[],
  durationSeconds: number | null | undefined,
): ChapterStep[] {
  const duration =
    durationSeconds != null && Number.isFinite(durationSeconds) && durationSeconds > 0
      ? Math.floor(durationSeconds)
      : null;

  const unique: YouTubeChapter[] = [];
  for (const chapter of [...chapters].sort((a, b) => a.startSeconds - b.startSeconds)) {
    const title = chapter.title?.trim() ?? '';
    const startSeconds = Math.floor(chapter.startSeconds);
    if (!title || startSeconds < 0) {
      continue;
    }
    if (duration != null && startSeconds >= duration) {
      continue;
    }
    if (unique.length > 0 && unique[unique.length - 1].startSeconds === startSeconds) {
      continue;
    }
    unique.push({ title, startSeconds });
  }

  if (unique.length < 2) {
    return [];
  }

  const steps: ChapterStep[] = [];
  for (let index = 0; index < unique.length; index += 1) {
    const start = unique[index].startSeconds;
    const nextStart = index + 1 < unique.length ? unique[index + 1].startSeconds : null;
    let end = nextStart ?? duration ?? start + 1;
    if (duration != null && end > duration) {
      end = duration;
    }
    if (end <= start) {
      continue;
    }
    steps.push({
      title: unique[index].title,
      startSeconds: start,
      endSeconds: end,
      durationSeconds: end - start,
    });
  }

  return steps.length >= 2 ? steps : [];
}
