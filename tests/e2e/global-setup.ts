import { Client } from "pg";
import { testDatabaseUrl } from "../integration/test-database.ts";

/** A run opens some 25 areas, and the demo takes no more than 60 in a day. */
export default async function setup() {
  const client = new Client({ connectionString: testDatabaseUrl() });
  await client.connect();
  await client.query("truncate workspaces cascade");
  await client.end();
}
