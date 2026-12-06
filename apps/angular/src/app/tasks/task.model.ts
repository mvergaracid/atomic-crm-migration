/**
 * A row of the `tasks` table, as returned by the API with the embedded contact.
 * Every column except id, contact_id and created_at accepts null in the database.
 */
export interface Task {
  id: number;
  contact_id: number;
  type: string | null;
  text: string | null;
  due_date: string | null;
  done_date: string | null;
  sales_id: number | null;
  created_at: string;
  contact?: TaskContact | null;
}

export interface TaskContact {
  id: number;
  first_name: string | null;
  last_name: string | null;
}

/** Columns a task create request sends. sales_id is always the signed-in salesperson. */
export interface NewTaskInput {
  text: string | null;
  contact_id: number;
  due_date: string;
  type: string | null;
  sales_id: number;
}

/** Columns a task update request may send. */
export type TaskPatch = Partial<Pick<Task, 'text' | 'due_date' | 'type' | 'done_date'>>;
