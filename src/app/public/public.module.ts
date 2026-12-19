import { CUSTOM_ELEMENTS_SCHEMA, inject, NgModule } from '@angular/core';

import { PublicRoutingModule } from './public-routing.module';
import { PublicComponent } from './public.component';
import { SharedModule } from '../shared/shared.module';
import { PortfolioComponent } from './portfolio/portfolio.component';
import { ContactComponent } from './contact/contact.component';
import { MatMenuModule } from '@angular/material/menu';
import { HomeComponent } from './home/home.component';
import { MatListModule } from '@angular/material/list';
import { DienstenComponent } from './diensten/diensten.component';
import { OverMijComponent } from './over-mij/over-mij.component';
import { PageService } from './services/page.service';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatIconModule, MatIconRegistry } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { LightgalleryModule } from 'lightgallery/angular';
import { MatTabsModule } from '@angular/material/tabs';
import { OptimizedImageComponent } from './shared/optimized-image/optimized-image.component';
import { FooterComponent } from './shared/footer/footer.component';
import { LoadingPlaceholderComponent } from './shared/loading-placeholder/loading-placeholder.component';
import { NotFoundComponent } from './not-found/not-found.component';


@NgModule({
  declarations: [
    PublicComponent,
    HomeComponent,
    PortfolioComponent,
    ContactComponent,
    DienstenComponent,
    OverMijComponent,
    OptimizedImageComponent,
    FooterComponent,
    LoadingPlaceholderComponent,
    NotFoundComponent
  ],
  imports: [
    SharedModule,
    PublicRoutingModule,
    MatMenuModule,
    MatListModule,
    MatToolbarModule,
    MatIconModule,
    MatButtonModule,
    MatCardModule,
    MatTabsModule,
    LightgalleryModule
  ],
  providers: [PageService],
  schemas: [CUSTOM_ELEMENTS_SCHEMA]
})
export class PublicModule {
  constructor() {
    // index.html loads the Material Symbols font with only the icons the site uses
    inject(MatIconRegistry).setDefaultFontSetClass('material-symbols-outlined', 'mat-ligature-font');
  }
}
