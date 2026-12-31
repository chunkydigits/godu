import { Component, Input, OnChanges, SimpleChanges } from '@angular/core';
import { resolveCardImageSrc } from '../../models/card-image';
import { countdownProgress, formatCountdown } from '../../models/duration';
import {
  DEFAULT_CARD_BACKGROUND,
  DEFAULT_CARD_TEXT,
  activityDisplayTitle,
  cardDescription,
} from '../../models/step-entry';
import { StepDefinition } from '../../models/step-definition.model';

@Component({
  selector: 'app-instruction-card',
  templateUrl: './instruction-card.component.html',
  styleUrl: './instruction-card.component.scss',
})
export class InstructionCardComponent implements OnChanges {
  @Input({ required: true }) card!: StepDefinition;
  @Input() remainingSeconds: number | null = null;
  @Input() preview = false;
  @Input() overlay = false;
  @Input() stage = false;

  imageFailed = false;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['card']) {
      this.imageFailed = false;
    }
  }

  get background(): string {
    return this.card.backgroundColor?.trim() || DEFAULT_CARD_BACKGROUND;
  }

  get text(): string {
    return this.card.textColor?.trim() || DEFAULT_CARD_TEXT;
  }

  get imageSrc(): string | null {
    if (this.overlay || this.imageFailed) {
      return null;
    }
    return resolveCardImageSrc(this.card?.imageUrl, this.card?.imageId);
  }

  get title(): string {
    return activityDisplayTitle(this.card);
  }

  get description(): string | null {
    return cardDescription(this.card);
  }

  get remainingLabel(): string {
    return formatCountdown(this.remainingSeconds);
  }

  get progress(): number {
    return countdownProgress(this.remainingSeconds, this.card?.durationSeconds);
  }

  get ringOffset(): number {
    return 100 - this.progress;
  }
}
