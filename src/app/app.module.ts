import { NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';

import { AppRoutingModule } from './app-routing.module';
import { AppComponent } from './app.component';
import { SharedModule } from './shared/shared.module';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { initializeApp, provideFirebaseApp } from '@angular/fire/app';

@NgModule({
  declarations: [
    AppComponent
  ],
  imports: [
    BrowserModule,
    SharedModule,
    AppRoutingModule
  ],
  providers: [
    provideAnimationsAsync(),
    provideFirebaseApp(() => initializeApp({
      'projectId': 'fotolots',
      'appId': '1:1024185241823:web:4c66e2aa4dae35799e196a',
      'storageBucket': 'fotolots.appspot.com',
      'apiKey': 'AIzaSyDN_9DiVU6QJZIBJCmF7HStZ1BMPItsQMU',
      'authDomain': 'fotolots.be',
      'messagingSenderId': '1024185241823',
      'measurementId': 'G-S30T1JDV10'
    }))
  ],
  bootstrap: [AppComponent]
})
export class AppModule {
}
