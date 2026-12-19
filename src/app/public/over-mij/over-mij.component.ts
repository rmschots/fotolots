import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { PageService } from '../services/page.service';
import { OverMijPage } from '../../shared/page';
import {
  ImageSize,
  nextSmallerImageUrl,
  OVER_MIJ_FOLDER,
  storageImageSrcset,
  storageImageUrl
} from '../../shared/storage-image';

@Component({
  selector: 'app-over-mij',
  templateUrl: './over-mij.component.html',
  styleUrl: './over-mij.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false
})
export class OverMijComponent {
  #pageService: PageService = inject(PageService);
  pageData$ = this.#pageService.readPageData<OverMijPage>('overMij');

  imageUrl = (imageId: string, size: ImageSize) => storageImageUrl(OVER_MIJ_FOLDER, imageId, size);
  srcset = (imageId: string) => storageImageSrcset(OVER_MIJ_FOLDER, imageId, ['600x900', '1920x1920']);
  fallback = (imageId: string) => nextSmallerImageUrl(OVER_MIJ_FOLDER, imageId);
}
