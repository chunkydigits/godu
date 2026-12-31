import { Component, Input, OnChanges, SimpleChanges } from '@angular/core';
import { resolveCardImageSrc } from '../../models/card-image';
import { externalUrlLabel, normaliseExternalUrl } from '../../models/external-url';

@Component({
  selector: 'app-godu-cover-panel',
  templateUrl: './godu-cover-panel.component.html',
  styleUrl: './godu-cover-panel.component.scss',
})
export class GoduCoverPanelComponent implements OnChanges {
  @Input({ required: true }) title!: string;
  @Input() description: string | null | undefined;
  @Input() imageUrl: string | null | undefined;
  @Input() imageId: string | null | undefined;
  @Input() externalUrl: string | null | undefined;

  imageFailed = false;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['imageUrl'] || changes['imageId']) {
      this.imageFailed = false;
    }
  }

  get imageSrc(): string | null {
    if (this.imageFailed) {
      return null;
    }
    return resolveCardImageSrc(this.imageUrl, this.imageId);
  }

  get copy(): string | null {
    return this.description?.trim() || null;
  }

  get siteHref(): string | null {
    return normaliseExternalUrl(this.externalUrl);
  }

  get siteLabel(): string | null {
    return externalUrlLabel(this.externalUrl);
  }
}
