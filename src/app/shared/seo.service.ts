import { DOCUMENT, inject, Injectable } from '@angular/core';
import { Meta } from '@angular/platform-browser';
import { ActivatedRouteSnapshot, NavigationEnd, Router, TitleStrategy } from '@angular/router';
import { filter } from 'rxjs';

const SITE_URL = 'https://fotolots.be';
const DEFAULT_TITLE = 'Fotolots';
// index.html has the same text, for crawlers and link previews that don't run JavaScript
const DEFAULT_DESCRIPTION = 'Fotografie door Charlotte Mangelschots uit Brugge: huwelijken, familieshoots, feesten en bedrijfsreportages. Ook als cadeaubon.';

// Keeps the description, Open Graph tags, canonical URL and robots tag in line with the current route:
// a route's data can hold a `description`, and `noindex: true` keeps it out of search results.
@Injectable({providedIn: 'root'})
export class SeoService {
  #router = inject(Router);
  #meta = inject(Meta);
  #titleStrategy = inject(TitleStrategy);
  #document = inject(DOCUMENT);

  start() {
    this.#router.events
      .pipe(filter(event => event instanceof NavigationEnd))
      .subscribe(() => this.#update());
  }

  #update() {
    const snapshot = this.#router.routerState.snapshot;
    const route = deepestChild(snapshot.root);
    const title = this.#titleStrategy.buildTitle(snapshot) ?? DEFAULT_TITLE;
    const description: string = route.data['description'] ?? DEFAULT_DESCRIPTION;
    const url = SITE_URL + this.#router.url.split(/[?#]/)[0];

    this.#meta.updateTag({name: 'description', content: description});
    this.#meta.updateTag({property: 'og:title', content: title});
    this.#meta.updateTag({property: 'og:description', content: description});
    this.#meta.updateTag({property: 'og:url', content: url});
    this.#canonicalLink().href = url;
    if (route.data['noindex']) {
      this.#meta.updateTag({name: 'robots', content: 'noindex'});
    } else {
      this.#meta.removeTag('name="robots"');
    }
  }

  #canonicalLink(): HTMLLinkElement {
    let link = this.#document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) {
      link = this.#document.createElement('link');
      link.rel = 'canonical';
      this.#document.head.appendChild(link);
    }
    return link;
  }
}

function deepestChild(route: ActivatedRouteSnapshot): ActivatedRouteSnapshot {
  return route.firstChild ? deepestChild(route.firstChild) : route;
}
