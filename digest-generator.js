/**
 * Content Radar Digest Generator + Telegram Sender
 * 
 * Process:
 * 1. Load raw_articles.json (output from scraper.js)
 * 2. Call Claude Sonnet API with digest-prompt.md
 * 3. Parse JSON response
 * 4. Send formatted message to Telegram
 * 5. Log results to /tmp/digest_log.json
 * 
 * Runs on: Vercel Cron (after scraper completes)
 */

import fs from 'fs';
import path from 'path';
import axios from 'axios';

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID;
const CRON_SECRET = process.env.CRON_SECRET;

/**
 * STEP 1: Load raw articles and prompt
 */
function loadArticles() {
  const articlesPath = '/tmp/raw_articles.json';
  
  if (!fs.existsSync(articlesPath)) {
    throw new Error(`Articles file not found at ${articlesPath}. Run scraper.js first.`);
  }

  return JSON.parse(fs.readFileSync(articlesPath, 'utf8'));
}

function loadPrompt() {
  const promptPath = path.join(process.cwd(), 'public', 'digest-prompt.md');
  return fs.readFileSync(promptPath, 'utf8');
}

/**
 * STEP 2: Call Claude Sonnet API
 */
async function generateDigest(articles, prompt) {
  const articlesJson = JSON.stringify(articles, null, 2);
  
  const userMessage = `
${prompt}

---

## ARTICLES TO ANALYZE:

\`\`\`json
${articlesJson}
\`\`\`

Generate the digest now. Output MUST be valid JSON.
`;

  try {
    const response = await axios.post(
      'https://api.anthropic.com/v1/messages',
      {
        model: 'claude-sonnet-4-20250514',
        max_tokens: 2000,
        messages: [
          {
            role: 'user',
            content: userMessage
          }
        ]
      },
      {
        headers: {
          'x-api-key': ANTHROPIC_API_KEY,
          'anthropic-version': '2023-06-01',
          'content-type': 'application/json'
        }
      }
    );

    // Extract text from Claude response
    const responseText = response.data.content[0].text;
    
    // Parse JSON from response (handle markdown code blocks)
    let digest;
    try {
      // Try direct parse
      digest = JSON.parse(responseText);
    } catch (e) {
      // Extract JSON from markdown blocks
      const jsonMatch = responseText.match(/```json\s*([\s\S]*?)\s*```/);
      if (jsonMatch) {
        digest = JSON.parse(jsonMatch[1]);
      } else {
        // Last resort: find first { and last }
        const firstBrace = responseText.indexOf('{');
        const lastBrace = responseText.lastIndexOf('}');
        if (firstBrace !== -1 && lastBrace !== -1) {
          digest = JSON.parse(responseText.substring(firstBrace, lastBrace + 1));
        } else {
          throw new Error('Could not parse JSON from Claude response');
        }
      }
    }

    console.log('✅ Claude digest generated successfully');
    return digest;
  } catch (error) {
    console.error('❌ Claude API Error:', error.message);
    if (error.response?.data) {
      console.error('API Response:', error.response.data);
    }
    throw error;
  }
}

/**
 * STEP 3: Format digest for Telegram
 */
function formatTelegramMessage(digest) {
  // Use preformatted telegram_message from Claude if available
  if (digest.telegram_message) {
    return digest.telegram_message;
  }

  // Fallback formatting
  const ideas = (digest.digest?.five_ideas || []).slice(0, 5);
  const trends = (digest.digest?.trend_of_the_day || []).slice(0, 3);
  const deepDive = digest.digest?.deep_dive || {};

  let message = `📱 *CONTENT RADAR* — ${digest.date}\n`;
  message += `🕖 07:00 CET\n\n`;

  // Trends
  if (trends.length > 0) {
    message += `*🔝 TREND DEL GIORNO:*\n`;
    trends.forEach((t, i) => {
      message += `${i + 1}. ${t.headline}\n`;
      message += `_${t.summary}_\n\n`;
    });
  }

  // 5 Ideas
  message += `*💡 5 IDEE PER OGGI:*\n`;
  ideas.forEach((idea, i) => {
    message += `${i + 1}. *${idea.topic}*\n`;
    message += `   _"${idea.hook}"_\n`;
    message += `   ➜ ${idea.actionable_next_step}\n`;
    message += `   ⏱ ${idea.estimated_effort}\n\n`;
  });

  // Deep dive
  if (deepDive.title) {
    message += `*🔍 APPROFONDIMENTO:*\n`;
    message += `${deepDive.title}\n`;
    message += `[Link](${deepDive.url})\n\n`;
  }

  // Metrics
  message += `_Analizzati: ${digest.digest?.metrics?.total_articles_analyzed || 'N/A'} articoli_\n`;
  message += `_Signal ratio: ${digest.digest?.metrics?.signal_to_noise_ratio || 'N/A'}_\n`;

  return message;
}

