import { afterNextRender, ChangeDetectionStrategy, Component, inject, Injector } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { tap } from 'rxjs';
import { PageService } from '../services/page.service';
import { DienstenPage } from '../../shared/page';
import {
  dienstAnchor,
  dienstImageFallback,
  dienstImageSrcset,
  dienstImageUrlBig,
  dienstImageUrlSmall
} from '../shared/dienst-image';

@Component({
  selector: 'app-diensten',
  templateUrl: './diensten.component.html',
  styleUrl: './diensten.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false
})
export class DienstenComponent {
  #pageService: PageService = inject(PageService);
  #route = inject(ActivatedRoute);
  #injector = inject(Injector);
  #scrolledToFragment = false;

  // the services are only on the page once the data is there, so the router can't scroll to /diensten#familie itself
  pageData$ = this.#pageService.readPageData<DienstenPage>('diensten').pipe(
    tap(() => afterNextRender(() => this.#scrollToFragment(), {injector: this.#injector}))
  );

  generateUrlSmall = dienstImageUrlSmall;
  generateUrlBig = dienstImageUrlBig;
  generateAlternativeUrl = dienstImageFallback;
  generateSrcset = dienstImageSrcset;
  anchor = dienstAnchor;

  #scrollToFragment() {
    const fragment = this.#route.snapshot.fragment;
    if (this.#scrolledToFragment || !fragment) return;
    this.#scrolledToFragment = true;
    document.getElementById(fragment)?.scrollIntoView();
  }
}
