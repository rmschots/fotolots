import { DOCUMENT, inject, Injectable } from '@angular/core';
import { Router, Scroll } from '@angular/router';
import { filter } from 'rxjs';

const GIVE_UP_AFTER_MS = 3000;

// The router restores the scroll position on Back right away, but the pages fill in from Firestore a moment later,
// so the page isn't tall enough yet and ends up higher than where the visitor left it. This scrolls to the saved
// position again each time the page changes height, until the visitor scrolls or GIVE_UP_AFTER_MS passes.
@Injectable({providedIn: 'root'})
export class ScrollRestorationService {
  #router = inject(Router);
  #document = inject(DOCUMENT);
  #cancel?: () => void;

  start() {
    this.#router.events
      .pipe(filter((event): event is Scroll => event instanceof Scroll))
      .subscribe(event => {
        this.#cancel?.();
        if (event.position) this.#restore(event.position);
      });
  }

  #restore([x, y]: [number, number]) {
    const window = this.#document.defaultView!;
    const root = this.#document.documentElement;
    // images above the saved position can still change the height after it is first reached
    const observer = new ResizeObserver(() => window.scrollTo(x, Math.min(y, root.scrollHeight - window.innerHeight)));
    const timeout = window.setTimeout(() => stop(), GIVE_UP_AFTER_MS);
    const stop = () => {
      observer.disconnect();
      window.clearTimeout(timeout);
      for (const type of ['wheel', 'touchstart', 'keydown']) window.removeEventListener(type, stop);
      this.#cancel = undefined;
    };
    for (const type of ['wheel', 'touchstart', 'keydown']) window.addEventListener(type, stop, {passive: true});
    observer.observe(this.#document.body);
    this.#cancel = stop;
  }
}
