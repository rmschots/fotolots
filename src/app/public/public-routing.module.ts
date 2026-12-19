import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { PublicComponent } from './public.component';
import { HomeComponent } from './home/home.component';
import { PortfolioComponent } from './portfolio/portfolio.component';
import { DienstenComponent } from './diensten/diensten.component';
import { ContactComponent } from './contact/contact.component';
import { OverMijComponent } from './over-mij/over-mij.component';
import { NotFoundComponent } from './not-found/not-found.component';

const routes: Routes = [{
  path: '',
  component: PublicComponent,
  children: [
    {
      path: '',
      pathMatch: 'full',
      title: 'Fotolots - Fotografie door Charlotte Mangelschots',
      component: HomeComponent,
      data: {description: 'Fotografie door Charlotte Mangelschots uit Brugge: huwelijken, familieshoots, feesten en bedrijfsreportages. Ook als cadeaubon.'}
    }, {
      path: 'portfolio',
      title: 'Portfolio - Fotolots',
      component: PortfolioComponent,
      data: {description: 'Reportages van huwelijken, gezinnen, feesten en bedrijven door Fotolots, fotografie van Charlotte Mangelschots.'}
    },
    {
      path: 'over-mij',
      title: 'Over mij - Fotolots',
      component: OverMijComponent,
      data: {description: 'Maak kennis met Charlotte Mangelschots uit Brugge, de fotograaf achter Fotolots.'}
    },
    {
      path: 'diensten',
      title: 'Diensten - Fotolots',
      component: DienstenComponent,
      data: {description: 'Fotoreportages voor huwelijk, familie, feest en bedrijf, met wat inbegrepen is en wat het kost. Ook als cadeaubon.'}
    },
    {
      path: 'contact',
      title: 'Contact - Fotolots',
      component: ContactComponent,
      data: {description: 'Contacteer Fotolots via telefoon, WhatsApp, e-mail of Instagram.'}
    },
    {
      // the server answers every path with index.html, so unknown URLs end up here; noindex keeps them out of
      // search results since the status code is still 200
      path: '**',
      title: 'Pagina niet gevonden - Fotolots',
      component: NotFoundComponent,
      data: {noindex: true}
    }
  ]
}];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule]
})
export class PublicRoutingModule {
}
