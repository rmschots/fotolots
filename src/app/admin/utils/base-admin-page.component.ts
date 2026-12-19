// noinspection JSNonASCIINames,NonAsciiCharacters

import { DestroyRef, inject, OnInit, signal } from '@angular/core';
import { AdminPageService } from '../services/admin-page.service';
import { UnsavedChangesService } from '../services/unsaved-changes.service';
import { AbstractControl, FormGroup, ɵFormGroupRawValue } from '@angular/forms';
import { MatSnackBar } from '@angular/material/snack-bar';
import { FirestoreError } from 'firebase/firestore';
import { UntilDestroy, untilDestroyed } from '@ngneat/until-destroy';

@UntilDestroy()
export abstract class BaseAdminComponent<T extends ɵFormGroupRawValue<FT>, FT extends {
  [K in keyof FT]: AbstractControl<unknown>;
} = any> implements OnInit {
  #adminPageService: AdminPageService = inject(AdminPageService);
  #unsavedChanges = inject(UnsavedChangesService);
  #snackBar = inject(MatSnackBar);
  #destroyRef = inject(DestroyRef);
  fg: FormGroup<FT> = this.initFormGroup();
  dataLoaded = signal(false);
  saving = signal(false);

  abstract initFormGroup(): FormGroup<FT>;

  abstract prepareFormGroupForData(data: T): void;

  abstract getPageName(): string;

  ngOnInit(): void {
    this.#destroyRef.onDestroy(this.#unsavedChanges.register(this.fg));
    this.#adminPageService.readPageData<T>(this.getPageName())
      .pipe(untilDestroyed((this)))
      .subscribe(data => {
        // a change from elsewhere doesn't overwrite edits that aren't saved yet
        if (this.fg.dirty) return;
        this.prepareFormGroupForData(data);
        // patchValue rather than setValue: documents saved before a field was added don't have it yet
        this.fg.patchValue(data);
        this.dataLoaded.set(true);
      });
  }

  async submitForm() {
    this.saving.set(true);
    try {
      await this.#adminPageService.updatePageData(this.getPageName(), this.fg.getRawValue());
      this.fg.markAsPristine();
      this.#snackBar.open('Opgeslagen', undefined, {duration: 2500});
    } catch (error) {
      this.#snackBar.open(`Opslaan mislukt: ${describeError(error)}`, 'Sluiten');
    } finally {
      this.saving.set(false);
    }
  }
}

function describeError(error: unknown): string {
  if (error instanceof FirestoreError && error.code === 'permission-denied') {
    return 'geen toestemming. Ben je aangemeld met het juiste account?';
  }
  return error instanceof Error ? error.message : String(error);
}
