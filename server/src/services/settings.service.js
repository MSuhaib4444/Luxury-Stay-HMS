import {
  Amenity,
  Branch,
  MasterDataItem,
  PolicyTemplate,
  ServiceCharge,
  Setting,
  TaxRule,
} from '../models/index.js';
import { SETTINGS_DEFINITIONS, getGlobalDefaultsMap } from '../config/settingsSchema.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../utils/errors.js';
import { slugify } from '../utils/slugify.js';
import { audit } from '../utils/audit.js';

const settingsCache = new Map();
let cacheStats = { hits: 0, misses: 0 };

export function invalidateSettingsCache(branchId = null) {
  if (!branchId) {
    settingsCache.clear();
    return;
  }
  settingsCache.delete(String(branchId));
}

export function getSettingsCacheStats() {
  return { ...cacheStats, keys: settingsCache.size };
}

export function resetSettingsCacheStats() {
  settingsCache.clear();
  cacheStats = { hits: 0, misses: 0 };
}

function resolveTargetBranchId(req, explicitBranch = null) {
  const candidate = explicitBranch || req.branchId || req.headers['x-branch-id'] || null;
  if (req.user.roleName === 'Super Admin') {
    return candidate ? String(candidate) : null;
  }

  const allowed = (req.user.branches || []).map(String);
  if (candidate) {
    if (!allowed.includes(String(candidate))) {
      throw new ForbiddenError('Access denied for the requested branch');
    }
    return String(candidate);
  }
  return allowed[0] || null;
}

export async function getEffectiveSettings(branchId = null) {
  const cacheKey = branchId ? String(branchId) : 'global';
  if (settingsCache.has(cacheKey)) {
    cacheStats.hits += 1;
    return settingsCache.get(cacheKey);
  }

  cacheStats.misses += 1;
  const defaults = getGlobalDefaultsMap();
  const [globalDocs, branchDocs] = await Promise.all([
    Setting.find({ branch: null }).lean(),
    branchId ? Setting.find({ branch: branchId }).lean() : Promise.resolve([]),
  ]);

  const globalOverrides = {};
  for (const doc of globalDocs) {
    globalOverrides[doc.key] = doc.value;
  }

  const branchOverrides = {};
  for (const doc of branchDocs) {
    branchOverrides[doc.key] = doc.value;
  }

  const resolved = {
    ...defaults,
    ...globalOverrides,
    ...branchOverrides,
  };

  const payload = { resolved, globalOverrides, branchOverrides, defaults };
  settingsCache.set(cacheKey, payload);
  return payload;
}

export async function getSetting(key, branchId = null) {
  const { resolved } = await getEffectiveSettings(branchId);
  return resolved[key];
}

export async function getSettingsBundle(req) {
  const branchId = resolveTargetBranchId(req);
  const effective = await getEffectiveSettings(branchId);

  const branchScopeQuery = branchId
    ? { branch: branchId }
    : req.branchFilter
      ? { branch: req.branchFilter }
      : {};

  const [taxRules, serviceCharges, policies] = await Promise.all([
    TaxRule.find(branchScopeQuery).sort({ code: 1 }).lean(),
    ServiceCharge.find(branchScopeQuery).sort({ name: 1 }).lean(),
    PolicyTemplate.find(branchScopeQuery).sort({ type: 1, name: 1 }).lean(),
  ]);

  return {
    scope: branchId ? 'branch' : 'global',
    branchId,
    definitions: Object.fromEntries(
      Object.entries(SETTINGS_DEFINITIONS).map(([k, v]) => [
        k,
        {
          category: v.category,
          valueType: v.valueType,
          description: v.description,
          defaultValue: v.defaultValue,
        },
      ])
    ),
    ...effective,
    taxRules,
    serviceCharges,
    policies,
  };
}

