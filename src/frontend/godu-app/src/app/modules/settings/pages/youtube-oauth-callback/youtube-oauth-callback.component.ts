import { Component } from '@angular/core';
import { youTubeOAuthApiCallbackTarget } from '../../../../core/auth/youtube-oauth-callback';

@Component({
  selector: 'app-youtube-oauth-callback',
  template: '',
})
export class YouTubeOAuthCallbackComponent {
  constructor() {
    window.location.replace(youTubeOAuthApiCallbackTarget());
  }
}
