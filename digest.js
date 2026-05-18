/**
 * Vercel Serverless Endpoint: /api/cron/digest
 * 
 * This is the entry point for the Vercel Cron job for digest generation.
 * It imports and runs the digest-generator.js handler.
 * 
 * Route: POST /api/cron/digest?token=CRON_SECRET
 * Cron: 5 7 * * * (daily at 7:05 AM Rome time — after scraper)
 */

import handler from '../../digest-generator.js';

export default handler;
