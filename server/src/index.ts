import { buildApp } from './app.ts';
import { seed } from './seed.ts';

const port = Number(process.env.PORT ?? 3000);
await seed(false); // creates tables and demo data on first start; safe to run every boot
const app = await buildApp({ logger: true });
await app.listen({ port, host: '0.0.0.0' });
