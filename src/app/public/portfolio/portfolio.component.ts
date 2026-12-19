import { ChangeDetectionStrategy, Component, DOCUMENT, HostListener, inject, signal } from '@angular/core';
import { PageService } from '../services/page.service';
import { PortfolioPage, PortfolioPageCategory } from '../../shared/page';
import { map } from 'rxjs';
import '@appnest/masonry-layout';
import { LightGallerySettings } from 'lightgallery/lg-settings';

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

  constructor() {
    loadLightgalleryStyles(inject(DOCUMENT));
  }

  generateUrlSmall(category: string, pictureId: string) {
    return `https://firebasestorage.googleapis.com/v0/b/fotolots.appspot.com/o/portfolio%2F${category.toLowerCase()}%2Fresized%2F${pictureId}_150x150.avif?alt=media`;
  }

  generateUrlMedium(category: string, pictureId: string) {
    return `https://firebasestorage.googleapis.com/v0/b/fotolots.appspot.com/o/portfolio%2F${category.toLowerCase()}%2Fresized%2F${pictureId}_600x900.avif?alt=media`;
  }

  generateUrlBig(category: string, pictureId: string) {
    return `https://firebasestorage.googleapis.com/v0/b/fotolots.appspot.com/o/portfolio%2F${category.toLowerCase()}%2Fresized%2F${pictureId}_1920x1920.avif?alt=media`;
  }

  generateUrlHuge(category: string, pictureId: string) {
    return `https://firebasestorage.googleapis.com/v0/b/fotolots.appspot.com/o/portfolio%2F${category.toLowerCase()}%2Fresized%2F${pictureId}_5000x5000.avif?alt=media`;
  }

  settings: LightGallerySettings = {
    counter: false,
    selector: '.item',
    download: false
  };

  @HostListener('window:resize')
  onResize() {
    let value = this.determineColumnCount();
    console.log(value)
    this.columns.set(value);
  }

  private determineColumnCount(): number {
    return Math.ceil(window.innerWidth / 600);
  }

  generateAlternativeUrl(category: string, pictureId: string): (currentUrl: string) => string {
    return (currentUrl: string) => {
      if (currentUrl === this.generateUrlHuge(category, pictureId)) {
        return this.generateUrlBig(category, pictureId);
      } else if (currentUrl === this.generateUrlBig(category, pictureId)) {
        return this.generateUrlMedium(category, pictureId);
      } else if (currentUrl === this.generateUrlMedium(category, pictureId)) {
        return this.generateUrlSmall(category, pictureId);
      }
      return '/assets/processing.png';
    };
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