/**
 * STEP 4: Send to Telegram
 */
async function sendTelegram(message) {
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) {
    console.warn('⚠️ Telegram credentials not configured. Skipping Telegram send.');
    return null;
  }

  try {
    const response = await axios.post(
      `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`,
      {
        chat_id: TELEGRAM_CHAT_ID,
        text: message,
        parse_mode: 'Markdown'
      }
    );

    console.log('✅ Telegram message sent successfully');
    return response.data;
  } catch (error) {
    console.error('❌ Telegram Error:', error.message);
    throw error;
  }
}

/**
 * STEP 5: Log results
 */
function logResults(digest, telegramResult) {
  const logEntry = {
    timestamp: new Date().toISOString(),
    date: digest.date,
    articles_analyzed: digest.digest?.metrics?.total_articles_analyzed,
    ideas_generated: digest.digest?.five_ideas?.length,
    telegram_sent: !!telegramResult,
    telegram_message_id: telegramResult?.result?.message_id || null
  };

  const logFile = '/tmp/digest_log.json';
  let logs = [];
  
  if (fs.existsSync(logFile)) {
    logs = JSON.parse(fs.readFileSync(logFile, 'utf8'));
  }

  logs.push(logEntry);
  // Keep last 30 days of logs
  logs = logs.slice(-30);
  
  fs.writeFileSync(logFile, JSON.stringify(logs, null, 2));
  console.log('📊 Log saved to /tmp/digest_log.json');
}

/**
 * MAIN HANDLER
 */
export default async function handler(req, res) {
  // Vercel Cron security check
  if (req.headers.authorization !== `Bearer ${CRON_SECRET}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  console.log('\n🚀 Content Radar Digest Generator Started');
  console.log(`⏰ ${new Date().toISOString()}`);

  try {
    // Load articles
    console.log('\n📖 Loading articles...');
    const articles = loadArticles();
    console.log(`✓ Loaded ${articles.length} articles`);

    // Load prompt
    const prompt = loadPrompt();
    console.log('✓ Loaded digest prompt');

    // Generate digest with Claude
    console.log('\n🤖 Calling Claude Sonnet...');
    const digest = await generateDigest(articles, prompt);

    // Format for Telegram
    console.log('\n📱 Formatting for Telegram...');
    const telegramMessage = formatTelegramMessage(digest);

    // Send to Telegram
    console.log('\n📤 Sending to Telegram...');
    const telegramResult = await sendTelegram(telegramMessage);

    // Log results
    logResults(digest, telegramResult);

    // Save digest to file for archive
    const digestPath = `/tmp/digest_${new Date().toISOString().split('T')[0]}.json`;
    fs.writeFileSync(digestPath, JSON.stringify(digest, null, 2));
    console.log(`\n✅ DIGEST COMPLETE`);
    console.log(`💾 Saved to: ${digestPath}`);

    return res.status(200).json({
      success: true,
      timestamp: new Date().toISOString(),
      articles_analyzed: articles.length,
      ideas_generated: digest.digest?.five_ideas?.length,
      telegram_sent: !!telegramResult,
      telegram_message_id: telegramResult?.result?.message_id,
      digest_file: digestPath,
      log_file: '/tmp/digest_log.json'
    });
  } catch (error) {
    console.error('\n❌ DIGEST GENERATOR ERROR:', error.message);

    return res.status(500).json({
      error: 'Digest generation failed',
      message: error.message,
      timestamp: new Date().toISOString()
    });
  }
}
