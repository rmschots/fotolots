import { inject, Injectable } from '@angular/core';
import { Firestore, UpdateData, updateDoc } from 'firebase/firestore';
import { Observable } from 'rxjs';
import { FIRESTORE, pageDocument, readPageData } from '../../shared/firestore';

@Injectable()
export class AdminPageService {
  readonly #firestore: Firestore = inject(FIRESTORE);

  readPageData<T extends { [x: string]: any; }>(pageName: string): Observable<T> {
    return readPageData<T>(this.#firestore, pageName);
  }

  // resolves once the server has the change
  updatePageData(pageName: string, data: UpdateData<unknown>): Promise<void> {
    return updateDoc(pageDocument(this.#firestore, pageName), data);
  }
}
