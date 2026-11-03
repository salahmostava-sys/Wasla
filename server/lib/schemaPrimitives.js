import { z } from 'zod';

// zod 4 `.uuid()` enforces RFC 4122 version/variant bits; `guid()` keeps the zod 3 shape check.
export const uuidSchema = z.guid();
export const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
