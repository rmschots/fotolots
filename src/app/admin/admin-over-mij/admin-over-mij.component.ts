import { ChangeDetectionStrategy, ChangeDetectorRef, Component, inject } from '@angular/core';
import { OVER_MIJ_FOLDER, showProcessingImage, storageImageUrl } from '../../shared/storage-image';
import { FormControl, FormGroup } from '@angular/forms';
import { OverMijPage } from '../../shared/page';
import { BaseAdminComponent } from '../utils/base-admin-page.component';
import { MatDialog } from '@angular/material/dialog';
import { UploadDialogComponent, UploadParams, UploadResult } from '../utils/upload-dialog/upload-dialog.component';

type OverMijPageForm = {
  description: FormControl<string>;
  imageId: FormControl<string>;
};

@Component({
  selector: 'app-admin-over-mij',
  templateUrl: './admin-over-mij.component.html',
  styleUrl: './admin-over-mij.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false
})
export class AdminOverMijComponent extends BaseAdminComponent<OverMijPage, OverMijPageForm> {
  #dialog: MatDialog = inject(MatDialog);
  #cdr: ChangeDetectorRef = inject(ChangeDetectorRef);

  override prepareFormGroupForData(_: OverMijPage): void {
  }

  override initFormGroup(): FormGroup<OverMijPageForm> {
    return new FormGroup<OverMijPageForm>({
      description: new FormControl<string>('', {nonNullable: true}),
      imageId: new FormControl<string>('', {nonNullable: true})
    });
  }

  override getPageName(): string {
    return 'overMij';
  }

  setImage() {
    const dialogRef = this.#dialog.open(UploadDialogComponent, {
      width: '500px',
      data: {
        path: OVER_MIJ_FOLDER,
        multi: false
      } as UploadParams
    });
    dialogRef.afterClosed().subscribe((results: UploadResult[]) => {
      if (results) {
        const picturesFormControl = this.fg.controls.imageId;
        picturesFormControl.setValue(results[0].id);
        picturesFormControl.markAsDirty();
        this.#cdr.detectChanges();
      }
    });
  }

  thumbnailUrl = (imageId: string) => storageImageUrl(OVER_MIJ_FOLDER, imageId, '150x150');
  showProcessingImage = showProcessingImage;
}
