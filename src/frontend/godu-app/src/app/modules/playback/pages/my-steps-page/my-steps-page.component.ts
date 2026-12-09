import { AsyncPipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '@auth0/auth0-angular';
import { CurrentUserService } from '../../../../core/auth/current-user.service';
import {
  Observable,
  Subject,
  catchError,
  combineLatest,
  map,
  merge,
  of,
  startWith,
  switchMap,
  tap,
} from 'rxjs';
import { PageTemplateComponent } from '../../../../components/page-template/page-template.component';
import { problemDetail } from '../../../../core/http-problem';
import { MaterialModule } from '../../../../core/material.module';
import { CreatorStepsApiService } from '../../../creators/services/creator-steps-api.service';
import { LinkedPlatformAccount } from '../../../settings/models/linked-platform-account.model';
import { PlatformAccountsApiService } from '../../../settings/services/platform-accounts-api.service';
import { AnalyticsEvent } from '../../../../core/analytics/analytics-event';
import { AnalyticsService } from '../../../../core/analytics/analytics.service';
import { ShareGoduService } from '../../services/share-godu.service';
import { ApiStepsItem } from '../../models/api-steps-item.model';
import { usesVideoContent } from '../../models/video-reference.model';
import { linkedAccountOwnsVideo } from '../../models/linked-tiktok-owns-video';
import { isValidSlug, publicViewerPath, slugFromTitle } from '../../models/public-path';
import { activityCount } from '../../models/step-entry';
import { DemoStepsItem } from '../../models/demo-steps-item.model';
import { DemoStepsService } from '../../services/demo-steps.service';
import { MyStepsApiService } from '../../services/my-steps-api.service';

interface MyStepsView {
  authenticated: boolean;
  loading: boolean;
  items: ApiStepsItem[];
  accounts: LinkedPlatformAccount[];
  hasVerifiedTikTok: boolean;
  canPublishPublic: boolean;
  canPublish: boolean;
  subscriptionPrice: string;
  error: string | null;
  actionMessage: string | null;
}

type MyStepsAction =
  | { kind: 'archive'; id: string }
  | { kind: 'publish'; id: string; slug: string }
  | { kind: 'unpublish'; id: string };

const emptyView = (overrides: Partial<MyStepsView> = {}): MyStepsView => ({
  authenticated: true,
  loading: false,
  items: [],
  accounts: [],
  hasVerifiedTikTok: false,
  canPublishPublic: true,
  canPublish: false,
  subscriptionPrice: '£9.99',
  error: null,
  actionMessage: null,
  ...overrides,
});

@Component({
  selector: 'app-my-steps-page',
  imports: [PageTemplateComponent, MaterialModule, RouterLink, AsyncPipe, FormsModule],
  templateUrl: './my-steps-page.component.html',
  styleUrl: './my-steps-page.component.scss',
})
export class MyStepsPageComponent {
  private readonly auth = inject(AuthService);
  private readonly currentUser = inject(CurrentUserService);
  private readonly myStepsApi = inject(MyStepsApiService);
  private readonly demoSteps = inject(DemoStepsService);
  private readonly creatorSteps = inject(CreatorStepsApiService);
  private readonly platformAccounts = inject(PlatformAccountsApiService);
  private readonly analytics = inject(AnalyticsService);
  private readonly shareGodu = inject(ShareGoduService);

  private readonly actions$ = new Subject<MyStepsAction>();

  publishingId: string | null = null;
  slugDraft = '';
  copiedId: string | null = null;
  private copiedTimer: ReturnType<typeof setTimeout> | null = null;

  readonly isAuthenticated$ = this.auth.isAuthenticated$;
  readonly demos$: Observable<DemoStepsItem[]> = this.demoSteps.list();

  readonly view$: Observable<MyStepsView> = merge(
    this.auth.isAuthenticated$.pipe(
      switchMap((authenticated) => this.loadView(authenticated)),
    ),
    this.actions$.pipe(switchMap((action) => this.runAction(action))),
  );

  confirmArchive(item: ApiStepsItem): void {
    if (typeof window !== 'undefined' && window.confirm(`Archive “${item.title}”?`)) {
      this.actions$.next({ kind: 'archive', id: item.id });
    }
  }

  startPublish(item: ApiStepsItem, view: MyStepsView): void {
    if (!this.canPublishItem(item, view)) {
      return;
    }
    this.publishingId = item.id;
    this.slugDraft = item.slug || slugFromTitle(item.title);
  }

  cancelPublish(): void {
    this.publishingId = null;
    this.slugDraft = '';
  }

  confirmPublish(item: ApiStepsItem, view: MyStepsView): void {
    if (!this.canPublishItem(item, view)) {
      return;
    }
    const slug = this.slugDraft.trim().toLowerCase();
    if (!isValidSlug(slug)) {
      return;
    }
    this.publishingId = null;
    this.actions$.next({ kind: 'publish', id: item.id, slug });
  }

  get canConfirmPublish(): boolean {
    return isValidSlug(this.slugDraft.trim().toLowerCase());
  }

  confirmUnpublish(item: ApiStepsItem): void {
    if (
      typeof window !== 'undefined' &&
      window.confirm(`Unpublish “${item.title}”? It will no longer be on a public URL.`)
    ) {
      this.actions$.next({ kind: 'unpublish', id: item.id });
    }
  }

  isPublic(item: ApiStepsItem): boolean {
    return item.visibility.toLowerCase() === 'public';
  }

  canPublishItem(item: ApiStepsItem, view: MyStepsView): boolean {
    if (!view.canPublishPublic) {
      return false;
    }
    if (!usesVideoContent(item)) {
      return view.hasVerifiedTikTok;
    }
    return linkedAccountOwnsVideo(item.video, view.accounts);
  }

  publicHref(item: ApiStepsItem): string | null {
    return publicViewerPath(item);
  }

  async sharePublicUrl(item: ApiStepsItem): Promise<void> {
    const method = await this.shareGodu.share(item);
    if (method !== 'copy-link') {
      return;
    }
    this.copiedId = item.id;
    if (this.copiedTimer) {
      clearTimeout(this.copiedTimer);
    }
    this.copiedTimer = setTimeout(() => {
      this.copiedId = null;
    }, 2000);
  }

  private runAction(action: MyStepsAction): Observable<MyStepsView> {
    const request$ =
      action.kind === 'archive'
        ? this.myStepsApi.archive(action.id)
        : action.kind === 'publish'
          ? this.creatorSteps.publish(action.id, { slug: action.slug })
          : this.creatorSteps.unpublish(action.id);

    const message =
      action.kind === 'archive'
        ? 'Archived.'
        : action.kind === 'publish'
          ? 'Published.'
          : 'Unpublished.';

    return request$.pipe(
      tap((item) => {
        if (action.kind === 'publish') {
          this.analytics.track(AnalyticsEvent.GoduPublished, {
            goduId: item.id,
            stepCount: activityCount(item.steps),
            platform: item.video.provider || 'tiktok',
          });
        }
      }),
      switchMap(() => this.loadView(true, message)),
      startWith(emptyView({ loading: true })),
      catchError((err: unknown) =>
        this.loadView(true).pipe(
          map((view) => ({
            ...view,
            error: problemDetail(err, `Could not ${action.kind} this Godu.`),
          })),
        ),
      ),
    );
  }

  private loadView(
    authenticated: boolean,
    actionMessage: string | null = null,
  ): Observable<MyStepsView> {
    if (!authenticated) {
      return of(emptyView({ authenticated: false }));
    }

    return combineLatest([
      this.myStepsApi.list(),
      this.platformAccounts.list().pipe(catchError(() => of([]))),
      this.currentUser.profile$.pipe(catchError(() => of(null))),
    ]).pipe(
      map(([items, accounts, profile]): MyStepsView => {
        const hasVerifiedTikTok = accounts.some(
          (account) => account.provider.toLowerCase() === 'tiktok' && account.isVerified,
        );
        const hasVerifiedYouTube = accounts.some(
          (account) => account.provider.toLowerCase() === 'youtube' && account.isVerified,
        );
        const canPublishPublic = profile?.canPublishPublic !== false;
        return emptyView({
          items,
          accounts,
          hasVerifiedTikTok,
          canPublishPublic,
          canPublish: (hasVerifiedTikTok || hasVerifiedYouTube) && canPublishPublic,
          subscriptionPrice: `£${(profile?.monthlyPriceGbp || 9.99).toFixed(2)}`,
          actionMessage,
        });
      }),
      startWith(emptyView({ loading: true })),
      catchError((err: unknown) =>
        of(emptyView({ error: problemDetail(err, 'Could not load My Godus.') })),
      ),
    );
  }
}
