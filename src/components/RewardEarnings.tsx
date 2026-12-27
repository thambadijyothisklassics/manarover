import type { RewardPolicy } from "../lib/rewardEstimates";
import { estimatedRewards, rupeesText } from "../lib/rewardEstimates";
import "../styles/reward-earnings.css";

type Props = { policy: RewardPolicy; unitPrice: number; quantity?: number; detailed?: boolean; className?: string; showZeroCp?: boolean };
/** Rewards earned after successful payment and confirmed delivery, NOT a discount from today's price. */
export function RewardEarnings({ policy, unitPrice, quantity = 1, detailed = false, className = "", showZeroCp = false }: Props) {
  const { bonusRupees, cpPoints, cpRedeemableRupees, eligibleForBonusPayment } = estimatedRewards(policy, unitPrice, quantity);
  if (!bonusRupees && !cpPoints && !eligibleForBonusPayment && !showZeroCp) return null;
  return <div className={`rewards-earnings ${detailed ? "detailed" : ""} ${className}`.trim()} aria-label="Estimated rewards">
    <div className="rewards-badges">
      {bonusRupees > 0 && <span className="reward-badge bonus">🎁 Earn {rupeesText(bonusRupees)} bonus</span>}
      {(cpPoints > 0 || showZeroCp) && <span className="reward-badge cp">✦ {cpPoints > 0 ? "Earn " : ""}{cpPoints.toLocaleString("en-IN")} CP {cpPoints > 0 ? <small>({rupeesText(cpRedeemableRupees)} redeemable)</small> : <small>Not configured</small>}</span>}
      {eligibleForBonusPayment && <span className="reward-badge eligible">Bonus Wallet accepted</span>}
    </div>
    {detailed && <p className="reward-posting-note">Estimated rewards for {quantity} unit{quantity === 1 ? "" : "s"}. Added to your wallets only after payment succeeds and delivery is confirmed. CP value uses the 60% customer share; the other 40% is allocated to the platform. Rewards are not deducted from the product price.</p>}
  </div>;
}
