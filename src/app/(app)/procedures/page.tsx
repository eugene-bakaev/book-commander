import { serverGraphQLClient } from "@/lib/graphql-client";
import { ProceduresList } from "./ProceduresList";
import {
  createProcedureAction,
  deleteProcedureAction,
  updateProcedureAction,
} from "./actions";

type ProcedureItem = { id: string; name: string; price: number | null };
type ProceduresResult = { procedures: ProcedureItem[] };

const PROCEDURES_QUERY = /* GraphQL */ `
  query Procedures {
    procedures {
      id
      name
      price
    }
  }
`;

export default async function ProceduresPage() {
  const client = await serverGraphQLClient();
  const data = await client.request<ProceduresResult>(PROCEDURES_QUERY);

  return (
    <section className="mx-auto max-w-3xl p-6">
      <ProceduresList
        procedures={data.procedures}
        createAction={createProcedureAction}
        updateAction={updateProcedureAction}
        deleteAction={deleteProcedureAction}
      />
    </section>
  );
}
