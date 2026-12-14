import { logger } from '../../utils/logger.js';

function maskPhone(phone = '') {
  const digits = String(phone || '').replace(/\s+/g, '');
  if (digits.length <= 4) return '****';
  return `${'*'.repeat(digits.length - 4)}${digits.slice(-4)}`;
}

const defaultAdapter = {
  providerName: 'log-adapter',

  async sendSms({ to, body, meta = {} }) {
    logger.info('SMS dispatch (simulated log adapter)', {
      provider: 'log-adapter',
      channel: 'SMS',
      to: maskPhone(to),
      preview: String(body || '').slice(0, 120),
      eventType: meta.eventType || '',
    });
    return { ok: true, provider: 'log-adapter', channel: 'SMS', maskedTo: maskPhone(to) };
  },

  async sendWhatsApp({ to, templateKey = '', body = '', meta = {} }) {
    logger.info('WhatsApp dispatch (simulated log adapter)', {
      provider: 'log-adapter',
      channel: 'WhatsApp',
      to: maskPhone(to),
      templateKey,
      preview: String(body || '').slice(0, 120),
      eventType: meta.eventType || '',
    });
    return {
      ok: true,
      provider: 'log-adapter',
      channel: 'WhatsApp',
      maskedTo: maskPhone(to),
    };
  },
};

let activeAdapter = defaultAdapter;

export function setMessagingAdapter(customAdapter) {
  activeAdapter = customAdapter || defaultAdapter;
}

export function resetMessagingAdapter() {
  activeAdapter = defaultAdapter;
}

export async function dispatchMessagingChannel(channel, payload) {
  if (channel === 'WhatsApp') {
    return activeAdapter.sendWhatsApp(payload);
  }
  return activeAdapter.sendSms(payload);
}
