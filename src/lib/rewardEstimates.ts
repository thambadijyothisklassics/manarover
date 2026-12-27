/** Display-only estimates. Final rewards come from the backend order snapshot after payment AND delivery. */
export type RewardSettings = {
  bonus_eligible?: boolean | null;
  bonus_commission_percent?: number | null;
  bonus_fixed_rupees?: number | null;
  cp_points?: number | null;
  cp_points_zero_override?: boolean | null;
};
export type RewardPolicy = {
  bonusEligible: boolean;
  bonusPercent: number;
  bonusFixed: number | null;
  cpPerUnit: number;
};
const hasNumber = (value: unknown) => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));
const safeNumber = (value: unknown) => hasNumber(value) ? Math.max(0, Number(value)) : 0;
const paise = (rupees: number) => Math.round((rupees + Number.EPSILON) * 100);
export const rupeesText = (rupees: number) => `₹${rupees.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export function effectiveRewardPolicy(category: RewardSettings | null | undefined, item: RewardSettings | null | undefined): RewardPolicy {
  const cat = category || {};
  const product = item || {};
  const itemFixed = hasNumber(product.bonus_fixed_rupees);
  const itemPct = hasNumber(product.bonus_commission_percent);
  // Same precedence as backend wallet_rewards.effective_reward().
  const fixed = itemFixed ? safeNumber(product.bonus_fixed_rupees) : itemPct ? null : hasNumber(cat.bonus_fixed_rupees) ? safeNumber(cat.bonus_fixed_rupees) : null;
  const percentage = itemPct ? safeNumber(product.bonus_commission_percent) : safeNumber(cat.bonus_commission_percent);
  return {
    bonusEligible: product.bonus_eligible == null ? Boolean(cat.bonus_eligible) : Boolean(product.bonus_eligible),
    bonusPercent: Math.min(100, percentage),
    bonusFixed: fixed,
    cpPerUnit: Math.max(0, Math.trunc((safeNumber(product.cp_points) > 0 || product.cp_points_zero_override === true) ? safeNumber(product.cp_points) : safeNumber(cat.cp_points))),
  };
}
export function estimatedRewards(policy: RewardPolicy, unitPrice: number, quantity = 1) {
  const units = Number.isFinite(quantity) ? Math.max(0, Math.trunc(quantity)) : 0;
  const price = Number.isFinite(unitPrice) ? Math.max(0, unitPrice) : 0;
  const bonusPerUnitPaise = policy.bonusFixed !== null
    ? paise(policy.bonusFixed)
    : Math.round(paise(price) * policy.bonusPercent / 100);
  const cpPoints = units * policy.cpPerUnit;
  return { bonusRupees: (bonusPerUnitPaise * units) / 100, cpPoints,
    cpRedeemableRupees: (cpPoints * 60) / 100, eligibleForBonusPayment: policy.bonusEligible };
}
