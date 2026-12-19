import { inject, Injectable } from '@angular/core';
import { Firestore } from 'firebase/firestore';
import { Observable } from 'rxjs';
import { FIRESTORE, readPageData } from '../../shared/firestore';

@Injectable()
export class PageService {

  readonly #firestore: Firestore = inject(FIRESTORE);

  readPageData<T extends { [x: string]: any; }>(pageName: string): Observable<T> {
    return readPageData<T>(this.#firestore, pageName);
  }
}
