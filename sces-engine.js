/* Illustrative browser port. Source: SCES commit 55e89a2, risk/rules.py and workflow/service.py.
   No server, database, authentication, durable audit or original Streamlit runtime is provided here. */
(function (root) {
  'use strict';
  const revision='55e89a277a1a49b3c6036e03af41b973cabb05fa';
  const scale=1000000n;
  // Fixed-point comparisons prevent binary floating-point errors at the source's decimal thresholds.
  function decimal(value){const s=String(value);if(!/^-?\d+(\.\d{1,6})?$/.test(s))throw Error('Use numbers with at most six decimal places.');const neg=s.startsWith('-');const [whole,fraction='']=s.replace('-','').split('.');return (BigInt(whole)*scale+BigInt(fraction.padEnd(6,'0')))*(neg?-1n:1n);}
  function day(value){if(!/^\d{4}-\d{2}-\d{2}$/.test(value))throw Error('Enter a valid date.');const d=new Date(value+'T00:00:00Z');if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==value)throw Error('Enter a valid date.');return Math.floor(+d/86400000);}
  function scoreBand(score){return score<30?'monitor':score<50?'medium':score<70?'high':'critical';}
  function score(input,linked=false){
    const rows=[];const add=(code,family,status,points,explanation)=>rows.push({code,family,status,gross:points,adjustment:0,applied:points,explanation});
    const r=decimal(input.residual_quantity),asof=day(input.as_of_date),need=day(input.need_date),order=day(input.order_date);
    const confirmed=input.confirmed_date?day(input.confirmed_date):null,eta=input.expected_receipt_date?day(input.expected_receipt_date):null;
    const daysToNeed=need-asof;
    if(confirmed===null)add('RPR-DLY-01','delivery','unavailable',0,'Confirmed date unavailable');
    else {const yes=r>0n&&asof>confirmed;add('RPR-DLY-01','delivery',yes?'triggered':'available-not-triggered',yes?30:0,'Confirmed delivery overdue');}
    if(eta===null)add('RPR-DLY-02','delivery','unavailable',0,'Expected receipt date unavailable');
    else {const late=eta-need;const p=late>=4?20:late>=1?10:0;add('RPR-DLY-02','delivery',p?'triggered':'available-not-triggered',p,late>=4?'Expected receipt 4+ days after need':'Expected receipt 1–3 days after need');}
    const expected=eta??confirmed;
    if(input.lead_time_baseline_days===null||expected===null)add('RPR-DLY-03','delivery','unavailable',0,'Lead-time baseline or expected date unavailable');
    else {const baseline=decimal(input.lead_time_baseline_days);const yes=baseline>0n&&BigInt(expected-order)*scale*100n>baseline*120n;add('RPR-DLY-03','delivery',yes?'triggered':'available-not-triggered',yes?10:0,'Expected lead time exceeds 120% of baseline');}
    const invMissing=input.inventory_available_quantity===null||input.safety_stock_quantity===null||input.demand_until_receipt===null||input.inventory_stale||input.demand_unavailable;
    if(invMissing){add('RPR-INV-01','inventory','unavailable',0,'Inventory or demand coverage unavailable');add('RPR-INV-02','inventory','unavailable',0,'Shortfall inherits unavailable inventory inputs');}
    else {const pab=decimal(input.inventory_available_quantity)-decimal(input.safety_stock_quantity)-decimal(input.demand_until_receipt);const stockout=pab<0n;const material=stockout&&(-pab)*4n>=(r>scale?r:scale);add('RPR-INV-01','inventory',stockout?'triggered':'available-not-triggered',stockout?25:0,'Projected balance below zero before receipt');add('RPR-INV-02','inventory',material?'triggered':'available-not-triggered',material?5:0,'Shortfall at least 25% of residual quantity');}
    const near=daysToNeed>=0&&daysToNeed<=7,missingConfirmation=confirmed===null&&eta===null;
    const vis=r>0n&&near&&missingConfirmation;add('RPR-VIS-01','visibility_data',vis?'triggered':'available-not-triggered',vis?15:0,'No confirmation or ETA within seven days of need');
    const coreMissing=input.inventory_stale||input.demand_unavailable||input.inventory_available_quantity===null;add('RPR-DAT-01','visibility_data',coreMissing?'triggered':'available-not-triggered',coreMissing?(near?15:5):0,'Core evidence unavailable or stale');
    if(input.supplier_otif_rate===null||input.supplier_observation_count===null||input.supplier_observation_count<20)add('RPR-SUP-01','supplier','unavailable',0,'Insufficient supplier history');
    else {const yes=decimal(input.supplier_otif_rate)<850000n;add('RPR-SUP-01','supplier',yes?'triggered':'available-not-triggered',yes?15:0,'Supplier OTIF below 85%, with at least 20 observations');}
    if(input.recent_otif_rate===null||input.recent_observation_count===null||input.prior_otif_rate===null||input.prior_observation_count===null||input.recent_observation_count<8||input.prior_observation_count<12)add('RPR-SUP-02','supplier','unavailable',0,'Insufficient recent or prior supplier history');
    else {const recent=decimal(input.recent_otif_rate);const yes=decimal(input.prior_otif_rate)-recent>=100000n&&recent<900000n;add('RPR-SUP-02','supplier',yes?'triggered':'available-not-triggered',yes?5:0,'OTIF deterioration ≥10 percentage points and recent OTIF <90%');}
    const criticality=(input.criticality||'').toLowerCase().replaceAll('_','-');
    if(input.criticality===null)add('RPR-CON-01','consequence','invalid',0,'Criticality missing');
    else {const yes=['service-critical','production-critical'].includes(criticality);add('RPR-CON-01','consequence',yes?'triggered':'available-not-triggered',yes?5:0,'Service- or production-critical item');}
    if(input.residual_value_aud===null)add('RPR-CON-02','consequence','invalid',0,'Residual value unavailable');
    else {const v=decimal(input.residual_value_aud);const p=v>=150000n*scale?10:v>=50000n*scale?5:0;add('RPR-CON-02','consequence',p?'triggered':'available-not-triggered',p,'Outstanding value ≥AUD 50,000 / ≥AUD 150,000');}
    add('RPR-MIT-01','mitigation',input.mitigation_fully_approved?'triggered':'available-not-triggered',input.mitigation_fully_approved?-15:0,'Approved full-coverage mitigation');
    const caps={delivery:40,inventory:30,visibility_data:15,supplier:15,consequence:15};
    for(const [family,cap]of Object.entries(caps)){const members=rows.filter(x=>x.family===family);let excess=members.reduce((s,x)=>s+x.gross,0)-cap;for(const row of [...members].reverse()){if(excess<=0)break;if(row.gross<=0)continue;const cut=Math.min(excess,row.gross);row.adjustment=-cut;row.applied-=cut;excess-=cut;}}
    const value=Math.min(100,Math.max(0,rows.reduce((s,x)=>s+x.applied,0))),missing=rows.filter(x=>['invalid','unavailable'].includes(x.status)).map(x=>x.code);
    const controlled=['service-critical','production-critical'].includes(criticality)||(input.residual_value_aud!==null&&decimal(input.residual_value_aud)>=100000n*scale);
    const basis=value>=50?'OPEN_SCORE':near&&controlled&&missing.length?'OPEN_CRITICAL_DATA_GAP':value>=30&&value<50&&daysToNeed>=0&&daysToNeed<=14&&controlled?'OPEN_CONTROLLED_ORDER':null;
    return {score:value,band:scoreBand(value),confidence:missing.length?'qualified':'complete',openingEligible:basis!==null,openingBasis:basis,disposition:linked?'linked-existing-active-episode':basis?'opening-eligible-no-workflow':'below-opening-threshold',missing,contributions:rows};
  }
  const base={po_line_id:'WALK-001',site_id:'DEMO-MEL',supplier_id:'SYN-SUPPLIER',product_id:'SYN-ITEM',as_of_date:'2026-06-30',order_date:'2026-06-01',need_date:'2026-06-21',confirmed_date:'2026-06-20',expected_receipt_date:'2026-06-23',residual_quantity:'65.2006',base_quantity:'65.2006',residual_value_aud:'28698.70',criticality:'standard',inventory_available_quantity:'0',safety_stock_quantity:'0',demand_until_receipt:'20',inventory_stale:false,demand_unavailable:false,supplier_otif_rate:'0.95',supplier_observation_count:30,recent_otif_rate:'0.95',recent_observation_count:10,prior_otif_rate:'0.95',prior_observation_count:20,lead_time_baseline_days:'30',mitigation_fully_approved:false};
  const presets={late:{...base},healthy:{...base,confirmed_date:'2026-07-02',expected_receipt_date:'2026-06-21',inventory_available_quantity:'1000',residual_value_aud:'268943.40'},missing:{...base,as_of_date:'2026-06-28',need_date:'2026-06-30',confirmed_date:null,expected_receipt_date:null,inventory_available_quantity:null,inventory_stale:true,demand_unavailable:true,criticality:'production-critical'}};
  const states=['open','assigned','investigating','action_agreed','monitoring','resolved','closed','suppressed'];
  const transitions=[['open','assigned'],['assigned','investigating'],['investigating','action_agreed'],['action_agreed','monitoring'],['monitoring','resolved'],['resolved','closed'],['resolved','investigating']];
  const users=['buyer01','buyer02','buyer03'];
  const allowedTransition=(from,to)=>transitions.some(([a,b])=>a===from&&b===to);
  const workloadActive=state=>['open','assigned','investigating','action_agreed','monitoring','resolved'].includes(state);
  const clone=value=>JSON.parse(JSON.stringify(value));
  function newSession(){return {state:null,owner:null,events:[],actions:[],approvals:[],openingScore:null};}
  function command(current,action,options={}){
    const actor=options.actor||'buyer01';if(!users.includes(actor))throw Error('Select an active simulated human user.');
    const s=clone(current),note=(options.note||'').trim();const record=(type,text)=>s.events.push({sequence:s.events.length+1,type,state:s.state,actor,text});
    const checkApproval=()=>{if(!users.includes(options.approver))throw Error('Select an active simulated approver.');if(options.approver===actor)throw Error('Self-approval rejected. Choose a different simulated approver.');};
    const requireNote=()=>{if(!note)throw Error('Enter a reason, note or agreed action.');if(note.length>600)throw Error('Keep this illustrative note under 600 characters.');};
    if(action==='open'){if(s.state){return s;}if(!options.score?.openingEligible)throw Error('This candidate is not eligible to open under the source rules.');s.state='open';s.openingScore=options.score.score;record('state_changed','Synthetic candidate opened.');return s;}
    if(!s.state)throw Error('Open an eligible candidate first.');if(s.state==='closed')throw Error('Closed cases are read-only. Reset to start a separate walkthrough.');
    if(action==='assign'){if(!users.includes(options.owner))throw Error('Select an owner.');requireNote();s.owner=options.owner;if(s.state==='open')s.state='assigned';record('ownership_changed',note);}
    else if(action==='note'){if(s.state!=='investigating')throw Error('Investigation notes require Investigating.');requireNote();s.actions.push({type:'investigation_note',text:note,actor});record('investigation_note',note);}
    else if(action==='agree'){if(!allowedTransition(s.state,'action_agreed'))throw Error('Agree an action during Investigating.');requireNote();if(!users.includes(options.owner))throw Error('Select an action owner.');s.state='action_agreed';record('state_changed','Action agreement recorded.');s.actions.push({type:'action_agreement',text:note,owner:options.owner,actor});record('action_agreement',note);}
    else if(action==='revise'){if(!['action_agreed','monitoring'].includes(s.state)||!s.actions.some(x=>x.type==='action_agreement'))throw Error('An existing agreement is required.');requireNote();s.actions.push({type:'action_agreement',text:note,actor,revised:true});record('action_agreement_revised',note);}
    else if(action==='observe'){if(s.state!=='monitoring')throw Error('Observations require Monitoring.');requireNote();s.actions.push({type:'monitoring_observation',text:note,actor});record('monitoring_observation',note);}
    else if(action==='suppress'){if(s.state==='suppressed')throw Error('The case is already Suppressed.');requireNote();checkApproval();if(!options.evidence?.trim())throw Error('Suppression requires an evidence reference.');if(!options.expiry||day(options.expiry)<=day(options.asof||base.as_of_date))throw Error('Suppression expiry must be after the synthetic assessment date.');s.approvals.push({type:'suppression',requester:actor,approver:options.approver});s.state='suppressed';record('suppression',note+' | Evidence: '+options.evidence+' | Expires: '+options.expiry);}
    else {const target={investigate:'investigating',monitor:'monitoring',resolve:'resolved',close:'closed',reopen:'investigating'}[action];if(!target||!allowedTransition(s.state,target))throw Error('This transition is not allowed from '+s.state+'.');requireNote();if(['resolved','closed'].includes(target)){checkApproval();s.approvals.push({type:target==='resolved'?'resolution':'closure',requester:actor,approver:options.approver});}const old=s.state;s.state=target;record(old==='resolved'&&target==='investigating'?'reopened':'state_changed',note);}
    return s;
  }
  root.ScecsEngine=Object.freeze({revision,score,scoreBand,presets,states,transitions,allowedTransition,workloadActive,newSession,command});
})(globalThis);
