import { expect, it, describe, expectTypeOf, assert } from "vite-plus/test";
import { makeMigrate, MigrationError, withVersion } from "../src/index.ts";
import { z } from "zod";

describe("withVersion", () => {
  it("should build the correct type (one schema)", () => {
    const user = withVersion(
      // v0.1.0 - initial schema
      z.object({
        $version: z.literal("0.1.0"),
        name: z.string(),
      }),
    );

    expectTypeOf<z.infer<typeof user>>().toEqualTypeOf<{ $version: "0.1.0"; name: string }>();
  });

  it("should build the correct type (multiple schemas)", () => {
    const user = withVersion(
      // v0.1.0 - initial schema
      z.object({
        $version: z.literal("0.1.0"),
        name: z.string(),
      }),
      // v0.2.0 - add surname
      z.object({
        $version: z.literal("0.2.0"),
        name: z.string(),
        surname: z.string().optional(),
      }),
    );
    type User = z.infer<typeof user>;

    expectTypeOf<User>().toEqualTypeOf<
      { $version: "0.1.0"; name: string } | { $version: "0.2.0"; name: string; surname?: string }
    >();
  });

  it("should require the $version key", () => {
    withVersion(
      // @ts-expect-error
      z.object({
        name: z.string(),
        surname: z.string().optional(),
      }),
    );
  });
});

describe("makeMigrate", () => {
  const user = withVersion(
    // v0.1.0 - initial schema
    z.object({
      $version: z.literal("0.1.0"),
      name: z.string(),
    }),
    // v0.2.0 - add surname
    z.object({
      $version: z.literal("0.2.0"),
      name: z.string(),
      surname: z.string().optional(),
    }),
    // v0.3.0 - add surname
    z.object({
      $version: z.literal("0.3.0"),
      name: z.string(),
      surname: z.string(),
    }),
  );
  type UserV1 = Extract<z.infer<typeof user>, { $version: "0.1.0" }>;
  type UserV2 = Extract<z.infer<typeof user>, { $version: "0.2.0" }>;
  type UserV3 = Extract<z.infer<typeof user>, { $version: "0.3.0" }>;
  type Result<T> =
    | { success: true; data: T }
    | { success: false; kind: "MigrationError"; error: MigrationError }
    | { success: false; kind: "ValidationError"; error: z.ZodError<unknown> };

  it("should require migration plans", () => {
    makeMigrate(user, {
      // @ts-expect-error
      yolo: () => {},
      "0.1.0 -> 0.2.0": (current) => ({ name: current.name, surname: "yolo" }),
      "0.2.0 -> 0.3.0": (current) => ({
        name: current.name,
        surname: current.surname ?? "default",
      }),
    });
  });

  it("should migrate v1 to v3", () => {
    const safeParseAndMigrate = makeMigrate(user, {
      "0.1.0 -> 0.2.0": (current) => ({ name: current.name, surname: "from v2" }),
      "0.2.0 -> 0.3.0": (current) => ({
        name: current.name,
        surname: current.surname ?? "from v3",
      }),
    });

    const oldUser: UserV1 = { $version: "0.1.0", name: "Nicolas" };
    const migratedUser = safeParseAndMigrate(oldUser);

    expectTypeOf(migratedUser).toEqualTypeOf<Result<UserV3>>();
    assert(migratedUser.success);
    expect(migratedUser.data).toEqual({
      $version: "0.3.0",
      name: "Nicolas",
      surname: "from v2",
    });
  });
  it("should migrate v2 to v3", () => {
    const safeParseAndMigrate = makeMigrate(user, {
      "0.1.0 -> 0.2.0": (current) => ({ name: current.name, surname: "from v2" }),
      "0.2.0 -> 0.3.0": (current) => ({
        name: current.name,
        surname: current.surname ?? "from v3",
      }),
    });

    const oldUser: UserV2 = { $version: "0.2.0", name: "Nicolas" };
    const migratedUser = safeParseAndMigrate(oldUser);
    expectTypeOf(migratedUser).toEqualTypeOf<Result<UserV3>>();
    assert(migratedUser.success);
    expect(migratedUser.data).toEqual({
      $version: "0.3.0",
      name: "Nicolas",
      surname: "from v3",
    });
  });
  it("should throw error if the object is not valid", () => {
    const safeParseAndMigrate = makeMigrate(user, {
      "0.1.0 -> 0.2.0": (current) => ({ name: current.name, surname: "from v2" }),
      "0.2.0 -> 0.3.0": (current) => ({
        name: current.name,
        surname: current.surname ?? "from v3",
      }),
    });

    const futureUser = { $version: "1.0.0", name: "Nicolas" };
    const migratedUser = safeParseAndMigrate(futureUser);
    expectTypeOf(migratedUser).toEqualTypeOf<Result<UserV3>>();
    assert(migratedUser.success === false);
    expect(migratedUser.error.name).toEqual("ZodError");
  });
  it("should throw error if the migration is not possible", () => {
    const safeParseAndMigrate = makeMigrate(user, {
      "0.1.0 -> 0.2.0": (current) => ({ name: current.name, surname: "from v2" }),
      "0.2.0 -> 0.3.0": () => {
        throw new MigrationError("No auto migration");
      },
    });

    const futureUser = { $version: "0.1.0", name: "Nicolas" };
    const migratedUser = safeParseAndMigrate(futureUser);
    expectTypeOf(migratedUser).toEqualTypeOf<Result<UserV3>>();
    assert(migratedUser.success === false);
    expect(migratedUser.error.name).toEqual("MigrationError");
  });
});