export async function updateSettings(req, { scope, branchId, values, entries }) {
  if (scope === 'global' && req.user.roleName !== 'Super Admin') {
    throw new ForbiddenError('Only Super Admin can update global default settings');
  }

  const valuesMap = Array.isArray(entries)
    ? Object.fromEntries(entries.map((e) => [e.key, e.value]))
    : values || {};

  let targetBranch = null;
  if (scope === 'branch') {
    targetBranch = resolveTargetBranchId(req, branchId);
    if (!targetBranch) {
      throw new BadRequestError('Select a branch to save branch-specific overrides');
    }
    const exists = await Branch.exists({ _id: targetBranch, isDeleted: false });
    if (!exists) {
      throw new NotFoundError('Target branch not found');
    }
  }

  const validationErrors = [];
  const validated = {};

  for (const [key, rawVal] of Object.entries(valuesMap)) {
    const def = SETTINGS_DEFINITIONS[key];
    if (!def) {
      validationErrors.push({ field: key, message: `Unknown setting key "${key}"` });
      continue;
    }

    const parsed = def.schema.safeParse(rawVal);
    if (!parsed.success) {
      validationErrors.push({
        field: key,
        message: parsed.error.issues[0]?.message || `Invalid value for ${key}`,
      });
      continue;
    }
    validated[key] = parsed.data;
  }

  if (validationErrors.length > 0) {
    throw new ValidationError(validationErrors[0].message, validationErrors);
  }

  const current = await getEffectiveSettings(targetBranch);
  const mergedMinStay =
    validated['booking.minStayNights'] ?? current.resolved['booking.minStayNights'];
  const mergedMaxStay =
    validated['booking.maxStayNights'] ?? current.resolved['booking.maxStayNights'];
  if (mergedMinStay > mergedMaxStay) {
    throw new ValidationError('Minimum stay nights cannot exceed maximum stay nights', [
      { field: 'booking.minStayNights', message: 'Must be <= maximum stay nights' },
    ]);
  }

  const before = {};
  for (const key of Object.keys(validated)) {
    before[key] = current.resolved[key];
  }

  await Promise.all(
    Object.entries(validated).map(([key, val]) => {
      const def = SETTINGS_DEFINITIONS[key];
      return Setting.findOneAndUpdate(
        { key, branch: targetBranch },
        {
          $set: {
            valueType: def.valueType,
            value: val,
            category: def.category,
            description: def.description,
          },
        },
        { upsert: true, new: true }
      );
    })
  );

  invalidateSettingsCache(scope === 'global' ? null : targetBranch);
  await audit(req, 'settings.update', 'Setting', before, {
    scope,
    branchId: targetBranch,
    values: validated,
  });

  return getEffectiveSettings(targetBranch);
}

export async function deleteBranchSettingOverride(req, key, queryBranchId) {
  const targetBranch = resolveTargetBranchId(req, queryBranchId);
  if (!targetBranch) {
    throw new BadRequestError('Branch context is required to reset a branch override');
  }

  await Setting.deleteOne({ key, branch: targetBranch });
  invalidateSettingsCache(targetBranch);
  await audit(req, 'settings.reset_override', 'Setting', { key, branchId: targetBranch }, null);

  return getEffectiveSettings(targetBranch);
}

export async function createTaxRule(req, payload) {
  const branchId = resolveTargetBranchId(req, payload.branch);
  if (!branchId) throw new BadRequestError('Select a branch for this tax rule');

  const code = payload.code.toUpperCase();
  const exists = await TaxRule.findOne({ branch: branchId, code }).lean();
  if (exists) throw new ConflictError(`Tax code ${code} already exists for this branch`);

  const rule = await TaxRule.create({ ...payload, branch: branchId, code });
  invalidateSettingsCache(branchId);
  await audit(req, 'tax_rule.create', 'TaxRule', null, rule.toObject(), String(rule._id));
  return { taxRule: rule };
}

export async function updateTaxRule(req, id, payload) {
  const rule = await TaxRule.findById(id);
  if (!rule) throw new NotFoundError('Tax rule not found');

  resolveTargetBranchId(req, String(rule.branch));
  const before = rule.toObject();

  if (payload.code && payload.code.toUpperCase() !== rule.code) {
    const clash = await TaxRule.findOne({
      _id: { $ne: rule._id },
      branch: rule.branch,
      code: payload.code.toUpperCase(),
    }).lean();
    if (clash) throw new ConflictError('Tax code already exists for this branch');
    rule.code = payload.code.toUpperCase();
  }

  Object.assign(rule, {
    ...(payload.name !== undefined ? { name: payload.name } : {}),
    ...(payload.ratePercent !== undefined ? { ratePercent: payload.ratePercent } : {}),
    ...(payload.appliesTo !== undefined ? { appliesTo: payload.appliesTo } : {}),
    ...(payload.isInclusive !== undefined ? { isInclusive: payload.isInclusive } : {}),
    ...(payload.isCompound !== undefined ? { isCompound: payload.isCompound } : {}),
    ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {}),
  });

  await rule.save();
  invalidateSettingsCache(String(rule.branch));
  await audit(req, 'tax_rule.update', 'TaxRule', before, rule.toObject(), String(rule._id));
  return { taxRule: rule };
}

