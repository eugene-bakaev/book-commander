import "./types/User";
import "./types/Workspace";
import "./types/Procedure";
import "./types/Customer";
import "./types/Booking";
import { builder } from "./builder";

export const schema = builder.toSchema();
