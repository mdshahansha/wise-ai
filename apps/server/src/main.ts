import { buildApp } from './app';
import { loadConfig } from './config';

const config = loadConfig();
const app = buildApp();
app
  .listen({ host: config.FLATMATE_HOST, port: config.FLATMATE_PORT })
  .then((address) => console.log(`FlatMate host listening on ${address}`))
  .catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