export async function deleteTaxRule(req, id) {
  const rule = await TaxRule.findById(id);
  if (!rule) throw new NotFoundError('Tax rule not found');

  resolveTargetBranchId(req, String(rule.branch));
  const before = rule.toObject();
  await TaxRule.deleteOne({ _id: rule._id });
  invalidateSettingsCache(String(rule.branch));
  await audit(req, 'tax_rule.delete', 'TaxRule', before, null, String(rule._id));
  return { deleted: true };
}

export async function createServiceCharge(req, payload) {
  const branchId = resolveTargetBranchId(req, payload.branch);
  if (!branchId) throw new BadRequestError('Select a branch for this service charge');

  const charge = await ServiceCharge.create({ ...payload, branch: branchId });
  invalidateSettingsCache(branchId);
  await audit(
    req,
    'service_charge.create',
    'ServiceCharge',
    null,
    charge.toObject(),
    String(charge._id)
  );
  return { serviceCharge: charge };
}

export async function updateServiceCharge(req, id, payload) {
  const charge = await ServiceCharge.findById(id);
  if (!charge) throw new NotFoundError('Service charge not found');

  resolveTargetBranchId(req, String(charge.branch));
  const before = charge.toObject();
  Object.assign(charge, payload);
  await charge.save();
  invalidateSettingsCache(String(charge.branch));
  await audit(
    req,
    'service_charge.update',
    'ServiceCharge',
    before,
    charge.toObject(),
    String(charge._id)
  );
  return { serviceCharge: charge };
}

export async function deleteServiceCharge(req, id) {
  const charge = await ServiceCharge.findById(id);
  if (!charge) throw new NotFoundError('Service charge not found');

  resolveTargetBranchId(req, String(charge.branch));
  const before = charge.toObject();
  await ServiceCharge.deleteOne({ _id: charge._id });
  invalidateSettingsCache(String(charge.branch));
  await audit(req, 'service_charge.delete', 'ServiceCharge', before, null, String(charge._id));
  return { deleted: true };
}

export async function createPolicyTemplate(req, payload) {
  const branchId = resolveTargetBranchId(req, payload.branch);
  if (!branchId) throw new BadRequestError('Select a branch for this policy');

  const policy = await PolicyTemplate.create({ ...payload, branch: branchId });
  invalidateSettingsCache(branchId);
  await audit(req, 'policy.create', 'PolicyTemplate', null, policy.toObject(), String(policy._id));
  return { policy };
}

export async function updatePolicyTemplate(req, id, payload) {
  const policy = await PolicyTemplate.findById(id);
  if (!policy) throw new NotFoundError('Policy template not found');

  resolveTargetBranchId(req, String(policy.branch));
  const before = policy.toObject();
  Object.assign(policy, payload);
  await policy.save();
  invalidateSettingsCache(String(policy.branch));
  await audit(
    req,
    'policy.update',
    'PolicyTemplate',
    before,
    policy.toObject(),
    String(policy._id)
  );
  return { policy };
}

export async function deletePolicyTemplate(req, id) {
  const policy = await PolicyTemplate.findById(id);
  if (!policy) throw new NotFoundError('Policy template not found');

  resolveTargetBranchId(req, String(policy.branch));
  const before = policy.toObject();
  await PolicyTemplate.deleteOne({ _id: policy._id });
  invalidateSettingsCache(String(policy.branch));
  await audit(req, 'policy.delete', 'PolicyTemplate', before, null, String(policy._id));
  return { deleted: true };
}

export async function listMasterData(req) {
  const branchId =
    req.branchId || (req.user.roleName !== 'Super Admin' ? req.user.branches?.[0] : null);
  const scopeFilter = branchId ? { $or: [{ branch: null }, { branch: branchId }] } : {};

  const [amenities, items] = await Promise.all([
    Amenity.find(scopeFilter).sort({ sortOrder: 1, name: 1 }).lean(),
    MasterDataItem.find(scopeFilter).sort({ category: 1, sortOrder: 1, name: 1 }).lean(),
  ]);

  const grouped = {
    amenities,
    id_types: [],
    nationalities: [],
    departments: [],
    payment_methods: [],
    service_categories: [],
  };

  for (const item of items) {
    if (grouped[item.category]) {
      grouped[item.category].push(item);
    }
  }

  return grouped;
}

