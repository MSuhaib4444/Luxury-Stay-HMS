const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildListQuery(
  query = {},
  {
    allowedFilters = [],
    searchFields = [],
    defaultSort = '-createdAt',
    dateField = 'createdAt',
    baseFilter = {},
  } = {}
) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || DEFAULT_PAGE);
  const rawLimit = Number.parseInt(query.limit, 10) || DEFAULT_LIMIT;
  const limit = Math.min(Math.max(1, rawLimit), MAX_LIMIT);
  const skip = (page - 1) * limit;

  const sortStr =
    typeof query.sort === 'string' && query.sort.trim() ? query.sort.trim() : defaultSort;
  const sort = {};
  for (const part of sortStr.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('-')) {
      sort[trimmed.slice(1)] = -1;
    } else {
      sort[trimmed] = 1;
    }
  }

  const filter = { ...baseFilter };

  for (const field of allowedFilters) {
    const val = query[field];
    if (val !== undefined && val !== '') {
      filter[field] = val;
    }
  }

  if (typeof query.search === 'string' && query.search.trim() && searchFields.length > 0) {
    const regex = new RegExp(escapeRegex(query.search.trim()), 'i');
    filter.$or = searchFields.map((field) => ({ [field]: regex }));
  }

  const fromDate = query.from ? new Date(query.from) : null;
  const toDate = query.to ? new Date(query.to) : null;
  if (
    (fromDate && !Number.isNaN(fromDate.getTime())) ||
    (toDate && !Number.isNaN(toDate.getTime()))
  ) {
    filter[dateField] = {};
    if (fromDate && !Number.isNaN(fromDate.getTime())) {
      filter[dateField].$gte = fromDate;
    }
    if (toDate && !Number.isNaN(toDate.getTime())) {
      filter[dateField].$lte = toDate;
    }
  }

  return { filter, sort, page, limit, skip };
}

export async function paginateModel(model, query = {}, options = {}) {
  const { filter, sort, page, limit, skip } = buildListQuery(query, options);
  const { select, populate } = options;

  let findQuery = model.find(filter).sort(sort).skip(skip).limit(limit);
  if (select) findQuery = findQuery.select(select);
  if (populate) findQuery = findQuery.populate(populate);

  const [items, total] = await Promise.all([findQuery.lean(), model.countDocuments(filter)]);
  const totalPages = Math.max(1, Math.ceil(total / limit));

  return {
    items,
    page,
    limit,
    total,
    totalPages,
  };
}
