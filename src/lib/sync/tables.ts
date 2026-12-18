import { z } from 'zod';

/**
 * Tablas sincronizadas con caché optimista, cola sin conexión y Realtime.
 * Cada fila lleva id (generado en el cliente), couple_id y updated_at.
 */
const base = {
  id: z.uuid(),
  couple_id: z.uuid(),
  created_by: z.uuid(),
  created_at: z.string(),
  updated_at: z.string(),
};

export const listSchema = z.object({
  ...base,
  title: z.string(),
  kind: z.enum(['shopping', 'todo', 'date_ideas', 'other']),
  position: z.number(),
});
export type ListRow = z.infer<typeof listSchema>;

export const listItemSchema = z.object({
  ...base,
  list_id: z.uuid(),
  text: z.string(),
  done: z.boolean(),
  done_by: z.uuid().nullable(),
  done_at: z.string().nullable(),
  position: z.number(),
});
export type ListItemRow = z.infer<typeof listItemSchema>;

export const importantDateSchema = z.object({
  ...base,
  title: z.string(),
  kind: z.enum(['anniversary', 'birthday', 'special']),
  event_date: z.string(),
  yearly: z.boolean(),
  remind_same_day: z.boolean(),
  remind_day_before: z.boolean(),
  remind_week_before: z.boolean(),
  notes: z.string().nullable(),
});
export type ImportantDateRow = z.infer<typeof importantDateSchema>;

export const moodSchema = z.object({
  ...base,
  mood_date: z.string(),
  emoji: z.string(),
  note: z.string().nullable(),
});
export type MoodRow = z.infer<typeof moodSchema>;

export const memorySchema = z.object({
  ...base,
  image_path: z.string(),
  thumb_path: z.string(),
  width: z.number(),
  height: z.number(),
  caption: z.string().nullable(),
  taken_on: z.string(),
});
export type MemoryRow = z.infer<typeof memorySchema>;

export interface SyncTables {
  lists: ListRow;
  list_items: ListItemRow;
  important_dates: ImportantDateRow;
  moods: MoodRow;
  memories: MemoryRow;
}
export type SyncTable = keyof SyncTables;
export type AnyRow = SyncTables[SyncTable];

interface TableConfig {
  schema: z.ZodType;
  /** Columnas para la consulta inicial. */
  columns: string;
  /** Filtro adicional de la consulta inicial (p. ej. solo ánimos recientes). */
  sinceDays?: { column: string; days: number };
}

export const TABLES: Record<SyncTable, TableConfig> = {
  lists: { schema: listSchema, columns: '*' },
  list_items: { schema: listItemSchema, columns: '*' },
  important_dates: { schema: importantDateSchema, columns: '*' },
  moods: { schema: moodSchema, columns: '*', sinceDays: { column: 'mood_date', days: 60 } },
  memories: { schema: memorySchema, columns: '*' },
};

export const SYNC_TABLES = Object.keys(TABLES) as SyncTable[];

export const syncKeys = {
  table: (table: SyncTable, coupleId: string) => ['sync', table, coupleId] as const,
};
