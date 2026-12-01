export const FIELD_TYPES = ["text", "number", "date", "boolean", "select"] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export interface FieldSchema {
  id: string;
  subCategoryId: string;
  fieldName: string;
  fieldLabel: string;
  fieldType: FieldType;
  fieldOptions: { values: string[] } | null;
  isRequired: boolean;
  isSearchable: boolean;
  defaultValue: string | null;
  helpText: string | null;
  sortOrder: number;
}

export interface FieldSchemaCreate {
  subCategoryId: string;
  fieldName: string;
  fieldLabel: string;
  fieldType: FieldType;
  fieldOptions?: { values: string[] } | null;
  isRequired?: boolean;
  helpText?: string | null;
  sortOrder?: number;
}

export interface FieldSchemaUpdate {
  fieldLabel?: string;
  fieldOptions?: { values: string[] } | null;
  isRequired?: boolean;
  helpText?: string | null;
  sortOrder?: number;
}
