import { serverGraphQLClient } from "@/lib/graphql-client";
import { CustomersList } from "./CustomersList";
import {
  createCustomerAction,
  deleteCustomerAction,
  updateCustomerAction,
} from "./actions";

type CustomerItem = {
  id: string;
  name: string;
  phone: string | null;
  notes: string | null;
};
type CustomersResult = { customers: CustomerItem[] };

const CUSTOMERS_QUERY = /* GraphQL */ `
  query Customers {
    customers {
      id
      name
      phone
      notes
    }
  }
`;

export default async function CustomersPage() {
  const client = await serverGraphQLClient();
  const data = await client.request<CustomersResult>(CUSTOMERS_QUERY);

  return (
    <section className="mx-auto max-w-3xl p-6">
      <CustomersList
        customers={data.customers}
        createAction={createCustomerAction}
        updateAction={updateCustomerAction}
        deleteAction={deleteCustomerAction}
      />
    </section>
  );
}
