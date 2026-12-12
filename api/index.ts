import 'dotenv/config';
import { createApiApp } from '../src/server/app.ts';

// Vercel Serverless Function entrypoint for all /api/* routes (rewritten via vercel.json)
const app = createApiApp();

export default app;
