import { ChangeDetectionStrategy, Component } from '@angular/core';
import { FormControl, FormGroup } from '@angular/forms';
import { BaseAdminComponent } from '../utils/base-admin-page.component';
import { ContactPage } from '../../shared/page';

type ContactPageForm = {
  description: FormControl<string>;
  phone: FormControl<string>;
  email: FormControl<string>;
  instagram: FormControl<string>;
  vatNumber: FormControl<string>;
};

@Component({
  selector: 'app-admin-contact',
  templateUrl: './admin-contact.component.html',
  styleUrl: './admin-contact.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false
})
export class AdminContactComponent extends BaseAdminComponent<ContactPage, ContactPageForm> {
  override prepareFormGroupForData(data: ContactPage): void {
  }

  override initFormGroup(): FormGroup<ContactPageForm> {
    return new FormGroup<ContactPageForm>({
      description: new FormControl<string>('', {nonNullable: true}),
      phone: new FormControl<string>('', {nonNullable: true}),
      email: new FormControl<string>('', {nonNullable: true}),
      instagram: new FormControl<string>('', {nonNullable: true}),
      vatNumber: new FormControl<string>('', {nonNullable: true})
    });
  }

  override getPageName(): string {
    return 'contact';
  }
}
