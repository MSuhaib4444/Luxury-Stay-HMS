const REDACTED = '[REDACTED]';

const PATTERNS = [
  {
    regex: /(mongodb(?:\+srv)?:\/\/)([^:@/\s]+):([^@/\s]+)@/gi,
    replace: `$1${REDACTED}:${REDACTED}@`,
  },
  {
    regex: /(https?:\/\/)([^:@/\s]+):([^@/\s]+)@/gi,
    replace: `$1${REDACTED}:${REDACTED}@`,
  },
  {
    regex: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
    replace: '[REDACTED_JWT]',
  },
  {
    regex: /(Bearer\s+)[A-Za-z0-9._-]+/gi,
    replace: `$1${REDACTED}`,
  },
  {
    regex: /((?:password|passwd|secret|token|api_?key)\s*[:=]\s*)(["']?)[^\s"',;]+\2/gi,
    replace: `$1${REDACTED}`,
  },
];

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordhash',
  'passwd',
  'secret',
  'token',
  'accesstoken',
  'refreshtoken',
  'jwt_access_secret',
  'jwt_refresh_secret',
  'mongodb_uri',
  'cardnumber',
  'cvc',
  'cvv',
  'threedscode',
  'pan',
  'smtp_pass',
  'authorization',
  'fullnumber',
  'idnumber',
  'emailotphash',
  'challengetokenhash',
  'refreshtokenfamilies',
  'tokenhash',
  'apikey',
  'api_key',
  'privatekey',
  'accesskey',
]);

export function redactSecrets(value, seen = new WeakSet()) {
  if (typeof value === 'string') {
    return PATTERNS.reduce((acc, { regex, replace }) => acc.replace(regex, replace), value);
  }

  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactSecrets(value.message, seen),
    };
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactSecrets(item, seen));
  }

  if (value && typeof value === 'object') {
    if (seen.has(value)) {
      return '[Circular]';
    }
    seen.add(value);

    const output = {};
    for (const [key, val] of Object.entries(value)) {
      if (SENSITIVE_KEYS.has(key.toLowerCase())) {
        output[key] = REDACTED;
      } else {
        output[key] = redactSecrets(val, seen);
      }
    }
    return output;
  }

  return value;
}