export async function createMasterItem(req, category, payload) {
  const targetBranch =
    req.user.roleName === 'Super Admin'
      ? (payload.branch ?? null)
      : resolveTargetBranchId(req, payload.branch);

  if (category === 'amenities') {
    const slug = slugify(payload.name);
    const clash = await Amenity.findOne({ slug }).lean();
    if (clash) throw new ConflictError('An amenity with this name already exists');

    const item = await Amenity.create({
      branch: targetBranch,
      name: payload.name,
      slug,
      icon: payload.icon || 'Sparkles',
      category: payload.amenityCategory || 'Room',
      sortOrder: payload.sortOrder ?? 0,
      isActive: payload.isActive ?? true,
    });
    await audit(req, 'master_data.create', 'Amenity', null, item.toObject(), String(item._id));
    return { item };
  }

  const code = (payload.code || slugify(payload.name)).toUpperCase();
  const clash = await MasterDataItem.findOne({ category, branch: targetBranch, code }).lean();
  if (clash) throw new ConflictError(`Code "${code}" already exists in ${category}`);

  const item = await MasterDataItem.create({
    branch: targetBranch,
    category,
    name: payload.name,
    code,
    sortOrder: payload.sortOrder ?? 0,
    isActive: payload.isActive ?? true,
  });
  await audit(req, 'master_data.create', 'MasterDataItem', null, item.toObject(), String(item._id));
  return { item };
}

export async function updateMasterItem(req, category, id, payload) {
  if (category === 'amenities') {
    const item = await Amenity.findById(id);
    if (!item) throw new NotFoundError('Amenity not found');
    if (item.branch) resolveTargetBranchId(req, String(item.branch));
    else if (req.user.roleName !== 'Super Admin') {
      throw new ForbiddenError('Only Super Admin can edit global master data');
    }

    const before = item.toObject();
    if (payload.name !== undefined) {
      item.name = payload.name;
      item.slug = slugify(payload.name);
    }
    if (payload.icon !== undefined) item.icon = payload.icon;
    if (payload.amenityCategory !== undefined) item.category = payload.amenityCategory;
    if (payload.sortOrder !== undefined) item.sortOrder = payload.sortOrder;
    if (payload.isActive !== undefined) item.isActive = payload.isActive;
    await item.save();
    await audit(req, 'master_data.update', 'Amenity', before, item.toObject(), String(item._id));
    return { item };
  }

  const item = await MasterDataItem.findOne({ _id: id, category });
  if (!item) throw new NotFoundError('Master data item not found');
  if (item.branch) resolveTargetBranchId(req, String(item.branch));
  else if (req.user.roleName !== 'Super Admin') {
    throw new ForbiddenError('Only Super Admin can edit global master data');
  }

  const before = item.toObject();
  if (payload.name !== undefined) item.name = payload.name;
  if (payload.code !== undefined) item.code = payload.code.toUpperCase();
  if (payload.sortOrder !== undefined) item.sortOrder = payload.sortOrder;
  if (payload.isActive !== undefined) item.isActive = payload.isActive;
  await item.save();
  await audit(
    req,
    'master_data.update',
    'MasterDataItem',
    before,
    item.toObject(),
    String(item._id)
  );
  return { item };
}

export async function deleteMasterItem(req, category, id) {
  if (category === 'amenities') {
    const item = await Amenity.findById(id);
    if (!item) throw new NotFoundError('Amenity not found');
    if (item.branch) resolveTargetBranchId(req, String(item.branch));
    else if (req.user.roleName !== 'Super Admin') {
      throw new ForbiddenError('Only Super Admin can delete global master data');
    }
    await Amenity.deleteOne({ _id: id });
    await audit(req, 'master_data.delete', 'Amenity', item.toObject(), null, String(id));
    return { deleted: true };
  }

  const item = await MasterDataItem.findOne({ _id: id, category });
  if (!item) throw new NotFoundError('Master data item not found');
  if (item.branch) resolveTargetBranchId(req, String(item.branch));
  else if (req.user.roleName !== 'Super Admin') {
    throw new ForbiddenError('Only Super Admin can delete global master data');
  }
  await MasterDataItem.deleteOne({ _id: id });
  await audit(req, 'master_data.delete', 'MasterDataItem', item.toObject(), null, String(id));
  return { deleted: true };
}
