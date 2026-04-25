import { builder } from "../builder";

export const UserRef = builder.objectRef<{
  id: string;
  email: string;
  name: string | null;
  image: string | null;
}>("User");

UserRef.implement({
  fields: (t) => ({
    id: t.exposeID("id"),
    email: t.exposeString("email"),
    name: t.exposeString("name", { nullable: true }),
    image: t.exposeString("image", { nullable: true }),
  }),
});

builder.queryField("me", (t) =>
  t.field({
    type: UserRef,
    resolve: async (_parent, _args, ctx) => {
      const user = await ctx.prisma.user.findUniqueOrThrow({ where: { id: ctx.userId } });
      return user;
    },
  }),
);
