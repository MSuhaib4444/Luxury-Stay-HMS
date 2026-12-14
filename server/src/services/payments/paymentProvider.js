import { env } from '../../config/env.js';
import { simulatedPaymentProvider } from './simulatedPaymentProvider.js';

const providers = {
  simulated: simulatedPaymentProvider,
};

export function getPaymentProvider(mode = env.PAYMENT_MODE) {
  const provider = providers[mode];
  if (!provider) {
    throw new Error(`Unsupported payment mode: ${mode}`);
  }
  return provider;
}
