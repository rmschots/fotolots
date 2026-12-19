import { Injectable } from '@angular/core';
import { FormGroup } from '@angular/forms';

// The admin pages' forms, to warn before leaving with changes that aren't saved yet
@Injectable()
export class UnsavedChangesService {
  #forms = new Set<FormGroup>();

  register(form: FormGroup): () => void {
    this.#forms.add(form);
    return () => this.#forms.delete(form);
  }

  hasUnsavedChanges(): boolean {
    return [...this.#forms].some(form => form.dirty);
  }

  // true when there is nothing to lose or the user agrees to lose it
  confirmLeave(): boolean {
    return !this.hasUnsavedChanges() || confirm('Er zijn wijzigingen die nog niet opgeslagen zijn. Toch doorgaan?');
  }
}
