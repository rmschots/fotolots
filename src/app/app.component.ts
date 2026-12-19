import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { SeoService } from './shared/seo.service';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false
})
export class AppComponent {
  title = 'fotolots';

  constructor() {
    inject(SeoService).start();
  }
}
