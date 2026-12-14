import { ValidationError } from '../utils/errors.js';

export function validate(schemas = {}) {
  return (req, _res, next) => {
    const errors = [];

    for (const target of ['params', 'query', 'body']) {
      const schema = schemas[target];
      if (!schema) continue;

      const parsed = schema.safeParse(req[target]);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          errors.push({
            location: target,
            field: issue.path.join('.') || target,
            message: issue.message,
          });
        }
      } else {
        if (target === 'query' && req.query && typeof req.query === 'object') {
          Object.keys(req.query).forEach((k) => delete req.query[k]);
          Object.assign(req.query, parsed.data);
        } else {
          req[target] = parsed.data;
        }
      }
    }

    if (errors.length > 0) {
      return next(new ValidationError('Validation failed', errors));
    }

    return next();
  };
}
