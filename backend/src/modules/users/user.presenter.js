const presentTeamLinks = (user) => {
  if (!user.memberships && !user.managedTeams) return undefined;
  const members = (user.memberships ?? []).map((m) => ({
    id: m.id,
    kind: 'member',
    teamId: m.teamId,
    teamName: m.team?.name ?? '',
    teamIsActive: m.team?.isActive ?? true,
    startedAt: m.joinedAt,
    endedAt: m.leftAt,
    isActive: m.leftAt === null,
  }));
  const managers = (user.managedTeams ?? []).map((m) => ({
    id: m.id,
    kind: 'manager',
    teamId: m.teamId,
    teamName: m.team?.name ?? '',
    teamIsActive: m.team?.isActive ?? true,
    startedAt: m.assignedAt,
    endedAt: m.endedAt,
    isActive: m.endedAt === null,
  }));
  const all = [...managers, ...members].sort(
    (a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime(),
  );
  return {
    active: all.filter((link) => link.isActive),
    history: all.filter((link) => !link.isActive),
  };
};

export const presentUser = (user) => {
  const teamLinks = presentTeamLinks(user);
  return {
    id: user.id,
    name: user.name,
    email: user.emailNormalized,
    role: {
      id: user.role.id,
      code: user.role.code,
      label: user.role.label,
    },
    isActive: user.isActive,
    version: user.version,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    ...(teamLinks ? { teamLinks } : {}),
  };
};
