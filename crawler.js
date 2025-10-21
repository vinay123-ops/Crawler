// google_crawler.js
import { PlaywrightCrawler, Dataset } from 'crawlee';
import { existsSync, mkdirSync } from 'fs';
import { resolve } from 'path';

const crawler = new PlaywrightCrawler({
  async requestHandler({ request, page, log, enqueueLinks }) {
    log.info(`Processing ${request.url}...`);

    if (request.url.startsWith('https://www.google.com/')) {
      try {
        // Wait for page to load
        await page.waitForLoadState('domcontentloaded', { timeout: 30000 });

        // Check for CAPTCHA or consent screen
        const captchaOrConsent = await page.locator('text=/CAPTCHA|Are you a robot?|Accept All|I agree/i').count();
        if (captchaOrConsent > 0) {
          log.info('CAPTCHA or consent screen detected. Please complete it in the browser.');
          log.info('Waiting up to 90 seconds for manual completion...');
          await Promise.race([
            page.waitForSelector('div#search', { timeout: 90000 }), // Results loaded
            page.waitForTimeout(90000), // Max wait time
          ]);
          log.info('Resuming after CAPTCHA/consent handling...');
        }

        // Enter search query for first request
        if (request.url === 'https://www.google.com/') {
          const searchInput = page.locator('input[name="q"], textarea[name="q"], [role="search"] input, [type="search"], [title="Search"]');
          if (await searchInput.count() === 0) {
            log.error('Search input not found. Dumping page content for debugging...');
            const content = await page.content();
            console.log(content.slice(0, 500)); // Log first 500 chars of page
            throw new Error('Search input not found after waiting. Check browser for issues.');
          }
          await searchInput.first().fill('coffee shops in Delhi');
          await searchInput.first().press('Enter');
          await page.waitForSelector('div#search, div#rso', { timeout: 30000 });
        }

        // Extract results
        const results = await page.evaluate(() => {
          const items = [];
          const resultElements = document.querySelectorAll('div.g, div.yuRUbf, div.MjjYud');
          resultElements.forEach((el) => {
            const title = el.querySelector('h3, [class*="title"]')?.textContent || 'No title';
            const url = el.querySelector('a')?.href || 'No URL';
            const snippet = el.querySelector('div.VwiC3b, div.IsZvec, span.aCOpRe, div[role="text"]')?.textContent || 'No snippet';
            items.push({ title, url, snippet });
          });
          return items;
        });

        log.info(`Found ${results.length} coffee shop results on this page`);
        if (results.length === 0) {
          log.error('No results extracted. Dumping page content for debugging...');
          const content = await page.content();
          console.log(content.slice(0, 500)); // Log first 500 chars of page
        }

        // Save to dataset
        const dataset = await Dataset.open('coffee_shops');
        try {
          if (results.length > 0) {
            await dataset.pushData(results);
            log.info(`Saved ${results.length} results to dataset 'coffee_shops'`);
            await dataset.flush(); // Force write to disk
          } else {
            log.warn('No results to save to dataset.');
          }
        } catch (error) {
          log.error(`Failed to save to dataset: ${error.message}`);
        }

        // Log results to console
        results.forEach((item, index) => {
          console.log(`${index + 1}. ${item.title}`);
          console.log(`   URL: ${item.url}`);
          console.log(`   Snippet: ${item.snippet}`);
          console.log('---');
        });

        // Paginate if needed
        const datasetData = (await dataset.getData()).items;
        const totalResults = datasetData.length;
        log.info(`Total results in dataset: ${totalResults}`);
        if (totalResults < 50) {
          const nextButton = await page.locator('a#pnnext, a[aria-label="Next"], a:has-text("Next")');
          if (await nextButton.count() > 0) {
            const nextUrl = await nextButton.first().getAttribute('href');
            if (nextUrl) {
              log.info(`Enqueuing next page: https://www.google.com${nextUrl}`);
              await enqueueLinks({ urls: [`https://www.google.com${nextUrl}`] });
            }
          } else {
            log.info('No more pages to crawl.');
          }
        }
      } catch (error) {
        log.error(`Error processing ${request.url}: ${error.message}`);
        log.info('Check the browser for CAPTCHA, consent screen, or page structure issues.');
        log.info('Consider switching to Google Places API for reliable results.');
      }
    }
  },
  headless: false, // Visible browser for manual CAPTCHA handling
  maxRequestsPerCrawl: 5, // Up to 5 pages for ~50 results
  navigationTimeoutSecs: 60,
  requestHandlerTimeoutSecs: 120,
  browserPoolOptions: {
    useFingerprints: true,
    fingerprintOptions: { devices: ['desktop'], browsers: ['chrome'] },
  },
});

// Ensure dataset directory exists
const datasetPath = resolve('./storage/datasets/coffee_shops');
if (!existsSync(datasetPath)) {
  mkdirSync(datasetPath, { recursive: true });
  console.log(`Created dataset directory: ${datasetPath}`);
}

// Run crawler and verify dataset
(async () => {
  await crawler.run(['https://www.google.com/']);
  console.log('Crawling complete. Checking dataset...');
  const dataset = await Dataset.open('coffee_shops');
  const data = (await dataset.getData()).items;
  console.log(`Total results in dataset: ${data.length}`);
  if (data.length > 0) {
    console.log('Sample dataset contents:');
    data.slice(0, 5).forEach((item, index) => {
      console.log(`${index + 1}. ${item.title}`);
      console.log(`   URL: ${item.url}`);
      console.log(`   Snippet: ${item.snippet}`);
      console.log('---');
    });
  } else {
    console.log('Dataset is empty. Check browser for CAPTCHA or errors in console logs.');
    console.log('If results appeared in console but not in dataset, check permissions or Crawlee configuration.');
  }
  console.log(`Dataset saved at: ${datasetPath}`);
})();