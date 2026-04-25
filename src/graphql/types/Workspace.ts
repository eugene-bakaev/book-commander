import { builder } from "../builder";

export const WorkspaceRef = builder.objectRef<{
  id: string;
  name: string;
}>("Workspace");

WorkspaceRef.implement({
  fields: (t) => ({
    id: t.exposeID("id"),
    name: t.exposeString("name"),
  }),
});

builder.queryField("currentWorkspace", (t) =>
  t.field({
    type: WorkspaceRef,
    resolve: async (_parent, _args, ctx) => {
      return ctx.prisma.workspace.findUniqueOrThrow({ where: { id: ctx.workspaceId } });
    },
  }),
);
