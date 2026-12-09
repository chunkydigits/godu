import { AsyncPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectorRef, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService } from '@auth0/auth0-angular';
import {
  Observable,
  Subject,
  catchError,
  forkJoin,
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
import {
  CreatorProfile,
  UpdateCreatorProfileRequest,
} from '../../../creators/models/creator-profile.model';
import { MineCreatorProfileApiService } from '../../../creators/services/mine-creator-profile-api.service';
import { CurrentUserService } from '../../../../core/auth/current-user.service';
import {
  creatorTrialPanel,
  CreatorTrialPanel,
} from '../../models/creator-trial-panel';
import {
  LinkedPlatformAccount,
  RefreshHandleResult,
} from '../../models/linked-platform-account.model';
import { PlatformAccountsApiService } from '../../services/platform-accounts-api.service';
import { UserSettingsService } from '../../services/user-settings.service';
import { SavedGodusService } from '../../../playback/services/saved-godus.service';

interface SettingsView {
  loading: boolean;
  connecting: boolean;
  refreshing: boolean;
  accounts: LinkedPlatformAccount[];
  error: string | null;
  actionMessage: string | null;
  tikTokConnectUrl: string | null;
  youTubeConnectUrl: string | null;
}

interface ProfileEditorView {
  loading: boolean;
  saving: boolean;
  profile: CreatorProfile | null;
  error: string | null;
  actionMessage: string | null;
}

@Component({
  selector: 'app-settings-page',
  imports: [PageTemplateComponent, MaterialModule, AsyncPipe, FormsModule, RouterLink],
  templateUrl: './settings-page.component.html',
  styleUrl: './settings-page.component.scss',
})
export class SettingsPageComponent {
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly platformAccounts = inject(PlatformAccountsApiService);
  private readonly userSettings = inject(UserSettingsService);
  private readonly currentUser = inject(CurrentUserService);
  private readonly creatorProfile = inject(MineCreatorProfileApiService);
  private readonly savedGodus = inject(SavedGodusService);
  private readonly changeDetector = inject(ChangeDetectorRef);

  private readonly disconnectId$ = new Subject<string>();
  private readonly refreshId$ = new Subject<string>();
  private readonly saveProfile$ = new Subject<void>();
  private readonly importProfile$ = new Subject<void>();
  private readonly reloadProfile$ = new Subject<void>();

  displayName = '';
  bio = '';
  profileImageUrl = '';
  readonly profileImageMaxLength = 100_000;
  imageFailed = false;
  previewKey = 0;
  private lastProfile: CreatorProfile | null = null;
  importingId: string | null = null;
  importNotice: string | null = null;
  importError: string | null = null;

  readonly user$ = this.auth.user$;
  readonly voiceCues$ = this.userSettings.voiceCues$;
  readonly trialPanel$: Observable<CreatorTrialPanel> = this.currentUser.profile$.pipe(
    map((profile) => creatorTrialPanel(profile)),
  );

  readonly notice$ = this.route.queryParamMap.pipe(
    map((params) => ({
      linked: params.get('linked'),
      error: mapConnectError(params.get('error'), params.get('platform')),
    })),
  );

  constructor() {
    this.userSettings.hydrate().subscribe();
    this.currentUser.refresh();
  }

  readonly tikTokConnectBlockReason = resolveTikTokConnectBlockReason();

  readonly view$: Observable<SettingsView> = merge(
    this.loadView(),
    this.disconnectId$.pipe(
      switchMap((id) =>
        this.platformAccounts.disconnect(id).pipe(
          switchMap(() =>
            this.loadView('Creator account disconnected.'),
          ),
          startWith({
            loading: true,
            connecting: false,
            refreshing: false,
            accounts: [] as LinkedPlatformAccount[],
            error: null,
            actionMessage: null,
            tikTokConnectUrl: null,
            youTubeConnectUrl: null,
          }),
          catchError((err: unknown) => of(toErrorView(err, 'Could not disconnect account.'))),
        ),
      ),
    ),
    this.refreshId$.pipe(
      switchMap((id) =>
        this.platformAccounts.refreshHandle(id).pipe(
          switchMap((result) =>
            this.loadView(refreshHandleMessage(result)).pipe(
              tap((view) => {
                if (!view.loading && !view.error) {
                  this.reloadProfile$.next();
                }
              }),
            ),
          ),
          startWith({
            loading: false,
            connecting: false,
            refreshing: true,
            accounts: [] as LinkedPlatformAccount[],
            error: null,
            actionMessage: 'Checking for your current handle…',
            tikTokConnectUrl: null,
            youTubeConnectUrl: null,
          }),
          catchError((err: unknown) => of(toErrorView(err, 'Could not refresh handle.'))),
        ),
      ),
    ),
  );

  readonly profileView$: Observable<ProfileEditorView> = merge(
    this.loadProfile(),
    this.reloadProfile$.pipe(switchMap(() => this.loadProfile())),
    this.saveProfile$.pipe(switchMap(() => this.saveProfile())),
    this.importProfile$.pipe(switchMap(() => this.importProfile())),
  );

  hasVerifiedTikTok(accounts: LinkedPlatformAccount[]): boolean {
    return accounts.some(
      (account) => account.provider.trim().toLowerCase() === 'tiktok' && account.isVerified,
    );
  }

  hasVerifiedYouTube(accounts: LinkedPlatformAccount[]): boolean {
    return accounts.some(
      (account) => account.provider.trim().toLowerCase() === 'youtube' && account.isVerified,
    );
  }

  providerLabel(provider: string): string {
    switch (provider.trim().toLowerCase()) {
      case 'youtube':
        return 'YouTube';
      case 'tiktok':
        return 'TikTok';
      default:
        return provider;
    }
  }

  onVoiceCuesDefaultChange(enabled: boolean): void {
    this.userSettings.setUseVoiceCuesByDefault(enabled);
  }

  confirmDisconnect(account: LinkedPlatformAccount): void {
    const label = account.username ? `@${account.username}` : account.provider;
    if (typeof window !== 'undefined' && window.confirm(`Disconnect ${label}?`)) {
      this.disconnectId$.next(account.id);
    }
  }

  refreshHandle(account: LinkedPlatformAccount): void {
    this.refreshId$.next(account.id);
  }

  importGodus(account: LinkedPlatformAccount): void {
    if (this.importingId || !account.isVerified) {
      return;
    }

    this.importingId = account.id;
    this.savedGodus.importAssociatedFromTikTok(account).subscribe({
      next: (result) => {
        this.importingId = null;
        this.finishImport(result.message);
      },
      error: (err: unknown) => {
        this.importingId = null;
        this.finishImport(null, err);
      },
    });
  }

  private finishImport(message: string | null, err?: unknown): void {
    this.importNotice = message;
    this.importError = err ? problemDetail(err, 'Could not import Godus for this TikTok account.') : null;
    this.changeDetector.markForCheck();
  }

  savePublicProfile(): void {
    this.saveProfile$.next();
  }

  importPublicProfile(): void {
    this.importProfile$.next();
  }

  publicPagePath(profile: CreatorProfile): string | null {
    return profile.userId ? `/p/${encodeURIComponent(profile.userId)}` : null;
  }

  formatAliases(aliases: string[]): string {
    return aliases.map((alias) => `@${alias}`).join(', ');
  }

  get previewImageSrc(): string | null {
    const url = this.profileImageUrl.trim();
    return url || null;
  }

  onProfileImageUrlChange(): void {
    this.imageFailed = false;
    this.changeDetector.markForCheck();
  }

  private loadView(actionMessage: string | null = null): Observable<SettingsView> {
    return this.platformAccounts.list().pipe(
      switchMap((accounts) => {
        const view: SettingsView = {
          loading: false,
          connecting: false,
          refreshing: false,
          accounts,
          error: null,
          actionMessage,
          tikTokConnectUrl: null,
          youTubeConnectUrl: null,
        };
        if (this.tikTokConnectBlockReason) {
          return of(view);
        }

        const needTikTok = !this.hasVerifiedTikTok(accounts);
        const needYouTube = !this.hasVerifiedYouTube(accounts);
        if (!needTikTok && !needYouTube) {
          return of(view);
        }

        return forkJoin({
          tiktok: needTikTok
            ? this.platformAccounts.startConnect('tiktok').pipe(catchError(() => of(null)))
            : of(null),
          youtube: needYouTube
            ? this.platformAccounts.startConnect('youtube').pipe(catchError(() => of(null)))
            : of(null),
        }).pipe(
          map((started): SettingsView => {
            const next: SettingsView = {
              ...view,
              tikTokConnectUrl: started.tiktok?.authorizationUrl ?? null,
              youTubeConnectUrl: started.youtube?.authorizationUrl ?? null,
            };
            if (needTikTok && !next.tikTokConnectUrl && needYouTube && !next.youTubeConnectUrl) {
              next.error = 'Could not start account connect. Check that TikTok and YouTube are configured.';
            }
            return next;
          }),
        );
      }),
      startWith({
        loading: true,
        connecting: false,
        refreshing: false,
        accounts: [] as LinkedPlatformAccount[],
        error: null,
        actionMessage: null,
        tikTokConnectUrl: null,
        youTubeConnectUrl: null,
      }),
      catchError((err: unknown) => of(toErrorView(err, 'Could not load creator accounts.'))),
    );
  }

  private loadProfile(): Observable<ProfileEditorView> {
    return this.creatorProfile.get().pipe(
      tap((profile) => this.applyProfile(profile)),
      map((profile): ProfileEditorView => ({
        loading: false,
        saving: false,
        profile,
        error: null,
        actionMessage: null,
      })),
      startWith({
        loading: true,
        saving: false,
        profile: null,
        error: null,
        actionMessage: null,
      }),
      catchError((err: unknown) => of(this.toProfileErrorView(err, 'Could not load public profile.'))),
    );
  }

  private saveProfile(): Observable<ProfileEditorView> {
    const request: UpdateCreatorProfileRequest = {
      displayName: this.displayName.trim(),
      bio: this.bio,
      profileImageUrl: this.profileImageUrl.trim(),
    };
    return this.creatorProfile.update(request).pipe(
      tap((profile) => this.applyProfile(profile)),
      map((profile): ProfileEditorView => ({
        loading: false,
        saving: false,
        profile,
        error: null,
        actionMessage: 'Public profile saved.',
      })),
      startWith({
        loading: false,
        saving: true,
        profile: this.lastProfile,
        error: null,
        actionMessage: null,
      }),
      catchError((err: unknown) => of(this.toProfileErrorView(err, 'Could not save public profile.'))),
    );
  }

  private importProfile(): Observable<ProfileEditorView> {
    return this.creatorProfile.importFromSocial().pipe(
      tap((profile) => this.applyProfile(profile)),
      map((profile): ProfileEditorView => ({
        loading: false,
        saving: false,
        profile,
        error: null,
        actionMessage: 'Imported name, profile image, and description from TikTok.',
      })),
      startWith({
        loading: false,
        saving: true,
        profile: this.lastProfile,
        error: null,
        actionMessage: null,
      }),
      catchError((err: unknown) =>
        of(this.toProfileErrorView(err, 'Could not import from TikTok. Reconnect the account and try again.')),
      ),
    );
  }

  private applyProfile(profile: CreatorProfile): void {
    this.lastProfile = profile;
    this.displayName = profile.displayName ?? '';
    this.bio = profile.bio ?? '';
    this.profileImageUrl = profile.profileImageUrl ?? '';
    this.refreshPreview(true);
  }

  private refreshPreview(forceReload: boolean): void {
    this.imageFailed = false;
    if (forceReload) {
      this.previewKey += 1;
    }
    this.changeDetector.markForCheck();
  }

  private toProfileErrorView(err: unknown, fallback: string): ProfileEditorView {
    if (err instanceof HttpErrorResponse && err.status === 404 && !this.lastProfile) {
      return {
        loading: false,
        saving: false,
        profile: null,
        error: null,
        actionMessage: null,
      };
    }

    const detail =
      err instanceof HttpErrorResponse
        ? err.error?.detail || err.error?.title || err.message || fallback
        : fallback;

    return {
      loading: false,
      saving: false,
      profile: this.lastProfile,
      error: detail,
      actionMessage: null,
    };
  }
}

function resolveTikTokConnectBlockReason(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }

  const ua = window.navigator.userAgent;
  if (/TikTok|BytedanceWebview|Instagram|FBAN|FBAV/i.test(ua)) {
    return 'Open this page in Safari or Chrome to connect TikTok or YouTube. In-app browsers cannot complete account verification.';
  }

  const nav = window.navigator as Navigator & { standalone?: boolean };
  if (window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true) {
    return 'Open Godu in a regular browser tab (with an address bar) to connect TikTok or YouTube. The home-screen app cannot complete account verification.';
  }

  return null;
}

