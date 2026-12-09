import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { provideServiceWorker } from '@angular/service-worker';
import { authHttpInterceptorFn, provideAuth0 } from '@auth0/auth0-angular';

import { routes } from './app.routes';
import { isTikTokOAuthCallback } from './core/auth/tiktok-oauth-callback';
import { isYouTubeOAuthCallback } from './core/auth/youtube-oauth-callback';
import { environment } from '../environments/environment';
import { authAllowedList } from './core/auth/auth-allowed-list';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideAnimationsAsync(),
    provideHttpClient(withInterceptors([authHttpInterceptorFn])),
    provideServiceWorker('ngsw-worker.js', {
      enabled: environment.features.serviceWorker,
      registrationStrategy: 'registerWhenStable:30000',
    }),
    provideAuth0({
      domain: environment.auth0.domain,
      clientId: environment.auth0.clientId,
      authorizationParams: {
        redirect_uri: typeof window !== 'undefined' ? window.location.origin : 'http://localhost:4300',
        audience: environment.auth0.audience,
      },
      // TikTok and YouTube also return `code` and `state`. If Auth0 consumes them
      // it fails, strips the query, and linking never reaches the API.
      skipRedirectCallback: isTikTokOAuthCallback || isYouTubeOAuthCallback,
      // Memory cache + silent iframes drop the session on Safari / PWA / tab
      // restarts. Refresh tokens in localStorage keep you signed in.
      cacheLocation: 'localstorage',
      useRefreshTokens: true,
      useRefreshTokensFallback: true,
      httpInterceptor: {
        allowedList: authAllowedList(environment.apiBaseUrl),
      },
    }),
  ],
};
