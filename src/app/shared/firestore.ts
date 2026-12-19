import { inject, InjectionToken } from '@angular/core';
import { FirebaseApp } from '@angular/fire/app';
import {
  doc,
  DocumentData,
  DocumentReference,
  DocumentSnapshot,
  Firestore,
  initializeFirestore,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager
} from 'firebase/firestore';
import { distinctUntilChanged, filter, map, Observable } from 'rxjs';
import { isEqual } from 'lodash-es';

// Firestore is used directly instead of through @angular/fire/firestore: that wrapper imports
// @angular/fire/auth and @angular/fire/app-check, which would put the Auth and App Check SDKs
// in the initial bundle even though only the admin pages need Auth.
export const FIRESTORE = new InjectionToken<Firestore>('Firestore', {
  providedIn: 'root',
  factory: () => initializeFirestore(inject(FirebaseApp), {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
    }),
  })
});

export function pageDocument<T extends DocumentData>(firestore: Firestore, pageName: string) {
  return doc(firestore, 'pages', pageName) as DocumentReference<T>;
}

export function readPageData<T extends DocumentData>(firestore: Firestore, pageName: string): Observable<T> {
  return new Observable<DocumentSnapshot<T>>(subscriber => onSnapshot(pageDocument<T>(firestore, pageName), subscriber))
    .pipe(
      map(snapshot => snapshot.data()),
      filter((value): value is T => !!value),
      distinctUntilChanged((previous, current) => {
        return isEqual(previous, current);
      })
    );
}
