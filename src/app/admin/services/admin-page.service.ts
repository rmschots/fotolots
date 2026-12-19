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

  updatePageData(pageName: string, data: UpdateData<unknown>) {
    updateDoc(pageDocument(this.#firestore, pageName), data).then(() => {
      console.log('successfully updated');
    })
  }
}
