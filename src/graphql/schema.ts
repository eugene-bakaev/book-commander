import "./types/User";
import "./types/Workspace";
import { builder } from "./builder";

export const schema = builder.toSchema();
