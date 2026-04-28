# Server Actions

The single write path. Every create / update / delete in the app goes
through a Next.js server action.

## Why not GraphQL mutations

Three reasons:

1. **Capacitor-friendliness.** A future mobile shell will hit the
   read-only `/api/graphql` endpoint. Keeping writes off that surface
   means we don't accidentally leak a write API to the mobile build that
   we then have to lock down.
2. **Form ergonomics.** Server actions ship to the client as a
   `<form action={action}>` handler natively, with progressive
   enhancement for free. They also play well with `useActionState` for
   pending/error states.
3. **`revalidatePath()`.** Cache invalidation is a one-liner from inside
   an action; doing the equivalent from a GraphQL mutation requires
   plumbing on the client side that we'd rather not own.

## Anatomy

`src/app/(app)/<feature>/actions.ts`:

```ts
"use server";

import { revalidatePath } from "next/cache";
import {
  getActionContext,
  mapKnownErrorToResult,
  parseRequiredString,
  parseRequiredInt,
  parseRequiredDate,
} from "@/lib/server-actions";
import { createX, updateX, deleteX } from "@/lib/x";

export type ActionResult = { ok: true } | { ok: false; error: string };

export async function createXAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const name = parseRequiredString(formData.get("name"), "Name");
    /* ... */
    await createX(await getActionContext(), { name /* … */ });
    revalidatePath("/x");
    return { ok: true };
  } catch (e) {
    return mapKnownErrorToResult(e);
  }
}
```

Required ingredients:

- **`"use server"`** at the top of the file.
- **`_prev` first arg** so the action plays well with
  `useActionState(action, null)` on the client.
- **`getActionContext()`** which calls `auth()` + `buildContext()` and
  redirects to `/sign-in` if there's no session.
- **`parseRequired*`** helpers for `FormData` parsing — they throw
  `ValidationError` on missing/invalid input.
- **Lib function call** with the action context. The lib enforces
  workspace scoping and business validation.
- **`revalidatePath()`** on success so server components on that route
  re-render with fresh data.
- **`mapKnownErrorToResult(e)`** in the `catch` — turns
  `ValidationError | NotFoundError` into `{ ok: false, error }` and
  re-throws anything else.

## Helpers

### `getActionContext()`

```ts
export async function getActionContext(): Promise<GraphQLContext> {
  const session = await auth();
  if (!session) redirect("/sign-in");
  return buildContext(session);
}
```

Returns the same `GraphQLContext` shape that GraphQL resolvers receive,
so lib functions can be called interchangeably from either side.

### `mapKnownErrorToResult(err)`

```ts
export function mapKnownErrorToResult(err: unknown): { ok: false; error: string } {
  if (err instanceof ValidationError || err instanceof NotFoundError) {
    return { ok: false, error: err.message };
  }
  throw err;
}
```

`ValidationError` and `NotFoundError` are well-formed user-facing
messages. Anything else re-throws so it bubbles to the Next error
boundary (and shows up in logs).

### `parseRequired{String,Int,Date}`

Trim, type-coerce, throw `ValidationError("<Field> is required" / "is
invalid")`. Use these for any required input — they keep the error
shape consistent across actions.

For optional fields, do the parsing inline:

```ts
const notes = String(formData.get("notes") ?? "");
const priceStr = String(formData.get("price") ?? "").trim();
const price = priceStr === "" ? null : Number(priceStr);
```

## Two action shapes

### Form-driven (most common)

`(_prev, formData) => ActionResult`. Used with `useActionState` in a
dialog component:

```tsx
const [state, action, pending] = useActionState(createXAction, null);

return (
  <form action={action} noValidate>
    {/* fields */}
    {state?.ok === false && <p className="text-destructive">{state.error}</p>}
    <Button type="submit" disabled={pending}>Save</Button>
  </form>
);
```

### Fire-and-forget delete

`(formData) => Promise<void>`. Used by buttons that don't need to render
an inline error (errors propagate to the boundary). Pattern:

```ts
export async function deleteXAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  await deleteX(await getActionContext(), id);
  revalidatePath("/x");
}
```

If the delete *can* fail with a validation error you want to surface in
the UI (e.g. "Customer has bookings"), use the `_prev`-first shape
instead — see `deleteCustomerWithResultAction`.

## `revalidatePath` discipline

- **Always revalidate the page that displays the data you wrote.**
  `createBookingAction` revalidates `/calendar`; `updateCustomerAction`
  revalidates `/customers`; `deleteCustomerWithResultAction` revalidates
  both `/customers` and `/customers/[id]`.
- **Don't revalidate aggressively** — only the routes whose server
  components consume the changed data. Over-revalidation defeats Next's
  cache.
- **Don't reach for `revalidateTag`** unless you have a strong reason —
  the codebase doesn't use tags today and consistency beats cleverness.

## Conflict-style returns

The booking actions return more than just `{ ok: true }` — they return
the conflict list:

```ts
export type ActionResult =
  | { ok: true; conflicts: ConflictSummary[] }
  | { ok: false; error: string };
```

The dialog inspects `state.conflicts` and shows a yellow "overlaps with
…" banner. The action **always writes**; the conflict list is
informational. Saving "anyway" just resubmits with the same data.

When extending an action's `ok: true` payload with extra info, follow
the same pattern: keep the discriminated union narrow, name the new key
explicitly, type it as a serializable shape (no Prisma `Decimal`, no
`Date` — convert to `number` / ISO string at the action boundary).

## Testing

Server actions don't have direct unit tests. The coverage strategy:

- **Vitest** covers the underlying lib function (`tests/lib/...`).
- **Playwright** covers the full action call from the UI
  (`e2e/<feature>.spec.ts`).

The action layer itself is thin — almost no logic worth testing in
isolation.

## Cross-references

- [auth.md](./auth.md#authorization) — how `getActionContext` fits the
  authorization story.
- [graphql.md](./graphql.md#context) — the symmetric context used by
  resolvers.
- [WORKFLOW.md](../WORKFLOW.md#add-a-server-action) — recipe.
