import { ChangeDetectionStrategy, Component, ElementRef, inject, ViewChild } from '@angular/core';
import { PageService } from '../services/page.service';
import { DienstenPage } from '../../shared/page';
import {
  dienstAnchor,
  dienstImageFallback,
  dienstImageUrlMedium,
  dienstImageUrlSmall
} from '../shared/dienst-image';

@Component({
  selector: 'app-home',
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false
})
export class HomeComponent {
  @ViewChild('dienstenSection') dienstenSection!: ElementRef<HTMLElement>;
  readonly #pageService: PageService = inject(PageService);
  // the tiles are the services of the Diensten page, with their photos
  pageData$ = this.#pageService.readPageData<DienstenPage>('diensten');

  generateUrlSmall = dienstImageUrlSmall;
  generateUrlMedium = dienstImageUrlMedium;
  generateAlternativeUrl = dienstImageFallback;
  anchor = dienstAnchor;

  scrollToDiensten() {
    this.dienstenSection.nativeElement.scrollIntoView({behavior: 'smooth'});
  }
}
