import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';

export interface ImageUploadResult {
  imageId: string;
  imageUrl: string;
}

@Injectable({ providedIn: 'root' })
export class ImagesApiService {
  private readonly http = inject(HttpClient);
  private readonly uploadUrl = `${environment.apiBaseUrl}/api/me/images`;

  upload(file: File): Observable<ImageUploadResult> {
    const body = new FormData();
    body.append('file', file, file.name);
    return this.http.post<ImageUploadResult>(this.uploadUrl, body);
  }
}
