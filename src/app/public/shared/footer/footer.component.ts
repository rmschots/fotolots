import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { PageService } from '../../services/page.service';
import { ContactPage } from '../../../shared/page';
import { contactLinks } from '../contact-links';

@Component({
  selector: 'app-footer',
  templateUrl: './footer.component.html',
  styleUrl: './footer.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false
})
export class FooterComponent {
  #pageService: PageService = inject(PageService);
  contact$ = this.#pageService.readPageData<ContactPage>('contact');
  contactLinks = contactLinks;
  year = new Date().getFullYear();
}
