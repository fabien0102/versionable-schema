# Versionnable schemas

## Concept

The idea is simple, we want to be able to have different versions of a schema. They should be compatible and easy to maintain.

```json
{
  "$version": "0.1.0",
  "name": "bar"
}
```

Later in the software life, I want to add a property called "surname".

```json
{
  "$version": "0.2.0",
  "name": "bar",
  "surname": "foo"
}
```

The schemas are following semver, in the previous example, `surname` need to be optional or with a default value to be valid. Any breaking change will bump the major version.

This means that if my API is at version 0.10.0, it should accepts everything all 0.x.x versions, rolling all the migration at runtime.

Using semver, the client receiving data can easily know if the data they received can be used without update. As example if I’m on version 2.3.0 and I receive 2.4.0, I’m safe to continue, but if I got 3.0.0 I should request an app update to continue.

## Usage

```ts
import { withVersion, makeMigrate, MigrationError } from "./index.ts";
import { z } from "zod";

const user = withVersion(
  // v0.1.0 - initial schema
  z.object({
    $version: z.literal("0.1.0"),
    name: z.string(),
  }),
  // v0.2.0 - add `surname`
  z.object({
    $version: z.literal("0.2.0"),
    name: z.string(),
    surname: z.string().optional(),
  }),
  // v1.0.0 - make `surname` mandatory
  z.object({
    $version: z.literal("1.0.0"),
    name: z.string(),
    surname: z.string(),
  }),
);

// Migration maker, typescript will not compile until all version are there.
const safeParseAndMigrateUser = makeMigrate(user, {
  "0.1.0 -> 0.2.0": (current) => current,
  "0.2.0 -> 1.0.0": ({ surname, ...current }) => {
    if (!surname) {
      throw new MigrationError("surname is mandatory since v1");
    }
    return { ...current, surname };
  },
});

// How to extract types
type User = z.infer<typeof user>; // User_0_1_0 | User_0_2_0 | User_1_0_0
type User_0_1_0 = Extract<User, { $version: "0.1.0" }>;
type User_0_2_0 = Extract<User, { $version: "0.2.0" }>;
type User_1_0_0 = Extract<User, { $version: "1.0.0" }>;
type UserVersion = Extract<
  ReturnType<typeof safeParseAndMigrateUser>,
  { success: true }
>["data"]["$version"]; // "1.0.0"

// How to use schema in the app
function login(rawUser: unknown) {
  const user = safeParseAndMigrateUser(rawUser); // User_1_0_0 | MigrationError | ValidationError

  if (user.success === false) {
    const { kind, error } = user;
    switch (kind) {
      case "ValidationError":
        return {
          code: 422,
          type: "validation",
          message: error.message, // zod error
        };
      case "MigrationError":
        return {
          code: 422,
          type: "migration",
          message: error.message, // migration error
        };
      default:
        kind satisfies never;
    }
  }

  // We can only take care of the latest version of our schema
  return `${user.data.name} is logged`;
}
```