function mapConnectError(code: string | null, platform: string | null): string | null {
  const youtube = platform === 'youtube';
  const name = youtube ? 'YouTube' : 'TikTok';
  switch (code) {
    case 'denied':
      return `${name} connect was cancelled.`;
    case 'conflict':
      return `That ${name} account is already linked to another Godu user.`;
    case 'invalid':
      return `${name} connect expired or was invalid. Try again.`;
    case 'token':
      return youtube
        ? 'Google accepted login but refused the token exchange. Check the client id, secret, and redirect URI.'
        : 'TikTok accepted login but refused the token exchange. Check that the client key, secret, and redirect URI match this environment.';
    case 'profile':
      return youtube
        ? 'YouTube login succeeded but the channel list failed. Try connecting again.'
        : 'TikTok login succeeded but the profile request failed. Try connecting again.';
    case 'channel':
      return 'No channel found.';
    case 'username':
      return 'TikTok did not return a username. Confirm user.info.profile is approved and granted.';
    case 'failed':
      return youtube
        ? 'YouTube connect failed. Check the OAuth client and try again.'
        : 'TikTok connect failed. Check Login Kit credentials and try again.';
    default:
      return null;
  }
}

function toErrorView(err: unknown, fallback: string): SettingsView {
  const detail =
    err instanceof HttpErrorResponse
      ? err.error?.detail || err.message || fallback
      : fallback;

  return {
    loading: false,
    connecting: false,
    refreshing: false,
    accounts: [],
    error: detail,
    actionMessage: null,
    tikTokConnectUrl: null,
    youTubeConnectUrl: null,
  };
}

function refreshHandleMessage(result: RefreshHandleResult): string {
  const name = result.account.provider.trim().toLowerCase() === 'youtube' ? 'YouTube' : 'TikTok';
  const current = result.account.username ? `@${result.account.username}` : `your ${name} handle`;
  if (!result.handleChanged) {
    return `Handle is still ${current}.`;
  }

  const previous = result.previousUsername ? `@${result.previousUsername}` : 'the old handle';
  const count = result.updatedStepsCount;
  const rewritten =
    count === 1 ? '1 Godu URL now uses' : `${count} Godu URLs now use`;
  return `Handle updated from ${previous} to ${current}. ${rewritten} ${current}. Old links still work.`;
}
