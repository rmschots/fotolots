import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

const LINE_WIDTHS = [100, 94, 97, 88, 100, 72];

// Pale bars in the shape of the text (and optionally a photo) that a page shows once its data is in
@Component({
  selector: 'app-loading-placeholder',
  templateUrl: './loading-placeholder.component.html',
  styleUrl: './loading-placeholder.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false
})
export class LoadingPlaceholderComponent {
  lines = input(4);
  photo = input(false);
  lineWidths = computed(() => Array.from({length: this.lines()}, (_, index) => LINE_WIDTHS[index % LINE_WIDTHS.length]));
}
