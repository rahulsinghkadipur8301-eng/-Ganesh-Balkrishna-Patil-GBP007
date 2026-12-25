import { createApiApp } from '../server/app';

/**
 * Vercel Serverless Function entry point handling all /api/* requests.
 * Reuses the exact same Express API router as local server.ts without app.listen().
 */
const app = createApiApp();

export default app;
