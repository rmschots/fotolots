import { inject, NgModule } from '@angular/core';

import { AdminRoutingModule } from './admin-routing.module';
import { AdminComponent } from './admin.component';
import { SharedModule } from '../shared/shared.module';
import { MatTabsModule } from '@angular/material/tabs';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { AdminOverMijComponent } from './admin-over-mij/admin-over-mij.component';
import { ReactiveFormsModule } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { AdminPortfolioComponent } from './admin-portfolio/admin-portfolio.component';
import { AdminDienstenComponent } from './admin-diensten/admin-diensten.component';
import { AdminContactComponent } from './admin-contact/admin-contact.component';
import { AdminPageService } from './services/admin-page.service';
import { UnsavedChangesService } from './services/unsaved-changes.service';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { MatIconModule, MatIconRegistry } from '@angular/material/icon';
import { MatDialogModule } from '@angular/material/dialog';
import { UploadDialogComponent } from './utils/upload-dialog/upload-dialog.component';
import { MatListModule } from '@angular/material/list';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { AddCategoryDialogComponent } from './admin-portfolio/add-category-dialog/add-category-dialog.component';
import { DragDropModule } from '@angular/cdk/drag-drop';
import { AdminMaintenanceComponent } from './admin-maintenance/admin-maintenance.component';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { getAuth, provideAuth } from '@angular/fire/auth';
import { getStorage, provideStorage } from '@angular/fire/storage';


@NgModule({
  declarations: [
    AdminComponent,
    AdminOverMijComponent,
    AdminPortfolioComponent,
    AdminDienstenComponent,
    AdminContactComponent,
    UploadDialogComponent,
    AddCategoryDialogComponent,
    AdminMaintenanceComponent
  ],
  imports: [
    SharedModule,
    AdminRoutingModule,
    ReactiveFormsModule,

    MatToolbarModule,
    MatButtonModule,
    MatTabsModule,
    MatFormFieldModule,
    MatInputModule,
    MatCardModule,
    MatIconModule,
    MatDialogModule,
    MatListModule,
    MatProgressBarModule,
    MatProgressSpinnerModule,
    DragDropModule,
    MatSnackBarModule
  ],
  providers: [
    AdminPageService,
    UnsavedChangesService,
    // Only the admin pages need Auth and Storage, so keep them out of the initial bundle
    provideAuth(() => getAuth()),
    provideStorage(() => getStorage())
  ]
})
export class AdminModule {
  constructor() {
    // index.html loads the Material Symbols font with only the icons the site uses
    inject(MatIconRegistry).setDefaultFontSetClass('material-symbols-outlined', 'mat-ligature-font');
  }
}
