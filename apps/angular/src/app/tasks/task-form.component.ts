import { Component, computed, inject, input, OnInit, output, signal } from '@angular/core';
import { format } from 'date-fns';
import { TaskTypesService } from '../core/task-types.service';
import { ContactPickerComponent } from '../shared/contact-picker.component';
import { SelectComboboxComponent } from '../shared/select-combobox.component';

export interface TaskFormInitial {
  text: string | null;
  /** ISO timestamp. Always present: the form never leaves the due date empty. */
  due_date: string;
  /** Left undefined, the form proposes 'none'. Null stays null and fails validation. */
  type?: string | null;
  contact_id: number | null;
}

export interface TaskFormValues {
  text: string;
  due_date: string;
  type: string;
  contact_id: number | null;
}

const DATETIME_LOCAL_FORMAT = "yyyy-MM-dd'T'HH:mm";
const DEFAULT_TYPE = 'none';

/**
 * Task fields and validation. Port of src/components/atomic-crm/tasks/TaskFormContent.tsx.
 * Validation lives only in the form (R-TASKS-01, R-TASKS-21): the database accepts nulls.
 */
@Component({
  selector: 'app-task-form',
  imports: [ContactPickerComponent, SelectComboboxComponent],
  templateUrl: './task-form.component.html',
})
export class TaskFormComponent implements OnInit {
  readonly initial = input.required<TaskFormInitial>();
  readonly selectContact = input(false);

  readonly submitted = output<TaskFormValues>();

  private readonly taskTypes = inject(TaskTypesService);

  protected readonly text = signal<string | null>(null);
  protected readonly dueDateIso = signal<string | null>(null);
  protected readonly type = signal<string | null>(DEFAULT_TYPE);
  protected readonly contactId = signal<number | null>(null);
  protected readonly submitAttempted = signal(false);

  protected readonly typeOptions = computed(() => this.taskTypes.taskTypes());

  /** Shown in the input; an empty input keeps the previous value in dueDateIso (R-TASKS-01). */
  protected readonly dueDateInput = computed(() => {
    const iso = this.dueDateIso();
    return iso === null ? '' : format(new Date(iso), DATETIME_LOCAL_FORMAT);
  });

  protected readonly textMissing = computed(() => !this.text());
  protected readonly contactMissing = computed(
    () => this.selectContact() && this.contactId() === null,
  );
  protected readonly typeMissing = computed(() => !this.type());

  ngOnInit(): void {
    const initial = this.initial();
    this.text.set(initial.text);
    this.dueDateIso.set(initial.due_date);
    this.type.set(initial.type === undefined ? DEFAULT_TYPE : initial.type);
    this.contactId.set(initial.contact_id);
  }

  protected onTextInput(event: Event): void {
    this.text.set((event.target as HTMLTextAreaElement).value);
  }

  protected onDueDateInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    if (value === '') return;
    this.dueDateIso.set(new Date(value).toISOString());
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    this.submitAttempted.set(true);
    const text = this.text();
    const type = this.type();
    const contactId = this.contactId();
    const dueDate = this.dueDateIso();
    if (!text || !type || dueDate === null) return;
    if (this.selectContact() && contactId === null) return;
    this.submitted.emit({ text, due_date: dueDate, type, contact_id: contactId });
  }
}
