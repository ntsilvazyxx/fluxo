export function hasVerifiedRecoveryEmail(user) {
  return Boolean(
    user?.isActive && !user.deletedAt && user.recoveryEmailVerifiedAt &&
    user.recoveryEmailVerified && user.recoveryEmailVerified === user.emailNormalized,
  );
}

export function matchesRecoveryChannel(user, recovery) {
  return hasVerifiedRecoveryEmail(user) &&
    user.recoveryEmailVerified === recovery.recoveryEmail &&
    user.recoveryEmailVerifiedAt.valueOf() === recovery.recoveryEmailVerifiedAt?.valueOf();
}

export function invalidateRecoveries(tx, userId, now) {
  return tx.passwordResetToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: now } });
}
