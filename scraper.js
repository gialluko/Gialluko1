/**
 * Content Radar Scraper for Vercel Cron
 * 
 * Runs: Every day at 7:00 AM (via api/cron/scrape)
 * Outputs: raw_articles.json (saved to /tmp for Claude processing)
 * 
 * Stack: Node.js + feedparser + axios + cheerio for fallimenti.it scraping
 */

import axios from 'axios';
import * as cheerio from 'cheerio';
import Parser from 'rss-parser';
import fs from 'fs';
import path from 'path';

const parser = new Parser({
  customFields: {
    item: [
      ['media:content', 'media'],
      ['content:encoded', 'fullContent']
    ]
  }
});

// Load sources config
const sourcesPath = path.join(process.cwd(), 'public', 'sources.json');
const sources = JSON.parse(fs.readFileSync(sourcesPath, 'utf8'));

// Article accumulator with deduplication
const articles = [];
const seenUrls = new Set();

/**
 * SCRAPER FUNCTION 1: RSS Feed Parser
 */
async function scrapeRSSFeed(source) {
  try {
    if (source.type !== 'rss') return [];

    const feed = await parser.parseURL(source.url);
    const sourceArticles = [];

    feed.items.slice(0, 10).forEach((item) => {
      // Deduplication
      if (seenUrls.has(item.link)) return;
      seenUrls.add(item.link);

      sourceArticles.push({
        source_id: source.id,
        source_name: source.name,
        source_url: source.url,
        category: source.category,
        priority: source.priority,
        title: item.title || '',
        link: item.link || '',
        description: item.contentSnippet || item.description || '',
        full_content: item.fullContent || item.description || '',
        published: item.pubDate || new Date().toISOString(),
        author: item.creator || item.author || '',
        scraped_at: new Date().toISOString()
      });
    });

    console.log(`✓ RSS ${source.name}: ${sourceArticles.length} articles`);
    return sourceArticles;
  } catch (error) {
    console.error(`✗ RSS Error ${source.name}:`, error.message);
    return [];
  }
}

/**
 * SCRAPER FUNCTION 2: Custom HTML Scraper for fallimenti.it
 */
async function scrapeFallimentiIt() {
  try {
    const url = 'https://www.fallimenti.it';
    const response = await axios.get(url, {
      timeout: 10000,
      headers: {
        'User-Agent': 'Content-Radar Bot/1.0'
      }
    });

    const $ = cheerio.load(response.data);
    const sourceArticles = [];

    // Selettori CSS - adatta secondo struttura attuale fallimenti.it
    // Questo è un template: ajusta in base al DOM reale
    $('div.asta-item, article.fallimento, div.listing').each((idx, el) => {
      const title = $(el).find('h2, h3, .title').text().trim();
      const link = $(el).find('a').attr('href') || url;
      const description = $(el).find('p, .description, .summary').text().trim();
      const price = $(el).find('.price, .valore, .base').text().trim();

      if (!title || seenUrls.has(link)) return;
      seenUrls.add(link);

      sourceArticles.push({
        source_id: 'fallimenti_it',
        source_name: 'Fallimenti.it - Aste Giudiziali',
        source_url: url,
        category: 'aste-immobili',
        priority: 10,
        title: title,
        link: link.startsWith('http') ? link : url + link,
        description: description,
        price: price,
        published: new Date().toISOString(),
        scraped_at: new Date().toISOString()
      });
    });

    console.log(`✓ Fallimenti.it: ${sourceArticles.length} aste found`);
    return sourceArticles;
  } catch (error) {
    console.error('✗ Fallimenti.it scrape error:', error.message);
    return [];
  }
}

/**
 * SCRAPER FUNCTION 3: MISE.gov.it Incentivi
 */
async function scrapeMISEIncentivi() {
  try {
    const url = 'https://www.mise.gov.it';
    const response = await axios.get(url, {
      timeout: 10000,
      headers: { 'User-Agent': 'Content-Radar Bot/1.0' }
    });

    const $ = cheerio.load(response.data);
    const sourceArticles = [];

    // Template: adatta ai selettori MISE reali
    $('div.news-item, article, div.incentivo').each((idx, el) => {
      const title = $(el).find('h2, h3').text().trim();
      const link = $(el).find('a').attr('href') || url;
      const description = $(el).find('p').text().trim();

      if (!title || seenUrls.has(link)) return;
      seenUrls.add(link);

      sourceArticles.push({
        source_id: 'mise_pnrr',
        source_name: 'MISE - Incentivi Imprese',
        source_url: url,
        category: 'policy-incentivi',
        priority: 9,
        title: title,
        link: link,
        description: description,
        published: new Date().toISOString(),
        scraped_at: new Date().toISOString()
      });
    });

    console.log(`✓ MISE: ${sourceArticles.length} incentive articles`);
    return sourceArticles;
  } catch (error) {
    console.error('✗ MISE scrape error:', error.message);
    return [];
  }
}

/**
 * MAIN ORCHESTRATOR
 */
export default async function handler(req, res) {
  // Vercel Cron security check
  if (req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  console.log('🚀 Content Radar Scraper Started');
  console.log(`⏰ ${new Date().toISOString()}`);

  try {
    // 1. Scrape RSS feeds (parallel)
    const rssFeeds = sources.sources.filter(s => s.type === 'rss');
    const rssPromises = rssFeeds.map(source => scrapeRSSFeed(source));
    const rssResults = await Promise.allSettled(rssPromises);

    rssResults.forEach(result => {
      if (result.status === 'fulfilled') {
        articles.push(...result.value);
      }
    });

    console.log(`\n📡 RSS Feeds: ${rssResults.length} sources processed`);

    // 2. Scrape custom HTML sources
    console.log('\n🔍 Custom Scrapers:');
    const fallimentiArticles = await scrapeFallimentiIt();
    articles.push(...fallimentiArticles);

    const miseArticles = await scrapeMISEIncentivi();
    articles.push(...miseArticles);

    // 3. Sort by priority + date
    articles.sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      return new Date(b.published) - new Date(a.published);
    });

    // 4. Keep top 100 most relevant
    const topArticles = articles.slice(0, 100);

    // 5. Save to tmp for Claude processing
    const outputPath = '/tmp/raw_articles.json';
    fs.writeFileSync(outputPath, JSON.stringify(topArticles, null, 2));

    console.log(`\n✅ SCRAPE COMPLETE`);
    console.log(`📊 Total Articles: ${topArticles.length}`);
    console.log(`💾 Saved to: ${outputPath}`);

    return res.status(200).json({
      success: true,
      timestamp: new Date().toISOString(),
      total_articles: topArticles.length,
      top_sources: [...new Set(topArticles.map(a => a.source_name))].slice(0, 10),
      output_file: outputPath,
      next_step: 'Run digest-generator.js to create Claude digest'
    });
  } catch (error) {
    console.error('❌ SCRAPER ERROR:', error);
    return res.status(500).json({
      error: 'Scraper failed',
      message: error.message
    });
  }
}
