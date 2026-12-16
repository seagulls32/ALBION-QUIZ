const day = 24 * 60 * 60 * 1000;

export const managerNameKey = value => typeof value === 'string'
  ? value.toLowerCase().replace(/ß/g, 'ss').replace(/ı/g, 'i')
    .normalize('NFD').replace(/[^a-z]/g, '')
  : '';

export function managerLeadPoints(pick, round) {
  const result = round?.result;
  const name = managerNameKey(pick?.manager);
  if (!name || !Number.isFinite(result?.at) || !Number.isFinite(pick.submittedAt)) return 0;
  if (pick.submittedAt < round.opensAt || pick.submittedAt >= Math.min(round.closesAt, result.at)) return 0;
  if (![result.manager, ...Object.values(result.aliases || {})].some(alias => managerNameKey(alias) === name)) return 0;

  const lead = (result.at - pick.submittedAt) / day;
  if (lead >= 90) return 10;
  if (lead >= 30) return 6;
  if (lead >= 14) return 3;
  return 1;
}
