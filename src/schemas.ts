/**
 * Collection Schemas — single source of truth for worker and frontend.
 */

import type { CollectionSchema } from 'deepspace/schema'
import { usersSchema } from './schemas/users-schema'
import { settingsSchema } from './schemas/admin-schema'
import { aiChatSchemas } from './schemas/ai-chat-schema'
import { scansSchema } from './schemas/scans-schema'
import { findingsSchema } from './schemas/findings-schema'
import { activitySchema } from './schemas/activity-schema'

export const schemas: CollectionSchema[] = [
  usersSchema,
  settingsSchema,
  ...aiChatSchemas,
  scansSchema,
  findingsSchema,
  activitySchema,
]
