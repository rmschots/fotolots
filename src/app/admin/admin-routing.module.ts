import { inject, NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { AdminComponent } from './admin.component';
import { UnsavedChangesService } from './services/unsaved-changes.service';

const routes: Routes = [{
  path: '',
  title: 'Admin - Fotolots',
  component: AdminComponent,
  data: {noindex: true},
  // leaving /admin, e.g. with the home button in the toolbar, with changes that aren't saved yet
  canDeactivate: [() => inject(UnsavedChangesService).confirmLeave()]
}];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule]
})
export class AdminRoutingModule {
}
