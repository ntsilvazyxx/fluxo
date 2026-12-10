const isNonProduction = (config) => (config?.nodeEnv ?? 'production') !== 'production';

// The ADMIN MASTER remains a technical administration profile. Task creation is
// an explicit, non-production-only exception and stays disabled by default.
export const hasHmlTaskOperatorException = (config, userId) =>
  config?.hml === true && isNonProduction(config) && Boolean(userId) && config.hmlTaskOperatorId === userId;

export const canAdminOpenDiligence = (config, userId) =>
  hasHmlTaskOperatorException(config, userId);

export const canAdminCreateTask = (config, userId) => isNonProduction(config) &&
  (config?.adminTaskCreationEnabled === true || hasHmlTaskOperatorException(config, userId));

export const featureFlags = (config, userId) => ({ adminTaskCreation: canAdminCreateTask(config, userId) });
