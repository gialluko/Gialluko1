/**
 * Vercel Serverless Endpoint: /api/cron/scrape
 * 
 * This is the entry point for the Vercel Cron job.
 * It imports and runs the scraper.js handler.
 * 
 * Route: POST /api/cron/scrape?token=CRON_SECRET
 * Cron: 0 7 * * * (daily at 7:00 AM Rome time)
 */

import handler from '../../scraper.js';

export default handler;
