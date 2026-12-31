import { CdkDragDrop, DragDropModule } from '@angular/cdk/drag-drop';
import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  EventEmitter,
  Input,
  OnChanges,
  OnInit,
  Output,
  SimpleChanges,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormArray, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { catchError, of } from 'rxjs';
import { problemDetail } from '../../../../core/http-problem';
import { MaterialModule } from '../../../../core/material.module';
import { resolveCardImageSrc } from '../../models/card-image';
import { ImagesApiService } from '../../services/images-api.service';
import { DurationInputComponent } from '../duration-input/duration-input.component';
import {
  CONTINUOUS_SOUNDTRACK_TIP,
  EDITOR_SECTIONS,
  EditorSection,
  EditorSectionId,
} from '../../models/editor-sections';
import { formatCompactDuration } from '../../models/duration';
import { clampEndSecondsToVideo, videoEndAdjustedMessage } from '../../models/editor-clip-end';
import {
  DEFAULT_CARD_BACKGROUND,
  DEFAULT_CARD_TEXT,
  GAP_MESSAGE_MAX_LENGTH,
  GAP_SECONDS_MAX,
  GAP_SECONDS_MIN,
  CARD_SECONDS_MAX,
  CARD_SECONDS_MIN,
  REPEAT_COUNT_MAX,
  REPEAT_COUNT_MIN,
  StepEntryKind,
  activityNumberAt,
  defaultEntryKind,
  entryKindsForVideo,
  isCardEntry,
  isGapEntry,
  shouldLoopVideo,
  stepEntryKind,
} from '../../models/step-entry';
import {
  TIMING_BEEP_SECONDS_MAX,
  TIMING_BEEP_SECONDS_MIN,
} from '../../models/timing-beep';

