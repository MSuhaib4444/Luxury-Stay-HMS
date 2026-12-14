export function sendSuccess(res, { statusCode = 200, data = null, message = 'OK' } = {}) {
  return res.status(statusCode).json({
    success: true,
    data,
    message,
  });
}

export function sendPaginated(
  res,
  { items = [], page = 1, limit = 20, total = 0, totalPages = 1, message = 'OK' } = {}
) {
  return res.status(200).json({
    success: true,
    data: {
      items,
      page,
      limit,
      total,
      totalPages,
    },
    message,
  });
}

export function sendError(
  res,
  { statusCode = 500, message = 'Internal server error', errors = null } = {}
) {
  const payload = {
    success: false,
    data: null,
    message,
  };

  if (errors) {
    payload.errors = errors;
  }

  return res.status(statusCode).json(payload);
}
