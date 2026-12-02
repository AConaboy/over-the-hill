import { cleanUp, migrate, sqlFile } from "./db";
import { DATABASES } from "./lanes";
import { startServers } from "./servers";

// The servers (all at once: servers.ts) and, meanwhile, a known starting
// point in every QA database: migrations applied, last run's QA data gone,
// the QA guests seeded fresh. What a run leaves stays there for a look
// after a failure, until the next run. Returns the teardown that stops the
// servers.
export default async function globalSetup(): Promise<() => void> {
  const [stopServers] = await Promise.all([
    startServers(),
    (async () => {
      await Promise.all(DATABASES.map(migrate));
      for (const db of DATABASES) {
        cleanUp(db);
        sqlFile("./seed.sql", db);
      }
    })(),
  ]);
  return stopServers;
}