@Component({
  selector: 'app-steps-editor-form',
  imports: [MaterialModule, ReactiveFormsModule, DragDropModule, NgTemplateOutlet, DurationInputComponent],
  templateUrl: './steps-editor-form.component.html',
  styleUrl: './steps-editor-form.component.scss',
})
export class StepsEditorFormComponent implements OnInit, OnChanges {
  private readonly destroyRef = inject(DestroyRef);
  private readonly imagesApi = inject(ImagesApiService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly adjustedEnds = signal(new Set<AbstractControl>());
  uploadingIndex: number | null = null;
  uploadError: string | null = null;
  uploadErrorIndex: number | null = null;
  uploadingCover = false;
  coverUploadError: string | null = null;

  @Input({ required: true }) form!: FormGroup;
  /** Known TikTok length in seconds. Null until the preview player reports it. */
  @Input() videoDurationSeconds: number | null = null;
  @Input() continuousSoundtrackEnabled = false;
  /** Whether the last remaining activity step is protected from removal. */
  @Input() activityStepCount = 0;
  /** Entries the page has collapsed, keyed by control so reordering is safe. */
  @Input() collapsedEntries = new Set<AbstractControl>();
  /** The one open section, if any: the panels act as an accordion. */
  @Input() openSection: EditorSectionId | null = null;
  /** True while TikTok oEmbed is resolving the pasted URL. */
  @Input() videoLookupPending = false;
  /** Creator came from TikTok — the field is read-only so the credit cannot be changed. */
  @Input() creatorLocked = false;

  @Output() readonly addEntry = new EventEmitter<StepEntryKind>();
  @Output() readonly removeEntry = new EventEmitter<number>();
  @Output() readonly toggleEntry = new EventEmitter<number>();
  @Output() readonly toggleSection = new EventEmitter<EditorSectionId>();
  @Output() readonly entryDropped = new EventEmitter<CdkDragDrop<unknown>>();
  /** Preview this step clip and stop at its end. */
  @Output() readonly previewFrom = new EventEmitter<StepPreviewRange>();

  readonly sections = EDITOR_SECTIONS;
  readonly gapSecondsMin = GAP_SECONDS_MIN;
  readonly gapSecondsMax = GAP_SECONDS_MAX;
  readonly cardSecondsMin = CARD_SECONDS_MIN;
  readonly cardSecondsMax = CARD_SECONDS_MAX;
  readonly gapMessageMaxLength = GAP_MESSAGE_MAX_LENGTH;
  readonly repeatCountMin = REPEAT_COUNT_MIN;
  readonly repeatCountMax = REPEAT_COUNT_MAX;
  readonly timingBeepSecondsMin = TIMING_BEEP_SECONDS_MIN;
  readonly timingBeepSecondsMax = TIMING_BEEP_SECONDS_MAX;
  readonly defaultCardBackground = DEFAULT_CARD_BACKGROUND;
  readonly defaultCardText = DEFAULT_CARD_TEXT;

  get useVideoContent(): boolean {
    return !this.form.get('noVideoContent')?.value;
  }

  get entryKinds() {
    return entryKindsForVideo(this.useVideoContent);
  }

  get defaultKind(): StepEntryKind {
    return defaultEntryKind(this.useVideoContent);
  }

  get addLabel(): string {
    return this.defaultKind === 'card' ? 'Add card' : 'Add step';
  }

  /** Tips are a peek at one section at a time rather than a pinned panel. */
  private openTips: EditorSectionId | null = null;

  get steps(): FormArray {
    return this.form.get('steps') as FormArray;
  }

  ngOnInit(): void {
    this.steps.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.clampOvershootingEnds());
    this.clampOvershootingEnds();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['videoDurationSeconds']) {
      this.clampOvershootingEnds();
    }
  }

  endAdjustedMessage(index: number): string | null {
    const control = this.steps.at(index)?.get('endSeconds');
    if (!control || !this.adjustedEnds().has(control) || this.videoDurationSeconds == null) {
      return null;
    }
    return videoEndAdjustedMessage(this.videoDurationSeconds);
  }

  isSectionOpen(id: EditorSectionId): boolean {
    return this.openSection === id;
  }

  areTipsOpen(id: EditorSectionId): boolean {
    return this.openTips === id;
  }

  toggleTips(id: EditorSectionId): void {
    this.openTips = this.openTips === id ? null : id;
  }

  tipsFor(section: EditorSection): readonly string[] {
    if (section.id === 'video' && this.continuousSoundtrackEnabled) {
      return [...section.tips, CONTINUOUS_SOUNDTRACK_TIP];
    }
    return section.tips;
  }

  isGap(index: number): boolean {
    return isGapEntry(this.entryAt(index));
  }

  isCard(index: number): boolean {
    return isCardEntry(this.entryAt(index));
  }

  /** Editor heading number, counting activity steps only. */
  activityNumber(index: number): number | null {
    return activityNumberAt(this.entries, index);
  }

  canRemove(index: number): boolean {
    return this.isGap(index) || this.activityStepCount > 1;
  }

  isExpanded(index: number): boolean {
    const control = this.steps.at(index);
    return !control || !this.collapsedEntries.has(control);
  }

  stepTitle(index: number): string {
    const entry = this.entryAt(index);
    if (isCardEntry(entry)) {
      return entry?.title?.trim() || entry?.message?.trim() || 'Card';
    }
    return entry?.title?.trim() || 'Untitled step';
  }

  /** Clip window and timed length, e.g. "0 → 10 (8s)". */
  stepTiming(index: number): string {
    const entry = this.entryAt(index);
    const start = formatSeconds(entry?.startSeconds);
    const end = formatSeconds(entry?.endSeconds);
    const duration = toNumber(entry?.durationSeconds);
    const length = duration != null && duration > 0 ? `${duration}s` : 'untimed';
    return `${start} → ${end} (${length})`;
  }

  isAutoAdvance(index: number): boolean {
    return !!this.entryAt(index)?.autoAdvance;
  }

  isUntimed(index: number): boolean {
    const duration = toNumber(this.entryAt(index)?.durationSeconds);
    return duration == null || duration <= 0;
  }

  entryLoops(index: number): boolean {
    return shouldLoopVideo(loopFields(this.entryAt(index)));
  }

  playFromStart(index: number): void {
    this.previewFrom.emit(
      this.previewRange(index, toNumber(this.entryAt(index)?.startSeconds) ?? 0, true),
    );
  }

  playFromBeforeEnd(index: number): void {
    const end = toNumber(this.entryAt(index)?.endSeconds) ?? 0;
    this.previewFrom.emit(this.previewRange(index, Math.max(0, end - 1), false));
  }

  private previewRange(index: number, startSeconds: number, applyClipMode: boolean): StepPreviewRange {
    const entry = this.entryAt(index);
    return {
      startSeconds: Math.max(0, startSeconds),
      endSeconds: Math.max(0, toNumber(entry?.endSeconds) ?? 0),
      loop: applyClipMode && shouldLoopVideo(loopFields(entry)),
    };
  }

  entryDurationLabel(index: number): string {
    const seconds = toNumber(this.entryAt(index)?.durationSeconds);
    return seconds != null && seconds > 0 ? formatCompactDuration(seconds) : '—';
  }

  gapComment(index: number): string {
    return this.entryAt(index)?.message?.trim() ?? '';
  }

  cardHeading(index: number): string {
    return this.stepTitle(index) === 'Card' ? '' : this.stepTitle(index);
  }

  cardBackground(index: number): string {
    const entry = this.entryAt(index);
    if (entry?.overrideColours) {
      return entry.backgroundColor?.trim() || this.goduCardBackground();
    }
    return this.goduCardBackground();
  }

  onOverrideColoursChange(index: number, checked: boolean): void {
    if (!checked) {
      return;
    }
    const group = this.steps.at(index);
    group?.patchValue({
      backgroundColor: group.get('backgroundColor')?.value || this.goduCardBackground(),
      textColor: group.get('textColor')?.value || this.goduCardText(),
    });
  }

  private goduCardBackground(): string {
    return this.form.get('cardBackgroundColor')?.value?.trim() || this.defaultCardBackground;
  }

  private goduCardText(): string {
    return this.form.get('cardTextColor')?.value?.trim() || this.defaultCardText;
  }

  coverImageSrc(): string | null {
    return resolveCardImageSrc(
      this.form.get('coverImageUrl')?.value,
      this.form.get('coverImageId')?.value,
    );
  }

  onCoverImageSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) {
      return;
    }

    this.uploadingCover = true;
    this.coverUploadError = null;
    this.imagesApi
      .upload(file)
      .pipe(
        catchError((error: unknown) => {
          this.coverUploadError = problemDetail(error, 'Could not upload that image.');
          return of(null);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((result) => {
        this.uploadingCover = false;
        if (result) {
          this.form.patchValue({
            coverImageId: result.imageId,
            coverImageUrl: result.imageUrl,
          });
        }
        this.changeDetector.markForCheck();
      });
  }

  clearCoverImage(): void {
    this.form.patchValue({ coverImageId: '', coverImageUrl: '' });
    this.coverUploadError = null;
  }

  cardImageSrc(index: number): string | null {
    const entry = this.entryAt(index);
    if (!entry || entry.useStill) {
      return null;
    }
    return resolveCardImageSrc(entry.imageUrl, entry.imageId);
  }

  onCardImageSelected(index: number, event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) {
      return;
    }

    this.uploadingIndex = index;
    this.uploadError = null;
    this.uploadErrorIndex = null;
    this.imagesApi
      .upload(file)
      .pipe(
        catchError((error: unknown) => {
          this.uploadError = problemDetail(error, 'Could not upload that image.');
          this.uploadErrorIndex = index;
          return of(null);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((result) => {
        this.uploadingIndex = null;
        if (result) {
          const group = this.steps.at(index);
          group?.patchValue({
            useStill: false,
            stillSeconds: null,
            imageId: result.imageId,
            imageUrl: result.imageUrl,
          });
        }
        this.changeDetector.markForCheck();
      });
  }

  clearCardImage(index: number): void {
    this.steps.at(index)?.patchValue({ imageId: '', imageUrl: '' });
    this.uploadError = null;
    this.uploadErrorIndex = null;
  }

  onUseStillChange(index: number, checked: boolean): void {
    if (checked) {
      this.clearCardImage(index);
    }
  }

  private clampOvershootingEnds(): void {
    const duration = this.videoDurationSeconds;
    if (duration == null || duration <= 0) {
      return;
    }

    let changed = false;
    const adjusted = new Set(this.adjustedEnds());
    for (const group of this.steps.controls) {
      if (stepEntryKind(group.getRawValue()) !== 'step') {
        continue;
      }
      const control = group.get('endSeconds');
      if (!control) {
        continue;
      }
      const end = toNumber(control.value);
      if (end == null) {
        continue;
      }
      const next = clampEndSecondsToVideo(end, duration);
      if (next.clamped) {
        control.setValue(next.endSeconds, { emitEvent: false });
        adjusted.add(control);
        changed = true;
      } else if (end < duration) {
        changed = adjusted.delete(control) || changed;
      }
    }
    if (changed) {
      this.adjustedEnds.set(adjusted);
    }
  }

  private get entries(): StepEntrySummary[] {
    return this.steps.controls.map((control) => this.toEntry(control.getRawValue()));
  }

  private entryAt(index: number): StepEntrySummary | null {
    const control = this.steps.at(index);
    return control ? this.toEntry(control.getRawValue()) : null;
  }

  private toEntry(value: unknown): StepEntrySummary {
    return (value ?? {}) as StepEntrySummary;
  }
}

export interface StepPreviewRange {
  startSeconds: number;
  endSeconds: number;
  /** When true, the preview repeats the clip until pause or another seek. */
  loop?: boolean;
}

interface StepEntrySummary {
  kind?: string | null;
  title?: string;
  description?: string;
  startSeconds?: number | string;
  endSeconds?: number | string;
  durationSeconds?: number | string | null;
  autoAdvance?: boolean;
  loopVideo?: boolean;
  message?: string;
  overrideColours?: boolean;
  backgroundColor?: string;
  useStill?: boolean;
  imageId?: string | null;
  imageUrl?: string | null;
}

function toNumber(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function loopFields(entry: StepEntrySummary | null): {
  durationSeconds?: number | null;
  loopVideo?: boolean;
} {
  return {
    durationSeconds: toNumber(entry?.durationSeconds),
    loopVideo: entry?.loopVideo,
  };
}

function formatSeconds(value: number | string | null | undefined): string {
  const parsed = toNumber(value);
  return parsed == null ? '—' : `${parsed}s`;
}
