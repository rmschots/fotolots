import { ChangeDetectionStrategy, ChangeDetectorRef, Component, computed, inject, input, signal } from '@angular/core';

@Component({
  selector: 'app-optimized-image',
  templateUrl: './optimized-image.component.html',
  styleUrl: './optimized-image.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false
})
export class OptimizedImageComponent {
  #cdr = inject(ChangeDetectorRef);
  src = input.required<string>();
  alt = input.required<string>();
  placeholderSrc = input.required<string>();
  // optional: lets the browser pick a smaller size where it is sharp enough
  srcset = input('');
  sizes = input('');
  objectFit = input<'cover' | 'contain'>('contain');
  loaded = signal(false);
  placeHolderLoaded = signal(false);
  generateAlternativeUrlFn = input.required<(currentUrl: string) => string>();
  placeholderHidden = computed(() => this.loaded() || !this.placeHolderLoaded());

  constructor() {
    this.lazyLoadImage();
  }

  lazyLoadImage() {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          const img = entry.target as HTMLImageElement;
          if (img.dataset['srcset']) {
            img.sizes = img.dataset['sizes'] ?? '';
            img.srcset = img.dataset['srcset'];
          }
          img.src = img.dataset['src'] ?? '';
          observer.unobserve(img);
          this.#cdr.detectChanges();
        }
      });
    });

    setTimeout(() => {
      const img = document.querySelector(`img[data-src="${this.src()}"]`);
      if (img) observer.observe(img);
    }, 0);
  }

  onImageLoad() {
    this.loaded.set(true);
    this.#cdr.detectChanges();
  }

  onPlaceHolderLoad() {
    this.placeHolderLoaded.set(true);
  }

  onImageError(event: ErrorEvent) {
    // a size that isn't there yet (the resize extension is still busy after an upload): drop the srcset and try the
    // next smaller size of the one that failed
    const img = event.target as HTMLImageElement;
    const failedUrl = img.currentSrc || img.src;
    img.removeAttribute('srcset');
    img.removeAttribute('sizes');
    img.src = this.generateAlternativeUrlFn()(failedUrl);
  }
}
