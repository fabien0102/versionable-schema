import { z, ZodError, ZodUnion, type ZodLiteral, type ZodObject } from "zod";

/**
 * Migration error
 *
 * Trigger custom migration error.
 *
 * @example
 * ```ts
 * makeMigrate(user, {
 *  "0.2.0 -> 1.0.0": (current) => {
 *    if (!current.myField) {
 *      throw new MigrationError("`myField` is mandatory since v1.0.0");
 *    }
 *    return current
 *  },
 * ```
 */
export class MigrationError extends Error {
  name = "MigrationError";
}

export type VersionedZodObject = ZodObject<{ $version: ZodLiteral<string> }>;

/**
 * Declare zod schemas with versions
 *
 * @param schemas
 * @returns
 */
export function withVersion<Schemas extends VersionedZodObject[]>(...schemas: Schemas) {
  return z.union(schemas);
}

/**
 * Provide migration plans to your versionned schemas.
 *
 * @param versionedSchema
 * @param migrationPlans
 *
 * @example
 * ```ts
 * const safeParseAndMigrate = makeMigrate(user, {
 *   "0.1.0 -> 0.2.0": (current) => ({ name: current.name, surname: "from v2" }),
 *   "0.2.0 -> 0.3.0": (current) => ({
 *    name: current.name,
 *    surname: current.surname ?? "from v3",
 *   }),
 * });
 *
 * const migratedUser = safeParseAndMigrate(user);
 * ```
 */
export function makeMigrate<Schemas extends VersionedZodObject[]>(
  versionedSchema: ZodUnion<Schemas>,
  migrationPlans: MigrationPlans<Schemas>,
): (
  data: unknown,
) =>
  | { success: true; data: z.output<Latest<Schemas>> }
  | { success: false; kind: "MigrationError"; error: MigrationError }
  | { success: false; kind: "ValidationError"; error: z.ZodError };
export function makeMigrate(
  versionedSchema: ZodUnion<VersionedZodObject[]>,
  migrationPlans: Record<string, (current: object) => object>,
) {
  const schemas = versionedSchema.options;

  return (data: unknown) => {
    try {
      const parsed = versionedSchema.parse(data);
      const start = schemas.findIndex((schema) => versionOf(schema) === parsed.$version);

      return {
        success: true,
        data: schemas.slice(start + 1).reduce((current, nextSchema) => {
          const step = `${current.$version} -> ${versionOf(nextSchema)}`;
          const plan = migrationPlans[step];
          return nextSchema.parse({ ...plan(current), $version: versionOf(nextSchema) });
        }, parsed),
      };
    } catch (error: unknown) {
      if (error instanceof ZodError) {
        return {
          success: false,
          kind: "ValidationError",
          error,
        };
      }
      if (error instanceof MigrationError) {
        return {
          success: false,
          kind: "MigrationError",
          error,
        };
      }
      throw error;
    }
  };
}

function versionOf(schema: VersionedZodObject) {
  return schema.shape.$version.value;
}

type Latest<Schemas extends VersionedZodObject[]> = Schemas extends [
  ...VersionedZodObject[],
  infer Last extends VersionedZodObject,
]
  ? Last
  : never;

type VersionOf<Schema extends VersionedZodObject> = z.output<Schema>["$version"];

type MigrationPlans<Schemas extends VersionedZodObject[]> = Schemas extends [
  infer Current extends VersionedZodObject,
  infer Next extends VersionedZodObject,
  ...infer Rest extends VersionedZodObject[],
]
  ? {
      [Step in `${VersionOf<Current>} -> ${VersionOf<Next>}`]: (
        current: Omit<z.output<Current>, "$version">,
      ) => Omit<z.output<Next>, "$version">;
    } & MigrationPlans<[Next, ...Rest]>
  : Record<never, never>;
