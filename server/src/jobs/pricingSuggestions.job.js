import { registerJob } from './index.js';
import { generatePricingSuggestions } from '../services/pricingSuggestions.service.js';
import { logger } from '../utils/logger.js';

export function registerPricingSuggestionsJob() {
  registerJob('daily-dynamic-pricing-suggestions', '0 3 * * *', async () => {
    const res = await generatePricingSuggestions({ horizonDays: 14 });
    logger.info('Daily pricing suggestions evaluated', { generatedCount: res.generatedCount });
  });
}
