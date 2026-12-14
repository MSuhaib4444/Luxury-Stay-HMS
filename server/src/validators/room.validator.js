import { z } from 'zod';
import { ROOM_STATUSES } from '../models/constants.js';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier');

const imageSchema = z.object({
  url: z.string().trim().min(1),
  alt: z.string().trim().optional().default(''),
  isPrimary: z.boolean().optional().default(false),
});

export const idParamSchema = {
  params: z.object({ id: objectId }),
};

export const listRoomTypesQuerySchema = {
  query: z.object({
    branchId: objectId.optional(),
    includeArchived: z.enum(['true', 'false']).optional(),
    isActive: z.enum(['true', 'false']).optional(),
    search: z.string().trim().optional(),
  }),
};

const roomTypeBodyShape = {
  branch: objectId.optional(),
  name: z.string().trim().min(2, 'Room type name is required').max(100),
  code: z.string().trim().min(1, 'Code is required').max(20).toUpperCase(),
  description: z.string().trim().max(2000).optional().default(''),
  maxAdults: z.coerce.number().int().min(1).max(12).default(2),
  maxChildren: z.coerce.number().int().min(0).max(12).default(1),
  maxOccupancy: z.coerce.number().int().min(1).max(16).optional(),
  bedConfig: z.string().trim().min(1).max(120).optional().default('1 King Bed'),
  sizeSqm: z.coerce.number().min(10).max(2000).optional().default(38),
  view: z.string().trim().max(120).optional().default(''),
  baseRateMinor: z.coerce.number().int().min(0, 'Base price must be non-negative'),
  includedAdults: z.coerce.number().int().min(1).max(12).optional().default(2),
  extraAdultMinor: z.coerce.number().int().min(0).optional().default(0),
  extraChildMinor: z.coerce.number().int().min(0).optional().default(0),
  childFreeAge: z.coerce.number().int().min(0).max(18).optional().default(12),
  amenities: z.array(objectId).optional().default([]),
  images: z.array(imageSchema).optional(),
  gallery: z.array(imageSchema).optional(),
  sortOrder: z.coerce.number().int().min(0).optional().default(0),
  isActive: z.boolean().optional().default(true),
};

export const createRoomTypeSchema = {
  body: z.object(roomTypeBodyShape).refine(
    (b) => {
      const occ = b.maxOccupancy ?? b.maxAdults + b.maxChildren;
      return occ >= b.maxAdults;
    },
    { message: 'Max occupancy must be at least maxAdults', path: ['maxOccupancy'] }
  ),
};

export const updateRoomTypeSchema = {
  params: z.object({ id: objectId }),
  body: z.object(roomTypeBodyShape).partial(),
};

export const listRoomsQuerySchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    branchId: objectId.optional(),
    search: z.string().trim().optional(),
    floor: z.coerce.number().int().optional(),
    wing: z.string().trim().optional(),
    roomType: objectId.optional(),
    status: z.enum(ROOM_STATUSES).optional(),
    feature: z.string().trim().optional(),
    isAccessible: z.enum(['true', 'false']).optional(),
    isSmoking: z.enum(['true', 'false']).optional(),
    includeArchived: z.enum(['true', 'false']).optional(),
    sort: z.string().trim().optional(),
  }),
};

export const createRoomSchema = {
  body: z.object({
    branch: objectId.optional(),
    roomType: objectId,
    roomNumber: z.string().trim().min(1, 'Room number is required').max(20),
    floor: z.coerce.number().int().min(-5).max(200),
    wing: z.string().trim().max(60).optional().default(''),
    isAccessible: z.boolean().optional().default(false),
    isSmoking: z.boolean().optional().default(false),
    features: z.array(z.string().trim().min(1).max(60)).optional().default([]),
    connectingRooms: z.array(objectId).optional().default([]),
    notes: z.string().trim().max(1000).optional().default(''),
    isActive: z.boolean().optional().default(true),
  }),
};

export const bulkCreateRoomsSchema = {
  body: z
    .object({
      branch: objectId.optional(),
      roomType: objectId,
      floor: z.coerce.number().int().min(-5).max(200),
      startNumber: z.coerce.number().int().min(1),
      endNumber: z.coerce.number().int().min(1),
      prefix: z.string().trim().max(10).optional().default(''),
      wing: z.string().trim().max(60).optional().default(''),
      isAccessible: z.boolean().optional().default(false),
      isSmoking: z.boolean().optional().default(false),
      features: z.array(z.string().trim().min(1).max(60)).optional().default([]),
      notes: z.string().trim().max(1000).optional().default(''),
    })
    .refine((b) => b.endNumber >= b.startNumber, {
      message: 'endNumber must be greater than or equal to startNumber',
      path: ['endNumber'],
    })
    .refine((b) => b.endNumber - b.startNumber + 1 <= 200, {
      message: 'Bulk create supports up to 200 rooms per request',
      path: ['endNumber'],
    }),
};

export const cloneRoomSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    roomNumber: z.string().trim().min(1, 'New room number is required').max(20),
    floor: z.coerce.number().int().min(-5).max(200).optional(),
    wing: z.string().trim().max(60).optional(),
    notes: z.string().trim().max(1000).optional(),
  }),
};

export const updateRoomSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    roomType: objectId.optional(),
    roomNumber: z.string().trim().min(1).max(20).optional(),
    floor: z.coerce.number().int().min(-5).max(200).optional(),
    wing: z.string().trim().max(60).optional(),
    isAccessible: z.boolean().optional(),
    isSmoking: z.boolean().optional(),
    features: z.array(z.string().trim().min(1).max(60)).optional(),
    connectingRooms: z.array(objectId).optional(),
    notes: z.string().trim().max(1000).optional(),
    isActive: z.boolean().optional(),
  }),
};

export const transitionStatusSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    status: z.enum(ROOM_STATUSES),
    reason: z.string().trim().max(300).optional().default(''),
  }),
};

export const createOooBlockSchema = {
  params: z.object({ id: objectId }),
  body: z.object({
    startDate: z.string().trim().min(1, 'Start date is required'),
    endDate: z.string().trim().min(1, 'End date is required'),
    reason: z.string().trim().min(3, 'Reason is required').max(300),
    ticket: objectId.nullable().optional(),
  }),
};

export const updateOooBlockSchema = {
  params: z.object({ id: objectId, blockId: objectId }),
  body: z
    .object({
      startDate: z.string().trim().min(1).optional(),
      endDate: z.string().trim().min(1).optional(),
      reason: z.string().trim().min(3).max(300).optional(),
    })
    .refine((b) => Object.keys(b).length > 0, { message: 'At least one field is required' }),
};

export const blockParamSchema = {
  params: z.object({ id: objectId, blockId: objectId }),
};

export const availabilitySearchQuerySchema = {
  query: z.object({
    branchId: objectId,
    checkIn: z.string().trim().min(1, 'Check-in date is required'),
    checkOut: z.string().trim().min(1, 'Check-out date is required'),
    adults: z.coerce.number().int().min(1).max(20).optional().default(1),
    children: z.coerce.number().int().min(0).max(20).optional().default(0),
  }),
};

export const roomAvailabilityQuerySchema = {
  query: z.object({
    branchId: objectId.optional(),
    roomTypeId: objectId.optional(),
    checkIn: z.string().trim().min(1, 'Check-in date is required'),
    checkOut: z.string().trim().min(1, 'Check-out date is required'),
    includeAllStatuses: z.enum(['true', 'false']).optional(),
  }),
};
