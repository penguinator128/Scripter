/** Everything in one project. The words live in `script`, in the shape described by script/schema.ts. */
export interface Project {
  /** Never changes, even when the file is renamed or moved. Backups are filed under it. */
  id: string;
  script: unknown;
}
