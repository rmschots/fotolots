import { Component, computed, HostListener, inject, OnInit, signal, WritableSignal, ChangeDetectionStrategy } from '@angular/core';
import { of } from 'rxjs';
import { Auth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, signOut } from '@angular/fire/auth';
import { environment } from '../../environments/environment';
import { UnsavedChangesService } from './services/unsaved-changes.service';


@Component({
  selector: 'app-admin',
  templateUrl: './admin.component.html',
  styleUrl: './admin.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false
})
export class AdminComponent implements OnInit {
  #auth: Auth = inject(Auth);
  #unsavedChanges = inject(UnsavedChangesService);

  userEmail: WritableSignal<string | undefined> = signal(undefined);
  isLoggedIn = computed(() => !!this.userEmail());
  authStateLoaded = signal(false);

  ngOnInit(): void {
    this.initAuth();
  }

  signInWithGoogle() {
    return of(this.signIn()).subscribe({
      next: () => {
        console.log('signing in...');
      },
      error: err => {
        console.error('signIn', err);
      }
    });
  }

  // closing or reloading the tab with changes that aren't saved yet
  @HostListener('window:beforeunload', ['$event'])
  warnBeforeUnload(event: BeforeUnloadEvent) {
    if (this.#unsavedChanges.hasUnsavedChanges()) {
      event.preventDefault();
    }
  }

  signOut() {
    if (!this.#unsavedChanges.confirmLeave()) return;
    signOut(this.#auth).then(() => {
      console.log('successfully signed out');
    });
  }

  private initAuth() {
    this.#auth.authStateReady().then(() => {
      this.authStateLoaded.set(true);
    })
    this.#auth.onAuthStateChanged(value => {
        console.log('authStateChanged', value);
        if (value?.email === null) {
          throw Error('email is null');
        }
        this.userEmail.set(value?.email);
      },
      error => {
        console.error('authStateChanged error', error);
      });
  }

  private signIn() {
    switch (environment.signInMethod) {
      case 'redirect':
        return signInWithRedirect(this.#auth, new GoogleAuthProvider());
      case 'popup':
        return signInWithPopup(this.#auth, new GoogleAuthProvider());
      default:
        throw Error('invalid signInMethod');
    }
  }
}
