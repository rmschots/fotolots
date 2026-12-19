import { ChangeDetectionStrategy, Component, computed, DOCUMENT, HostListener, inject, signal } from '@angular/core';
import { PageService } from '../services/page.service';
import { PortfolioPage, PortfolioPageCategory, PortfolioPagePicture } from '../../shared/page';
import { map } from 'rxjs';
import '@appnest/masonry-layout';
import { LightGallerySettings } from 'lightgallery/lg-settings';
import {
  ImageSize,
  nextSmallerImageUrl,
  portfolioFolder,
  storageImageSrcset,
  storageImageUrl
} from '../../shared/storage-image';

@Component({
  selector: 'app-portfolio',
  templateUrl: './portfolio.component.html',
  styleUrl: './portfolio.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false
})
export class PortfolioComponent {
  #pageService: PageService = inject(PageService);
  tabs$ = this.#pageService.readPageData<PortfolioPage>('portfolio').pipe(
    map(page => groupCategoriesByType(page.categories))
  );
  columns = signal(this.determineColumnCount());
  // each column's share of the screen width, for the browser to pick the right size from the srcset
  gridSizes = computed(() => `${Math.floor(100 / this.columns())}vw`);

  constructor() {
    loadLightgalleryStyles(inject(DOCUMENT));
  }

  imageUrl = (category: string, pictureId: string, size: ImageSize) =>
    storageImageUrl(portfolioFolder(category), pictureId, size);
  fallback = (category: string, pictureId: string) => nextSmallerImageUrl(portfolioFolder(category), pictureId);

  // the grid shows the 600x900 version where that is sharp enough, the 1920x1920 one elsewhere
  gridSrcset = (category: string, picture: PortfolioPagePicture) =>
    storageImageSrcset(portfolioFolder(category), picture.id, ['600x900', '1920x1920'], picture);

  // the lightbox shows the 1920x1920 version on phones and small screens, the 5000x5000 one on large or sharp screens
  lightboxSrcset = (category: string, picture: PortfolioPagePicture) =>
    storageImageSrcset(portfolioFolder(category), picture.id, ['1920x1920', '5000x5000'], picture);

  settings: LightGallerySettings = {
    counter: false,
    selector: '.item',
    download: false
  };

  @HostListener('window:resize')
  onResize() {
    this.columns.set(this.determineColumnCount());
  }

  // at least two columns: on a phone that's about 190px a photo, which the 600x900 version shows sharply
  private determineColumnCount(): number {
    return Math.max(2, Math.ceil(window.innerWidth / 600));
  }
}

type PortfolioTab = {
  label: string;
  shoots: { category: PortfolioPageCategory, title: string }[];
};

// One tab per type, in the order the types first appear; a category without a type gets a tab of its own.
// Categories without pictures are left out.
function groupCategoriesByType(categories: PortfolioPageCategory[]): PortfolioTab[] {
  const tabs: PortfolioTab[] = [];
  const tabsByType = new Map<string, PortfolioTab>();
  for (const category of categories.filter(category => category.pictures.length > 0)) {
    const type = category.type?.trim();
    if (!type) {
      tabs.push({label: category.name, shoots: [{category, title: category.name}]});
      continue;
    }
    let tab = tabsByType.get(type.toLowerCase());
    if (!tab) {
      tab = {label: type, shoots: []};
      tabsByType.set(type.toLowerCase(), tab);
      tabs.push(tab);
    }
    tab.shoots.push({category, title: shootTitle(category.name, type)});
  }
  return tabs;
}

// "Huwelijk G&M" under the tab "Huwelijk" -> "G&M"
function shootTitle(categoryName: string, type: string): string {
  return categoryName.toLowerCase().startsWith(`${type.toLowerCase()} `)
    ? categoryName.slice(type.length + 1)
    : categoryName;
}

// lightgallery.css is a separate, non-injected style bundle (see angular.json) so it stays out of
// the global stylesheet that every page loads
function loadLightgalleryStyles(document: Document) {
  if (document.getElementById('lightgallery-styles')) return;
  const link = document.createElement('link');
  link.id = 'lightgallery-styles';
  link.rel = 'stylesheet';
  link.href = 'lightgallery.css';
  document.head.appendChild(link);
}
