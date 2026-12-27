/** Common Reward Policy editor used by admin and seller catalogue forms. */
export interface RewardFields {
  bonus_eligible: boolean | null;
  bonus_commission_percent: string;
  bonus_fixed_rupees: string;
  cp_points: string;
}
export function RewardPolicyFields({value,onChange,item=false}:{value:RewardFields,onChange:(key:keyof RewardFields,value:string|boolean|null)=>void,item?:boolean}){
  return <fieldset style={{padding:20,border:'1px solid #e7d7ce',borderRadius:14,background:'#fffaf5',margin:'18px 0'}}>
    <legend style={{fontWeight:800}}>Bonus wallet &amp; CP points</legend>
    <p style={{marginTop:0,fontSize:13}}>Bonus value is in rupees. Commission is earned only after a successful payment and confirmed delivery. CP points convert at 100 CP = ₹60 redeemable; ₹40 is the platform share.</p>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(210px,1fr))',gap:16}}>
      <label>Bonus payment eligibility
        <select value={value.bonus_eligible===null?'inherit':value.bonus_eligible?'yes':'no'} onChange={e=>onChange('bonus_eligible',e.target.value==='inherit'?null:e.target.value==='yes')}>
          {item&&<option value="inherit">Inherit category</option>}
          <option value="yes">Bonus wallet payments allowed</option><option value="no">Bonus wallet payments not allowed</option>
        </select>
      </label>
      <label>Bonus commission (%)
        <input type="number" min="0" max="100" step="0.01" value={value.bonus_commission_percent} onChange={e=>onChange('bonus_commission_percent',e.target.value)} placeholder={item?'Inherit category':'e.g. 1 or 2'}/>
        <small>Percentage of the selling price; blank inherits the category on items.</small>
      </label>
      <label>Bonus fixed amount (₹ per item, optional)
        <input type="number" min="0" step="0.01" value={value.bonus_fixed_rupees} onChange={e=>onChange('bonus_fixed_rupees',e.target.value)} placeholder="None"/>
        <small>Fixed rupees take priority over the percentage.</small>
      </label>
      <label>CP points per purchased unit
        <input type="number" min="0" max="100000" step="1" value={value.cp_points} onChange={e=>onChange('cp_points',e.target.value)} placeholder={item?'Inherit category':'e.g. 100'}/>
        <small>Leave blank on an item to use its category's CP points.</small>
      </label>
    </div>
  </fieldset>;
}
