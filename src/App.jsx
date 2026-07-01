import { useState, useMemo, useCallback, useEffect } from "react";
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid,
         Tooltip, ResponsiveContainer, Legend } from "recharts";

// ─── Persistence helper ───────────────────────────────────────────────────────
// Saves each piece of state to the browser so data survives a refresh / reopen.
const load = (key, fallback) => {
  try {
    const raw = localStorage.getItem("fp_" + key);
    return raw !== null ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
};
const usePersist = (key, initial) => {
  const [val, setVal] = useState(() => load(key, initial));
  useEffect(() => {
    try { localStorage.setItem("fp_" + key, JSON.stringify(val)); } catch {}
  }, [key, val]);
  return [val, setVal];
};

// ─── Design Tokens ────────────────────────────────────────────────────────────
const C = {
  page:    "#F0F4F8",
  card:    "#FFFFFF",
  card2:   "#F8FAFC",
  border:  "#E2E8F0",
  dim:     "#CBD5E1",
  ink:     "#1B3A6B",   // authority blue
  green:   "#166534",
  red:     "#B91C1C",
  amber:   "#B45309",
  teal:    "#0D7A6E",
  violet:  "#5B21B6",
  orange:  "#C2410C",
  sky:     "#2563EB",
  text:    "#0F172A",
  muted:   "#64748B",
  // light tints
  greenBg: "#F0FDF4",
  redBg:   "#FEF2F2",
  amberBg: "#FFFBEB",
  inkyBg:  "#EFF6FF",
  tealBg:  "#F0FDFA",
};
const M = { fontFamily:"'IBM Plex Mono','Courier New',monospace" };
const fmt  = n => `৳${Math.abs(Math.round(n)).toLocaleString("en-IN")}`;
const fmtL = n => `${(Math.abs(n)/100000).toFixed(1)}L`;
const sgn  = n => (n >= 0 ? "+" : "−") + fmt(Math.abs(n));
const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const uid  = () => `${Date.now()}-${Math.random().toString(36).slice(2,7)}`;

// ─── Seed: last 6 months (all zeros) ─────────────────────────────────────────
const make6Months = () => Array.from({length:6}, (_,i) => {
  const d = new Date(); d.setMonth(d.getMonth() - 5 + i);
  return {
    key:   `${d.getFullYear()}-${d.getMonth()}`,
    label: `${MONTHS[d.getMonth()]} '${String(d.getFullYear()).slice(2)}`,
    income: 0, expenses: 0,
    projected: {}, actual: {}, transactions: [],
  };
});

// ─── Bangladesh savings instruments ──────────────────────────────────────────
const INSTRUMENTS = [
  {
    id:"dps", label:"DPS", full:"Deposit Pension Scheme",
    color:"green", colorBg:"greenBg",
    desc:"Monthly fixed savings with bank. 7–10% p.a. Compounded at maturity.",
    fields:[
      {k:"bank",    l:"Bank Name",            tp:"text", ph:"e.g. BRAC Bank"},
      {k:"monthly", l:"Monthly Deposit (৳)",  tp:"number"},
      {k:"rate",    l:"Annual Interest (%)",   tp:"number", ph:"7–10"},
      {k:"months",  l:"Tenure (months)",       tp:"number", ph:"24, 36, 60…"},
    ],
    value: inv => {
      const r=inv.rate/100/12, n=inv.months||0, m=inv.monthly||0;
      if(!r) return m*n;
      return m*((Math.pow(1+r,n)-1)/r)*(1+r);
    },
    summary: inv => `${fmt(inv.monthly||0)}/mo · ${inv.rate||0}% · ${inv.months||0} mo`,
  },
  {
    id:"sanchaypatra", label:"Sanchaypatra", full:"National Savings Certificate",
    color:"teal", colorBg:"tealBg",
    desc:"Government-backed. Best risk-free return in Bangladesh. Available at Bangladesh Bank, Sonali Bank & Post Offices.",
    fields:[
      {k:"subtype",   l:"Type", tp:"select", options:[
        {v:"5yr",    l:"5-Year Bangladesh (11.28% p.a.)"},
        {v:"family", l:"Family Sanchaypatra (11.52% — quarterly payout)"},
        {v:"pension",l:"Pensioner Sanchaypatra (11.76% — quarterly payout)"},
        {v:"3yr",    l:"3-Year Bangladesh (11.04% p.a.)"},
      ]},
      {k:"principal", l:"Purchase Amount (৳)", tp:"number"},
    ],
    value: inv => {
      const r={yr5:0.1128,family:0.1152,pension:0.1176,yr3:0.1104};
      const n={yr5:5,family:5,pension:5,yr3:3};
      const k=(inv.subtype||"yr5").replace("5yr","yr5").replace("3yr","yr3");
      return (inv.principal||0)*(1+(r[k]||0.1128)*(n[k]||5));
    },
    summary: inv => `${fmt(inv.principal||0)} · ${inv.subtype||"5yr"}`,
  },
  {
    id:"fdr", label:"FDR", full:"Fixed Deposit Receipt",
    color:"sky", colorBg:"inkyBg",
    desc:"Lump-sum fixed-term deposit. 7–9% p.a. Zero risk. Available at all commercial banks.",
    fields:[
      {k:"bank",      l:"Bank Name",           tp:"text"},
      {k:"principal", l:"Deposit Amount (৳)",  tp:"number"},
      {k:"rate",      l:"Annual Interest (%)",  tp:"number", ph:"7–9"},
      {k:"months",    l:"Tenure (months)",      tp:"number"},
    ],
    value: inv => (inv.principal||0)*(1+(inv.rate||0)/100*(inv.months||0)/12),
    summary: inv => `${fmt(inv.principal||0)} · ${inv.rate||0}% · ${inv.months||0} mo`,
  },
  {
    id:"mutual", label:"Mutual Fund", full:"Mutual Fund / SIP",
    color:"violet", colorBg:"inkyBg",
    desc:"Monthly SIP or lump sum. 10–15% historical average. Moderate risk. ICB, BRAC Asset, DBH Finance.",
    fields:[
      {k:"fund",        l:"Fund Name",            tp:"text", ph:"ICB, BRAC Asset, DBH Finance…"},
      {k:"monthly",     l:"Monthly SIP (৳)",      tp:"number"},
      {k:"currentVal",  l:"Current Market Value (৳)", tp:"number"},
      {k:"expectedRate",l:"Expected Return (% p.a.)", tp:"number", ph:"10–15"},
    ],
    value: inv => inv.currentVal||0,
    summary: inv => `${inv.fund||"Fund"} · ${fmt(inv.monthly||0)}/mo`,
  },
  {
    id:"life_ins", label:"Life Insurance", full:"Life Insurance Policy",
    color:"orange", colorBg:"amberBg",
    desc:"Protection + savings element. Providers: MetLife, Delta Life, Pragati Life, Sun Life Bangladesh.",
    fields:[
      {k:"provider",    l:"Provider",             tp:"text", ph:"MetLife, Delta Life…"},
      {k:"premium",     l:"Premium Amount (৳)",   tp:"number"},
      {k:"freq",        l:"Frequency",             tp:"select", options:[
        {v:"monthly",l:"Monthly"},{v:"quarterly",l:"Quarterly"},{v:"annual",l:"Annual"}
      ]},
      {k:"sumAssured",  l:"Sum Assured (৳)",       tp:"number"},
      {k:"matYear",     l:"Maturity Year",          tp:"number"},
    ],
    value: inv => inv.sumAssured||0,
    summary: inv => `${inv.provider||"Provider"} · ${fmt(inv.sumAssured||0)} assured`,
  },
  {
    id:"health_ins", label:"Health Insurance", full:"Health Insurance",
    color:"orange", colorBg:"amberBg",
    desc:"Medical cost coverage. Providers: Green Delta, MetLife, Pragati, Pioneer Insurance, SBC.",
    fields:[
      {k:"provider", l:"Provider",             tp:"text"},
      {k:"premium",  l:"Annual Premium (৳)",   tp:"number"},
      {k:"coverage", l:"Coverage Amount (৳)",  tp:"number"},
      {k:"members",  l:"No. of Members",       tp:"number"},
    ],
    value: inv => inv.coverage||0,
    summary: inv => `${inv.provider||"Provider"} · ${fmt(inv.coverage||0)} coverage`,
  },
  {
    id:"savings", label:"Savings A/C", full:"Bank Savings Account",
    color:"sky", colorBg:"inkyBg",
    desc:"Highly liquid. 3–5% p.a. Best for emergency fund parking.",
    fields:[
      {k:"bank",    l:"Bank Name",           tp:"text"},
      {k:"balance", l:"Current Balance (৳)", tp:"number"},
      {k:"rate",    l:"Interest Rate (%)",    tp:"number", ph:"3–5"},
    ],
    value: inv => inv.balance||0,
    summary: inv => `${inv.bank||"Bank"} · ${fmt(inv.balance||0)}`,
  },
  {
    id:"bonds", label:"T-Bonds", full:"Treasury Bonds / Bills",
    color:"teal", colorBg:"tealBg",
    desc:"Risk-free government instruments via Bangladesh Bank. 8–11% p.a.",
    fields:[
      {k:"btype",    l:"Type", tp:"select", options:[
        {v:"tbill",l:"T-Bill (91 / 182 / 364 day)"},{v:"tbond",l:"T-Bond (2 / 5 / 10 / 20 year)"}
      ]},
      {k:"principal",l:"Face Value (৳)",    tp:"number"},
      {k:"rate",     l:"Coupon Rate (% p.a.)",tp:"number", ph:"8–11"},
      {k:"months",   l:"Remaining (months)", tp:"number"},
    ],
    value: inv => (inv.principal||0)*(1+(inv.rate||0)/100*(inv.months||0)/12),
    summary: inv => `${inv.btype||"T-Bond"} · ${fmt(inv.principal||0)}`,
  },
  {
    id:"stocks", label:"Share Market", full:"Share Market / Stocks",
    color:"violet", colorBg:"inkyBg",
    desc:"DSE / CSE listed equities via CDBL demat. High risk, high potential return.",
    fields:[
      {k:"broker",   l:"Broker / DP",           tp:"text", ph:"ICB, Lanka Bangla, IDLC…"},
      {k:"currentVal",l:"Current Market Value (৳)",tp:"number"},
      {k:"costBasis",l:"Total Purchase Price (৳)", tp:"number"},
    ],
    value: inv => inv.currentVal||0,
    summary: inv => `${inv.broker||"Broker"} · ${fmt(inv.currentVal||0)}`,
  },
  {
    id:"equity", label:"Private Equity", full:"Private Company Stake",
    color:"violet", colorBg:"inkyBg",
    desc:"Direct ownership stake in a private limited company. Illiquid.",
    fields:[
      {k:"company",   l:"Company Name",         tp:"text"},
      {k:"stake",     l:"Your Stake (%)",        tp:"number"},
      {k:"valuation", l:"Company Valuation (৳)", tp:"number"},
    ],
    value: inv => (inv.valuation||0)*(inv.stake||0)/100,
    summary: inv => `${inv.company||"Company"} · ${inv.stake||0}% stake`,
  },
  {
    id:"real_estate", label:"Real Estate", full:"Property / Real Estate",
    color:"amber", colorBg:"amberBg",
    desc:"Track property value, purchase price and rental income.",
    fields:[
      {k:"location",  l:"Location",              tp:"text"},
      {k:"currentVal",l:"Current Market Value (৳)",tp:"number"},
      {k:"costBasis", l:"Purchase Price (৳)",    tp:"number"},
      {k:"rent",      l:"Monthly Rental Income (৳)",tp:"number"},
    ],
    value: inv => inv.currentVal||0,
    summary: inv => `${inv.location||"Location"} · ${fmt(inv.currentVal||0)}`,
  },
];

const ALL_CATS = [
  "Rent & Utilities","Food & Groceries","Transport","School / Tuition",
  "Family Support","Healthcare","Dining Out","Entertainment",
  "Clothing","Phone & Internet","Personal Care","Investment EMI","Other",
];

// ─── Calculations ─────────────────────────────────────────────────────────────
function calcPayoff(debts, bonusAmt=0, bonusMo=12) {
  if (!debts.length) return { months:0, snaps:[] };
  const sorted = [...debts].sort((a,b) => b.rate - a.rate);
  let bals = sorted.map(d => ({ ...d, rem: d.balance||0 }));
  const snaps=[]; let mo=0;
  while (bals.some(b=>b.rem>100) && mo<360) {
    mo++;
    let freed=0;
    bals = bals.map(d => {
      if (d.rem<=0) { freed+=d.emi||0; return d; }
      const interest = d.rem*(d.rate||0)/100/12;
      const payment  = d.isCC ? Math.max(d.minDue||0, d.emi||0) : (d.emi||0);
      if (!payment) return d;
      const nr = Math.max(0, d.rem+interest-payment);
      if (nr===0) freed+=payment;
      return { ...d, rem:nr };
    });
    let extra=freed+(mo===bonusMo?bonusAmt:0);
    if (extra>0) for (let i=0;i<bals.length;i++) {
      if (bals[i].rem>0) { bals[i]={...bals[i],rem:Math.max(0,bals[i].rem-extra)}; break; }
    }
    const tot=bals.reduce((s,b)=>s+b.rem,0);
    if (mo%3===0||tot<100) snaps.push({mo,total:Math.round(tot)});
  }
  return { months: mo>=360?"360+":mo, snaps };
}

function parseSMS(raw) {
  const ap=[
    /(?:debited|charged|spent|paid)\s+(?:of\s+)?(?:BDT|Tk\.?|৳)\s*([\d,]+(?:\.\d{1,2})?)/i,
    /(?:BDT|Tk\.?|৳)\s*([\d,]+(?:\.\d{1,2})?)\s+(?:has been\s+)?(?:debited|charged|spent)/i,
    /(?:Amount|Amt)[:\s]+(?:BDT|Tk\.?|৳)?\s*([\d,]+(?:\.\d{1,2})?)/i,
    /(?:BDT|Tk\.?)\s*([\d,]+(?:\.\d{1,2})?)/i,
  ];
  let amount=null;
  for (const p of ap) { const m=raw.match(p); if(m){amount=parseFloat(m[1].replace(/,/g,''));break;} }
  const cm=raw.match(/(?:card|a\/c)\s*(?:ending|no\.?|#)?\s*[*xX]*(\d{4})/i);
  const dm=raw.match(/(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|\d{1,2}[\s\-](?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[\s\-]\d{2,4})/i);
  const mm=raw.match(/(?:at|@)\s+([A-Za-z0-9\s&'\-]{3,28}?)(?:\s+on\b|\s+dated|\.|,|$)/i);
  return {
    id:uid(), amount,
    card: cm?cm[1]:"—",
    date: dm?dm[1]:new Date().toLocaleDateString("en-GB"),
    merchant: mm?mm[1].trim():"Merchant",
    type: /credit|cashback|refund|received/i.test(raw)?"credit":"debit",
    splits:[{cat:"Food & Groceries",amt:amount||0}],
  };
}

function genPlan(income, surplus, dti, debts, invTotal, months) {
  const monthly=[], sixMo=[];
  const dtiN=parseFloat(dti)||0;
  const isDef=surplus<0;
  const byRate=[...debts].sort((a,b)=>b.rate-a.rate);
  const top=byRate[0];
  const ccDebts=debts.filter(d=>d.isCC);
  const ccBal=ccDebts.reduce((s,d)=>s+d.balance,0);
  const savRate=income>0?(Math.max(0,surplus)/income*100):0;
  const avgExpArr=months.filter(m=>m.expenses>0);
  const avgExp=avgExpArr.length?avgExpArr.reduce((s,m)=>s+m.expenses,0)/avgExpArr.length:0;
  const expTrend=months.length>1?(months[5].expenses||0)-(months[0].expenses||0):0;

  if (!income) {
    monthly.push({p:"START",c:"ink",t:"Enter Your Income",a:"Add your monthly take-home salary on the Home tab to generate a personalised action plan."});
    return {monthly,sixMo};
  }
  if (isDef) monthly.push({p:"CRITICAL",c:"red",t:"Monthly Deficit",a:`Outgoings exceed income by ${fmt(Math.abs(surplus))}. No saving is possible until this gap is closed. Target debt restructuring or immediate expense cuts.`});
  if (dtiN>50) monthly.push({p:"HIGH",c:"red",t:"Debt Load Critical",a:`DTI at ${dti}% is far above the 35% safe ceiling. Contact lenders to consolidate or extend tenure. Reducing monthly EMIs is the single most impactful lever available.`});
  if (top&&top.rate>=24) monthly.push({p:"HIGH",c:"amber",t:`Attack ${top.name} at ${top.rate}%`,a:`Your costliest debt is costing ${fmt((top.balance||0)*(top.rate||0)/100/12)} in interest every month. Every extra taka must hit this balance first.`});
  if (ccBal>0) monthly.push({p:"HIGH",c:"amber",t:"Pay Above CC Minimums",a:`${fmt(ccBal)} across ${ccDebts.length} credit card(s). Minimum payments extend debt for years at 24–30% interest. Pay as much above the minimum as possible.`});
  if (!isDef&&savRate<10) monthly.push({p:"MEDIUM",c:"amber",t:"Savings Rate Too Low",a:`At ${savRate.toFixed(1)}% savings rate, wealth-building will be slow. Target 20%+ by identifying discretionary categories to cut in the Budget tab.`});
  if (!isDef&&savRate>=20) monthly.push({p:"GOOD",c:"green",t:`Strong ${savRate.toFixed(1)}% Savings Rate`,a:"You're saving above target. Ensure savings are deployed in productive instruments: Sanchaypatra first, then DPS and FDR."});
  if (!isDef&&dtiN<35&&savRate>=10) monthly.push({p:"GOOD",c:"green",t:"Position Healthy",a:"DTI is within safe range and you're saving consistently. Focus on maximising investment returns and building to a 6-month emergency fund."});

  // 6-month
  sixMo.push({p:"PLAN",c:"ink",t:"Build 6-Month Emergency Fund",a:avgExp>0?`You need ${fmt(avgExp*6)} in a liquid FDR or savings account. This is your safety net before any investment. Current investments: ${fmt(invTotal)}.`:`Track 6 months of expenses in the Budget tab to calculate your emergency fund target.`});
  if (debts.length) sixMo.push({p:"PLAN",c:"amber",t:"Debt Avalanche in 6 Months",a:`Attack ${byRate[0]?.name||"your highest-rate debt"} first. When cleared, roll that exact EMI amount into the next. Repeat until free.`});
  if (expTrend>0) sixMo.push({p:"WATCH",c:"amber",t:"Expenses Trending Up",a:`Your spending has increased by ${fmt(Math.abs(expTrend))} over 6 months. Review the Budget tab categories to identify the driver before it compounds.`});
  if (expTrend<0) sixMo.push({p:"GOOD",c:"green",t:"Expenses Trending Down",a:`Spending fell ${fmt(Math.abs(expTrend))} over 6 months. Maintain this discipline and redirect savings to Sanchaypatra or DPS.`});
  sixMo.push({p:"PLAN",c:"teal",t:"Open a Sanchaypatra Account",a:"5-Year Sanchaypatra at 11.28% p.a. is the highest risk-free return available in Bangladesh. Park any lump sums here (bonus, surplus). Max ৳50L per instrument."});
  if (invTotal<(avgExp||1)*6) sixMo.push({p:"PLAN",c:"teal",t:"Start a Monthly DPS",a:`A DPS of even ৳5,000/month at 9% compounds to ${fmt(5000*((Math.pow(1+0.09/12,36)-1)/(0.09/12))*(1+0.09/12))} in 3 years. Start small, automate it.`});

  return {monthly,sixMo};
}

// ─── Primitives ───────────────────────────────────────────────────────────────
const Card = ({children,accent,style:s={}}) => (
  <div style={{background:C.card,border:`1px solid ${C.border}`,
    ...(accent?{borderLeft:`4px solid ${C[accent]||accent}`}:{}),
    borderRadius:"12px",padding:"16px",marginBottom:"12px",...s}}>
    {children}
  </div>
);
const SL = ({children,mb=10}) => (
  <div style={{fontSize:"10px",color:C.muted,textTransform:"uppercase",letterSpacing:"0.15em",
    fontWeight:700,marginBottom:mb}}>{children}</div>
);
const Badge = ({label,color}) => (
  <span style={{fontSize:"9px",fontWeight:700,letterSpacing:"0.12em",textTransform:"uppercase",
    color:C[color]||color,background:`${C[color]||color}1A`,padding:"2px 8px",borderRadius:"4px"}}>
    {label}
  </span>
);
const Kpi = ({label,value,color,sub,wide}) => (
  <div style={{background:C.card,border:`1px solid ${C.border}`,borderRadius:"10px",
    padding:"13px",gridColumn:wide?"1/-1":"auto"}}>
    <div style={{fontSize:"9px",color:C.muted,textTransform:"uppercase",letterSpacing:"0.1em",marginBottom:"4px"}}>{label}</div>
    <div style={{...M,fontSize:"16px",fontWeight:700,color:C[color]||color||C.text}}>{value}</div>
    {sub&&<div style={{fontSize:"9px",color:C.muted,marginTop:"3px"}}>{sub}</div>}
  </div>
);
const FI = ({value,onChange,type="number",ph="",st={}}) => (
  <input type={type} value={value} placeholder={ph}
    onChange={e=>onChange(type==="number"?Number(e.target.value):e.target.value)}
    style={{width:"100%",background:C.card2,border:`1px solid ${C.border}`,borderRadius:"8px",
      padding:"10px 12px",color:C.text,...M,fontSize:"13px",outline:"none",...st}}/>
);
const Sel = ({value,onChange,opts}) => (
  <select value={value} onChange={e=>onChange(e.target.value)}
    style={{width:"100%",background:C.card2,border:`1px solid ${C.border}`,borderRadius:"8px",
      padding:"10px 12px",color:C.text,fontSize:"13px",outline:"none",fontFamily:"inherit",
      WebkitAppearance:"none",appearance:"none"}}>
    {opts.map(o=>typeof o==="string"?<option key={o}>{o}</option>:<option key={o.v} value={o.v}>{o.l}</option>)}
  </select>
);
const Btn = ({label,on,color="ink",outline=false,full=false,sm=false}) => (
  <button onClick={on} style={{
    background:outline?"transparent":C[color]||color,color:outline?(C[color]||color):"#FFF",
    border:`2px solid ${C[color]||color}`,borderRadius:"9px",
    padding:sm?"6px 14px":"11px 20px",fontSize:sm?"11px":"13px",fontWeight:700,
    cursor:"pointer",width:full?"100%":"auto",letterSpacing:"0.02em"}}>
    {label}
  </button>
);
const TTP = {contentStyle:{background:C.card,border:`1px solid ${C.border}`,borderRadius:"8px",
  color:C.text,fontSize:"11px",boxShadow:"0 4px 12px rgba(0,0,0,0.08)"}};

// ─── Main App ─────────────────────────────────────────────────────────────────
export default function FinancialPlanner() {
  const [tab,setTab]       = useState("home");
  const [income,setIncome] = usePersist("income", 0);
  const [bonus,setBonus]   = usePersist("bonus", 0);
  const [bonusMo,setBonusMo] = usePersist("bonusMo", 12);
  const [months,setMonths] = usePersist("months", make6Months());
  const [debts,setDebts]   = usePersist("debts", []);
  const [invs,setInvs]     = usePersist("invs", []);
  const [openDebt,setOpenDebt] = useState(null);
  const [openInv,setOpenInv]   = useState(null);
  const [newInvType,setNewInvType] = useState("dps");
  const [curMo,setCurMo]   = useState(5);
  const [smsRaw,setSmsRaw] = useState("");
  const [parsed,setParsed] = useState(null);
  const [newCat,setNewCat] = useState("");

  // ── Derived ──────────────────────────────────────────────────────────────────
  const totEMI  = useMemo(()=>debts.reduce((s,d)=>s+Math.max(d.emi||0,d.isCC?d.minDue||0:0),0),[debts]);
  const totDebt = useMemo(()=>debts.reduce((s,d)=>s+d.balance,0),[debts]);
  const curMonth = months[curMo];
  const catPrj   = useMemo(()=>Object.values(curMonth?.projected||{}).reduce((s,v)=>s+v,0),[curMonth]);
  const catAct   = useMemo(()=>Object.values(curMonth?.actual||{}).reduce((s,v)=>s+v,0),[curMonth]);
  const surplus  = income - totEMI - catPrj;
  const isDef    = surplus < 0;
  const dti      = income>0?((totEMI/income)*100).toFixed(1):"0.0";
  const totInv   = useMemo(()=>invs.reduce((s,inv)=>{const inst=INSTRUMENTS.find(i=>i.id===inv.type);return s+(inst?inst.value(inv):0);},0),[invs]);
  const netW     = totInv - totDebt;
  const avPayoff = useMemo(()=>calcPayoff(debts,bonus,bonusMo),[debts,bonus,bonusMo]);
  const byRate   = useMemo(()=>[...debts].sort((a,b)=>b.rate-a.rate),[debts]);
  const plan     = useMemo(()=>genPlan(income,surplus,dti,debts,totInv,months),[income,surplus,dti,debts,totInv,months]);

  const histChart = useMemo(()=>months.map(m=>({
    label:m.label, income:m.income||0, expenses:m.expenses||0,
  })),[months]);

  const allCats = useMemo(()=>{
    const extra=new Set();
    months.forEach(m=>{Object.keys(m.projected||{}).forEach(k=>extra.add(k));Object.keys(m.actual||{}).forEach(k=>extra.add(k));});
    return [...new Set([...ALL_CATS,...extra])];
  },[months]);

  const budget6Chart = useMemo(()=>months.map(m=>({
    label:m.label,
    projected:Object.values(m.projected||{}).reduce((s,v)=>s+v,0),
    actual:m.expenses||0,
  })),[months]);

  // ── Debt CRUD ─────────────────────────────────────────────────────────────────
  const addDebt = () => {
    const d={id:uid(),name:"New Debt",bank:"",type:"loan",balance:0,rate:12,emi:0,minDue:0,isCC:false};
    setDebts(p=>[...p,d]); setOpenDebt(d.id);
  };
  const delDebt = id=>{setDebts(p=>p.filter(d=>d.id!==id));if(openDebt===id)setOpenDebt(null);};
  const upD=(id,f,v)=>setDebts(p=>p.map(d=>d.id===id?{...d,[f]:v}:d));

  // ── Investment CRUD ───────────────────────────────────────────────────────────
  const addInv = () => {
    const inst=INSTRUMENTS.find(i=>i.id===newInvType);
    const base={};
    (inst?.fields||[]).forEach(f=>{base[f.k]=f.tp==="number"?0:f.tp==="select"?f.options[0].v:"";});
    const ni={id:uid(),type:newInvType,name:inst?.label||newInvType,...base};
    setInvs(p=>[...p,ni]); setOpenInv(ni.id);
  };
  const delInv=id=>{setInvs(p=>p.filter(i=>i.id!==id));if(openInv===id)setOpenInv(null);};
  const upI=(id,f,v)=>setInvs(p=>p.map(i=>i.id===id?{...i,[f]:v}:i));

  // ── Month helpers ─────────────────────────────────────────────────────────────
  const setMoIncome=(idx,v)=>setMonths(p=>p.map((m,i)=>i===idx?{...m,income:Number(v)}:m));
  const setMoCat=(idx,sec,cat,v)=>setMonths(p=>p.map((m,i)=>i===idx?{...m,[sec]:{...m[sec],[cat]:Number(v)}}:m));

  // ── SMS helpers ───────────────────────────────────────────────────────────────
  const doP=()=>{const r=parseSMS(smsRaw);if(r)setParsed(r);};
  const addSplit=()=>setParsed(p=>({...p,splits:[...p.splits,{cat:ALL_CATS[0],amt:0}]}));
  const upSplit=(i,f,v)=>setParsed(p=>({...p,splits:p.splits.map((s,idx)=>idx===i?{...s,[f]:f==="amt"?Number(v):v}:s)}));
  const delSplit=(i)=>setParsed(p=>({...p,splits:p.splits.filter((_,idx)=>idx!==i)}));
  const splitsOK=p=>{if(!p)return false;const tot=p.splits.reduce((s,sp)=>s+sp.amt,0);return Math.abs(tot-(p.amount||0))<1||p.splits.length===1;};
  const doAdd=()=>{
    if(!parsed)return;
    const idx=curMo;
    const newAct={...months[idx].actual};
    (parsed.splits||[]).forEach(sp=>{if(sp.cat&&sp.amt) newAct[sp.cat]=(newAct[sp.cat]||0)+sp.amt;});
    const newTxns=[...(months[idx].transactions||[]),parsed];
    const newExp=Object.values(newAct).reduce((s,v)=>s+v,0);
    setMonths(p=>p.map((m,i)=>i===idx?{...m,actual:newAct,expenses:newExp,transactions:newTxns}:m));
    setParsed(null);setSmsRaw("");
  };
  const delTxn=txnId=>{
    const idx=curMo;
    const txn=months[idx].transactions.find(t=>t.id===txnId);
    if(!txn)return;
    const newAct={...months[idx].actual};
    (txn.splits||[]).forEach(sp=>{if(sp.cat&&sp.amt)newAct[sp.cat]=Math.max(0,(newAct[sp.cat]||0)-sp.amt);});
    const newExp=Object.values(newAct).reduce((s,v)=>s+v,0);
    setMonths(p=>p.map((m,i)=>i===idx?{...m,actual:newAct,expenses:newExp,transactions:m.transactions.filter(t=>t.id!==txnId)}:m));
  };

  const NAV=[{id:"home",icon:"🏠",l:"Home"},{id:"debts",icon:"💳",l:"Debts"},
    {id:"budget",icon:"📊",l:"Budget"},{id:"savings",icon:"💰",l:"Savings"},{id:"plan",icon:"🎯",l:"Plan"}];

  const iSt=c=>({textAlign:"right",background:C.card2,border:`1px solid ${C.border}`,
    borderRadius:"6px",padding:"5px 7px",color:C[c]||c,...M,fontSize:"11px",outline:"none",width:"100%"});

  return (
    <div style={{background:C.page,minHeight:"100vh",color:C.text,
      fontFamily:"'Inter',-apple-system,BlinkMacSystemFont,sans-serif",paddingBottom:"88px"}}>

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;600;700&family=Inter:wght@400;500;600;700&display=swap');
        *{box-sizing:border-box;-webkit-tap-highlight-color:transparent;}
        input,select,textarea{-webkit-appearance:none;appearance:none;}
        input[type=range]{-webkit-appearance:none;appearance:none;background:${C.dim};border-radius:5px;height:5px;}
        input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:20px;height:20px;border-radius:50%;background:${C.ink};cursor:pointer;margin-top:-8px;}
        input[type=number]::-webkit-inner-spin-button{-webkit-appearance:none;}
        textarea{resize:none;font-family:inherit;}
        button:active{opacity:0.7;transform:scale(0.97);}
        ::-webkit-scrollbar{width:3px;height:3px;}
        ::-webkit-scrollbar-thumb{background:${C.dim};border-radius:4px;}
        ::placeholder{color:#94A3B8;}
      `}</style>

      {/* ── Bottom Nav ────────────────────────────────────────────────────── */}
      <div style={{position:"fixed",bottom:0,left:0,right:0,zIndex:200,
        background:"#FFF",borderTop:`1px solid ${C.border}`,
        boxShadow:"0 -2px 16px rgba(0,0,0,0.07)",paddingBottom:"env(safe-area-inset-bottom,16px)"}}>
        <div style={{display:"flex",justifyContent:"space-around",padding:"6px 0 2px"}}>
          {NAV.map(n=>(
            <button key={n.id} onClick={()=>setTab(n.id)} style={{
              display:"flex",flexDirection:"column",alignItems:"center",gap:"2px",
              background:"none",border:"none",cursor:"pointer",padding:"5px 8px",
              color:tab===n.id?C.ink:C.muted,minWidth:"52px",transition:"color 0.15s"}}>
              <span style={{fontSize:"22px",lineHeight:1}}>{n.icon}</span>
              <span style={{fontSize:"10px",fontWeight:700,letterSpacing:"0.04em"}}>{n.l}</span>
            </button>
          ))}
        </div>
      </div>

      <div style={{padding:"0 16px"}}>
        {/* Page header */}
        <div style={{padding:"20px 0 14px",borderBottom:`1px solid ${C.border}`,marginBottom:"16px"}}>
          <div style={{fontSize:"10px",color:C.muted,textTransform:"uppercase",letterSpacing:"0.18em",marginBottom:"4px"}}>
            Personal Finance Planner · BDT
          </div>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
            <div style={{fontSize:"18px",fontWeight:700,letterSpacing:"-0.3px"}}>
              {tab==="home"?"Overview":tab==="debts"?"Debt Manager":
               tab==="budget"?"Budget Tracker":tab==="savings"?"Savings & Investments":"Action Plan"}
            </div>
            {income>0&&(
              <div style={{textAlign:"right"}}>
                <div style={{...M,fontSize:"16px",fontWeight:700,color:isDef?C.red:C.green}}>{sgn(surplus)}</div>
                <div style={{fontSize:"9px",color:C.muted}}>this month</div>
              </div>
            )}
          </div>
        </div>

        {/* ══════════════════════════════════ HOME ══════════════════════════ */}
        {tab==="home"&&(
          <div>
            <Card>
              <SL>Monthly Income</SL>
              <div style={{display:"flex",alignItems:"center",gap:"8px",marginBottom:"10px"}}>
                <span style={{color:C.muted,fontSize:"15px"}}>৳</span>
                <FI value={income||""} onChange={setIncome} ph="Your take-home salary"/>
              </div>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"8px"}}>
                <div>
                  <div style={{fontSize:"10px",color:C.muted,marginBottom:"4px"}}>Annual Bonus (৳)</div>
                  <FI value={bonus||""} onChange={setBonus} ph="0"/>
                </div>
                <div>
                  <div style={{fontSize:"10px",color:C.muted,marginBottom:"4px"}}>Bonus Month</div>
                  <Sel value={bonusMo} onChange={v=>setBonusMo(Number(v))}
                    opts={MONTHS.map((m,i)=>({v:i+1,l:m}))}/>
                </div>
              </div>
            </Card>

            {/* Cash-flow decomposition bar (signature element) */}
            {income>0&&(
              <Card style={{padding:"18px"}}>
                <SL>Monthly Cash Flow Breakdown</SL>
                <div style={{marginBottom:"8px"}}>
                  <div style={{height:"28px",background:C.card2,borderRadius:"8px",overflow:"hidden",
                    display:"flex",border:`1px solid ${C.border}`}}>
                    {totEMI>0&&(
                      <div style={{width:`${Math.min(totEMI/income*100,100)}%`,background:C.red,
                        display:"flex",alignItems:"center",justifyContent:"center",
                        fontSize:"9px",color:"#FFF",fontWeight:700,transition:"width 0.5s",minWidth:totEMI/income>0.05?"30px":"0"}}>
                        {totEMI/income>0.08?`${(totEMI/income*100).toFixed(0)}%`:""}
                      </div>
                    )}
                    {catPrj>0&&(
                      <div style={{width:`${Math.min(catPrj/income*100,100-totEMI/income*100)}%`,
                        background:C.amber,display:"flex",alignItems:"center",justifyContent:"center",
                        fontSize:"9px",color:"#FFF",fontWeight:700,transition:"width 0.5s",
                        minWidth:catPrj/income>0.05?"30px":"0"}}>
                        {catPrj/income>0.08?`${(catPrj/income*100).toFixed(0)}%`:""}
                      </div>
                    )}
                    <div style={{flex:1,background:isDef?"#FEE2E2":C.greenBg,display:"flex",
                      alignItems:"center",justifyContent:"center",fontSize:"9px",
                      color:isDef?C.red:C.green,fontWeight:700,transition:"background 0.3s"}}>
                      {isDef?"Deficit":surplus/income>0.05?`${(surplus/income*100).toFixed(0)}% free`:""}
                    </div>
                  </div>
                </div>
                <div style={{display:"flex",gap:"12px",flexWrap:"wrap"}}>
                  {[
                    {l:"Debt EMIs",c:C.red,v:totEMI},
                    {l:"Living",   c:C.amber,v:catPrj},
                    {l:isDef?"Deficit":"Surplus",c:isDef?C.red:C.green,v:Math.abs(surplus)},
                  ].map(({l,c,v})=>(
                    <div key={l} style={{display:"flex",alignItems:"center",gap:"5px"}}>
                      <div style={{width:"8px",height:"8px",borderRadius:"2px",background:c}}/>
                      <span style={{fontSize:"11px",color:C.muted}}>{l}</span>
                      <span style={{...M,fontSize:"11px",fontWeight:600,color:c}}>{fmt(v)}</span>
                    </div>
                  ))}
                </div>
              </Card>
            )}

            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"8px",marginBottom:"12px"}}>
              <Kpi label="Total Debt"     value={totDebt>0?fmtL(totDebt):"—"} color="red"   sub={totDebt>0?fmt(totDebt):undefined}/>
              <Kpi label="Total Invested" value={totInv>0?fmtL(totInv):"—"}   color="teal"  sub={totInv>0?fmt(totInv):undefined}/>
              <Kpi label="Net Worth"      value={(totDebt||totInv)?fmtL(netW):"—"} color={netW<0?"red":"green"} sub={netW<0?"(negative)":undefined}/>
              <Kpi label="DTI Ratio"      value={income>0?`${dti}%`:"—"} color={parseFloat(dti)>50?"red":parseFloat(dti)>35?"amber":"green"} sub="safe ceiling: 35%"/>
            </div>

            {/* 6-month income history */}
            <Card>
              <SL>Last 6 Months — Income (edit to fill)</SL>
              <div style={{display:"grid",gridTemplateColumns:"repeat(6,1fr)",gap:"4px",marginBottom:"10px"}}>
                {months.map((m,i)=>(
                  <div key={m.key} style={{textAlign:"center"}}>
                    <div style={{fontSize:"8px",color:C.muted,marginBottom:"3px"}}>{m.label}</div>
                    <input type="number" value={m.income||""} placeholder="0"
                      onChange={e=>setMoIncome(i,e.target.value)}
                      style={{width:"100%",background:C.card2,border:`1px solid ${C.border}`,borderRadius:"5px",
                        padding:"4px 2px",color:C.green,...M,fontSize:"10px",outline:"none",textAlign:"center"}}/>
                  </div>
                ))}
              </div>
              <ResponsiveContainer width="100%" height={110}>
                <BarChart data={histChart} barSize={16}>
                  <CartesianGrid strokeDasharray="3 3" stroke={C.border}/>
                  <XAxis dataKey="label" tick={{fill:C.muted,fontSize:9}}/>
                  <YAxis tick={{fill:C.muted,fontSize:9}} tickFormatter={v=>`${(v/1000).toFixed(0)}k`}/>
                  <Tooltip formatter={v=>fmt(v)} {...TTP}/>
                  <Bar dataKey="income" fill={C.green} radius={[3,3,0,0]} name="Income"/>
                </BarChart>
              </ResponsiveContainer>
            </Card>

            {/* 6-month income vs outgoing */}
            <Card>
              <SL>Last 6 Months — Income vs Outgoings</SL>
              <ResponsiveContainer width="100%" height={140}>
                <BarChart data={histChart} barSize={12}>
                  <CartesianGrid strokeDasharray="3 3" stroke={C.border}/>
                  <XAxis dataKey="label" tick={{fill:C.muted,fontSize:9}}/>
                  <YAxis tick={{fill:C.muted,fontSize:9}} tickFormatter={v=>`${(v/1000).toFixed(0)}k`}/>
                  <Tooltip formatter={v=>fmt(v)} {...TTP}/>
                  <Bar dataKey="income"   fill={C.green} radius={[3,3,0,0]} name="Income"/>
                  <Bar dataKey="expenses" fill={C.red}   radius={[3,3,0,0]} name="Expenses"/>
                  <Legend wrapperStyle={{fontSize:"10px",color:C.muted}}/>
                </BarChart>
              </ResponsiveContainer>
            </Card>

            {debts.length>0&&avPayoff.snaps.length>0&&(
              <Card>
                <SL>Debt Payoff Timeline</SL>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"8px",marginBottom:"12px"}}>
                  <Kpi label="Months to Clear"  value={`${avPayoff.months}mo`} color="red"/>
                  <Kpi label="Total Monthly EMI" value={fmt(totEMI)}            color="amber"/>
                </div>
                <ResponsiveContainer width="100%" height={120}>
                  <LineChart data={avPayoff.snaps}>
                    <CartesianGrid strokeDasharray="3 3" stroke={C.border}/>
                    <XAxis dataKey="mo" tick={{fill:C.muted,fontSize:9}} interval={Math.max(1,Math.floor(avPayoff.snaps.length/4))}/>
                    <YAxis tick={{fill:C.muted,fontSize:9}} tickFormatter={v=>`${(v/100000).toFixed(0)}L`}/>
                    <Tooltip formatter={v=>fmt(v)} {...TTP}/>
                    <Line type="monotone" dataKey="total" stroke={C.red} strokeWidth={2} dot={false} name="Debt"/>
                  </LineChart>
                </ResponsiveContainer>
              </Card>
            )}
          </div>
        )}

        {/* ══════════════════════════════════ DEBTS ═════════════════════════ */}
        {tab==="debts"&&(
          <div>
            {debts.length>0&&(
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:"8px",marginBottom:"12px"}}>
                <Kpi label="Total Debt"  value={fmtL(totDebt)} color="red"   sub={fmt(totDebt)}/>
                <Kpi label="Monthly EMI" value={fmt(totEMI)}   color="amber"/>
                <Kpi label="Payoff ETA"  value={`${avPayoff.months}mo`} color="ink"/>
              </div>
            )}

            {byRate.length>1&&(
              <Card>
                <SL>Avalanche Order — Highest Rate First</SL>
                {byRate.map((d,i)=>(
                  <div key={d.id} style={{display:"flex",alignItems:"center",gap:"10px",padding:"11px 12px",
                    background:i===0?C.redBg:C.card2,borderRadius:"10px",marginBottom:"7px",
                    border:`1px solid ${i===0?"#FCA5A5":C.border}`}}>
                    <div style={{...M,fontSize:"11px",color:C.muted,minWidth:"20px"}}>#{i+1}</div>
                    <div style={{flex:1}}>
                      <div style={{fontSize:"13px",fontWeight:600}}>{d.name}</div>
                      <div style={{fontSize:"10px",color:C.muted}}>{fmt(d.balance||0)} · EMI {fmt(d.isCC?Math.max(d.emi||0,d.minDue||0):d.emi||0)}</div>
                    </div>
                    <div style={{...M,fontSize:"16px",fontWeight:700,
                      color:d.rate>=27?C.red:d.rate>=20?C.amber:C.ink}}>{d.rate}%</div>
                  </div>
                ))}
              </Card>
            )}

            {debts.map(d=>{
              const open=openDebt===d.id;
              return(
                <Card key={d.id} accent={d.isCC?"red":"ink"}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:open?10:0}}>
                    <div style={{display:"flex",gap:"7px",alignItems:"center"}}>
                      <Badge label={d.isCC?"Credit Card":"Loan"} color={d.isCC?"red":"ink"}/>
                      <span style={{fontSize:"13px",fontWeight:700}}>{d.name||"Unnamed"}</span>
                    </div>
                    <div style={{display:"flex",gap:"6px"}}>
                      <button onClick={()=>setOpenDebt(open?null:d.id)}
                        style={{background:"none",border:`1px solid ${C.border}`,borderRadius:"7px",
                          padding:"4px 11px",fontSize:"11px",color:C.muted,cursor:"pointer",fontWeight:600}}>
                        {open?"Done":"Edit"}
                      </button>
                      <button onClick={()=>delDebt(d.id)}
                        style={{background:"none",border:"1px solid #FCA5A5",borderRadius:"7px",
                          padding:"4px 10px",fontSize:"11px",color:C.red,cursor:"pointer",fontWeight:600}}>×</button>
                    </div>
                  </div>
                  {!open&&(
                    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:"7px",marginTop:"10px"}}>
                      {[
                        {l:"Balance",v:fmt(d.balance||0)},
                        {l:"Rate",   v:`${d.rate||0}%`},
                        {l:d.isCC?"Min Due":"EMI",v:fmt(d.isCC?d.minDue||0:d.emi||0)},
                      ].map(({l,v})=>(
                        <div key={l} style={{background:C.card2,borderRadius:"7px",padding:"8px",textAlign:"center"}}>
                          <div style={{fontSize:"9px",color:C.muted,marginBottom:"2px"}}>{l}</div>
                          <div style={{...M,fontSize:"12px",fontWeight:700}}>{v}</div>
                        </div>
                      ))}
                    </div>
                  )}
                  {open&&(
                    <div>
                      <div style={{marginBottom:"8px"}}>
                        <div style={{fontSize:"10px",color:C.muted,marginBottom:"3px"}}>Debt Name</div>
                        <FI value={d.name} onChange={v=>upD(d.id,"name",v)} type="text"/>
                      </div>
                      <div style={{marginBottom:"8px"}}>
                        <div style={{fontSize:"10px",color:C.muted,marginBottom:"3px"}}>Bank / Lender</div>
                        <FI value={d.bank} onChange={v=>upD(d.id,"bank",v)} type="text" ph="Bank name..."/>
                      </div>
                      <div style={{display:"flex",alignItems:"center",gap:"12px",marginBottom:"10px"}}>
                        <span style={{fontSize:"12px",color:C.muted}}>This is a credit card</span>
                        <button onClick={()=>upD(d.id,"isCC",!d.isCC)} style={{
                          background:d.isCC?C.red:"transparent",color:d.isCC?"#FFF":C.muted,
                          border:`2px solid ${d.isCC?C.red:C.border}`,borderRadius:"7px",
                          padding:"4px 14px",fontSize:"12px",fontWeight:700,cursor:"pointer"}}>
                          {d.isCC?"Yes":"No"}
                        </button>
                      </div>
                      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"8px"}}>
                        {[
                          {l:"Outstanding Balance (৳)",f:"balance"},
                          {l:"Interest Rate (% p.a.)",f:"rate"},
                          ...(d.isCC?[
                            {l:"Minimum Due (৳)",f:"minDue"},
                            {l:"Monthly Payment (৳)",f:"emi"},
                          ]:[{l:"Monthly EMI (৳)",f:"emi",wide:true}]),
                        ].map(({l,f,wide})=>(
                          <div key={f} style={wide?{gridColumn:"1/-1"}:{}}>
                            <div style={{fontSize:"10px",color:C.muted,marginBottom:"3px"}}>{l}</div>
                            <FI value={d[f]||""} onChange={v=>upD(d.id,f,v)}/>
                          </div>
                        ))}
                      </div>
                      {d.isCC&&(
                        <div style={{background:C.redBg,border:"1px solid #FCA5A5",borderRadius:"8px",
                          padding:"10px",fontSize:"11px",color:"#991B1B",lineHeight:"1.5",marginTop:"10px"}}>
                          ⚠ Always pay above the minimum due. Minimum-only payments at 24–30% can take 10+ years to clear and cost 3× the original balance in interest.
                        </div>
                      )}
                    </div>
                  )}
                </Card>
              );
            })}

            <button onClick={addDebt} style={{width:"100%",padding:"15px",background:"transparent",
              border:`2px dashed ${C.border}`,borderRadius:"12px",fontSize:"14px",fontWeight:700,
              color:C.ink,cursor:"pointer",marginBottom:"12px"}}>+ Add Debt</button>

            {debts.length===0&&(
              <Card style={{textAlign:"center",padding:"32px 16px"}}>
                <div style={{fontSize:"36px",marginBottom:"10px"}}>💳</div>
                <div style={{fontSize:"14px",fontWeight:600,color:C.muted,marginBottom:"4px"}}>No debts added yet</div>
                <div style={{fontSize:"12px",color:C.muted}}>Add loans and credit cards to build your payoff plan</div>
              </Card>
            )}
          </div>
        )}

        {/* ══════════════════════════════════ BUDGET ════════════════════════ */}
        {tab==="budget"&&(
          <div>
            {/* Month tabs */}
            <div style={{display:"flex",gap:"6px",overflowX:"auto",marginBottom:"14px",
              paddingBottom:"4px",scrollbarWidth:"none"}}>
              {months.map((m,i)=>(
                <button key={m.key} onClick={()=>setCurMo(i)} style={{
                  flexShrink:0,padding:"6px 14px",borderRadius:"8px",fontWeight:700,fontSize:"12px",cursor:"pointer",
                  border:`1px solid ${curMo===i?C.ink:C.border}`,
                  background:curMo===i?C.ink:"#FFF",color:curMo===i?"#FFF":C.muted}}>
                  {m.label}
                </button>
              ))}
            </div>

            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"8px",marginBottom:"12px"}}>
              <Kpi label="Budgeted"     value={fmt(catPrj)} color="ink"/>
              <Kpi label="Actual Spent" value={fmt(catAct)} color={catAct>catPrj&&catPrj>0?"red":"green"}/>
              <Kpi label="Variance"     value={fmt(Math.abs(catPrj-catAct))}
                color={catAct<=catPrj&&catPrj>0?"green":"amber"}
                sub={catPrj>0?(catAct<=catPrj?"under budget ✓":"over budget ⚠"):"—"}/>
              <Kpi label="Transactions" value={`${(curMonth?.transactions||[]).length}`} color="ink" sub="logged"/>
            </div>

            {/* Projections grid */}
            <Card>
              <SL>Beginning of Month — Projections vs Actual</SL>
              <div style={{display:"grid",gridTemplateColumns:"1fr 80px 70px",gap:"4px 8px",alignItems:"center"}}>
                <div style={{fontSize:"9px",color:C.muted,paddingBottom:"4px",borderBottom:`1px solid ${C.dim}`}}>Category</div>
                <div style={{fontSize:"9px",color:C.ink,textAlign:"right",paddingBottom:"4px",borderBottom:`1px solid ${C.dim}`}}>Budget ৳</div>
                <div style={{fontSize:"9px",color:C.green,textAlign:"right",paddingBottom:"4px",borderBottom:`1px solid ${C.dim}`}}>Actual ৳</div>
                {allCats.flatMap(cat=>{
                  const p=curMonth?.projected?.[cat]||0;
                  const a=curMonth?.actual?.[cat]||0;
                  const ov=a>p&&p>0;
                  return[
                    <div key={`l${cat}`} style={{fontSize:"11px",color:C.muted,overflow:"hidden",
                      textOverflow:"ellipsis",whiteSpace:"nowrap",paddingTop:"3px"}}>{cat}</div>,
                    <input key={`p${cat}`} type="number" value={p||""}
                      onChange={e=>setMoCat(curMo,"projected",cat,e.target.value)}
                      style={iSt("ink")}/>,
                    <div key={`a${cat}`} style={{...M,fontSize:"11px",textAlign:"right",
                      padding:"5px 7px",color:a>0?(ov?C.red:C.green):C.muted,fontWeight:a>0?700:400}}>
                      {a>0?fmt(a):"—"}
                    </div>,
                  ];
                })}
                <div style={{gridColumn:"1/-1",marginTop:"8px",display:"flex",gap:"7px"}}>
                  <input value={newCat} onChange={e=>setNewCat(e.target.value)}
                    placeholder="Add custom category..."
                    style={{flex:1,background:C.card2,border:`1px solid ${C.border}`,borderRadius:"8px",
                      padding:"8px 10px",fontSize:"12px",color:C.text,outline:"none"}}/>
                  <button onClick={()=>{if(newCat.trim()){setMoCat(curMo,"projected",newCat.trim(),0);setNewCat("");}}}
                    style={{background:C.ink,color:"#FFF",border:"none",borderRadius:"8px",
                      padding:"8px 14px",fontSize:"12px",fontWeight:700,cursor:"pointer"}}>+</button>
                </div>
              </div>
            </Card>

            {/* 6-month comparison chart */}
            <Card>
              <SL>6-Month Budget vs Actual Comparison</SL>
              <ResponsiveContainer width="100%" height={150}>
                <BarChart data={budget6Chart} barSize={12}>
                  <CartesianGrid strokeDasharray="3 3" stroke={C.border}/>
                  <XAxis dataKey="label" tick={{fill:C.muted,fontSize:9}}/>
                  <YAxis tick={{fill:C.muted,fontSize:9}} tickFormatter={v=>`${(v/1000).toFixed(0)}k`}/>
                  <Tooltip formatter={v=>fmt(v)} {...TTP}/>
                  <Bar dataKey="projected" fill={C.ink+"80"} radius={[3,3,0,0]} name="Budgeted" onClick={(_,i)=>setCurMo(i)}/>
                  <Bar dataKey="actual"    fill={C.amber}    radius={[3,3,0,0]} name="Actual"   onClick={(_,i)=>setCurMo(i)}/>
                  <Legend wrapperStyle={{fontSize:"10px",color:C.muted}}/>
                </BarChart>
              </ResponsiveContainer>
              <div style={{fontSize:"10px",color:C.muted,textAlign:"center",marginTop:"4px"}}>Tap a bar to view that month's detail</div>
            </Card>

            {/* SMS Import */}
            <Card accent="teal">
              <SL>Import from Bank SMS / Card Alert</SL>
              <textarea value={smsRaw} onChange={e=>setSmsRaw(e.target.value)} rows={4}
                placeholder={"Paste your bank or card SMS here...\n\nExample:\nYour VISA card ending 4321 has been debited BDT 5,200 on 18-Jun-2025 at SHAJGOJ BD. Available balance: BDT 12,800."}
                style={{width:"100%",background:C.card2,border:`1px solid ${C.border}`,borderRadius:"10px",
                  padding:"12px",color:C.muted,fontSize:"12px",lineHeight:"1.7",outline:"none",marginBottom:"10px"}}/>
              <Btn label="Parse Transaction" on={doP} color="teal" full/>

              {parsed&&(
                <div style={{marginTop:"12px",background:C.tealBg,border:`1px solid ${C.teal}30`,
                  borderRadius:"10px",padding:"14px"}}>
                  <div style={{fontSize:"10px",color:C.teal,textTransform:"uppercase",
                    letterSpacing:"0.12em",fontWeight:700,marginBottom:"10px"}}>Detected</div>
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"10px",marginBottom:"12px"}}>
                    {[
                      ["Total",    parsed.amount!=null?fmt(parsed.amount):"Not found", parsed.type==="credit"?C.green:C.red],
                      ["Date",     parsed.date,         C.text],
                      ["Card",     `····${parsed.card}`,C.text],
                      ["Merchant", parsed.merchant,     C.text],
                    ].map(([l,v,c])=>(
                      <div key={l}><div style={{fontSize:"9px",color:C.muted,marginBottom:"2px"}}>{l}</div>
                        <div style={{fontSize:"13px",fontWeight:600,color:c}}>{v}</div></div>
                    ))}
                  </div>

                  {/* Split UI */}
                  <div style={{marginBottom:"10px"}}>
                    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:"8px"}}>
                      <div style={{fontSize:"11px",fontWeight:700}}>
                        Allocate to Budget Categories
                        {parsed.splits.length>1&&(
                          <span style={{fontWeight:400,color:splitsOK(parsed)?C.green:C.red,marginLeft:"8px",fontSize:"10px"}}>
                            {fmt(parsed.splits.reduce((s,sp)=>s+sp.amt,0))} of {fmt(parsed.amount||0)}
                          </span>
                        )}
                      </div>
                      <button onClick={addSplit} style={{background:"none",border:`1px solid ${C.ink}`,
                        borderRadius:"6px",padding:"3px 10px",fontSize:"11px",color:C.ink,
                        cursor:"pointer",fontWeight:700}}>+ Split</button>
                    </div>
                    {parsed.splits.map((sp,i)=>(
                      <div key={i} style={{display:"grid",gridTemplateColumns:"1fr 88px auto",
                        gap:"6px",alignItems:"center",marginBottom:"6px"}}>
                        <Sel value={sp.cat} onChange={v=>upSplit(i,"cat",v)} opts={allCats}/>
                        <input type="number" value={sp.amt||""} placeholder="Amount"
                          onChange={e=>upSplit(i,"amt",e.target.value)}
                          style={{background:C.card,border:`1px solid ${C.border}`,borderRadius:"7px",
                            padding:"9px 8px",color:C.text,...M,fontSize:"12px",outline:"none",textAlign:"right"}}/>
                        {parsed.splits.length>1&&(
                          <button onClick={()=>delSplit(i)}
                            style={{background:"none",border:"none",color:C.red,fontSize:"18px",cursor:"pointer",padding:"0 4px"}}>×</button>
                        )}
                      </div>
                    ))}
                  </div>
                  {splitsOK(parsed)?(
                    <Btn label={`Add to ${months[curMo].label} ✓`} on={doAdd} color="green" full/>
                  ):(
                    <div style={{background:C.amberBg,border:`1px solid #FCD34D`,borderRadius:"8px",
                      padding:"10px",fontSize:"11px",color:C.amber}}>
                      ⚠ Split amounts must add up to {fmt(parsed.amount||0)}
                    </div>
                  )}
                </div>
              )}
            </Card>

            {/* Transaction log */}
            {(curMonth?.transactions||[]).length>0&&(
              <Card>
                <SL>{`Transactions — ${months[curMo].label} (${(curMonth?.transactions||[]).length})`}</SL>
                {(curMonth?.transactions||[]).map(t=>(
                  <div key={t.id} style={{padding:"10px 12px",background:C.card2,borderRadius:"10px",
                    marginBottom:"8px",border:`1px solid ${C.border}`,
                    borderLeft:`3px solid ${t.type==="credit"?C.green:C.red}`}}>
                    <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:"5px"}}>
                      <div>
                        <div style={{fontSize:"13px",fontWeight:600}}>{t.merchant}</div>
                        <div style={{fontSize:"10px",color:C.muted}}>{t.date} · ····{t.card}</div>
                      </div>
                      <div style={{display:"flex",gap:"8px",alignItems:"center"}}>
                        <div style={{...M,fontSize:"13px",fontWeight:700,
                          color:t.type==="credit"?C.green:C.red}}>
                          {t.type==="credit"?"+":"−"}{t.amount!=null?fmt(t.amount):"?"}
                        </div>
                        <button onClick={()=>delTxn(t.id)} style={{background:"none",border:"none",
                          color:C.muted,fontSize:"16px",cursor:"pointer"}}>×</button>
                      </div>
                    </div>
                    <div style={{display:"flex",flexWrap:"wrap",gap:"4px"}}>
                      {(t.splits||[]).map((sp,i)=>(
                        <span key={i} style={{fontSize:"9px",background:C.inkyBg,color:C.ink,
                          border:`1px solid ${C.border}`,borderRadius:"4px",padding:"1px 7px"}}>
                          {sp.cat}{t.splits.length>1?`: ${fmt(sp.amt)}`:""}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
                <div style={{display:"flex",justifyContent:"space-between",paddingTop:"10px",
                  borderTop:`1px solid ${C.dim}`,fontSize:"13px"}}>
                  <span style={{color:C.muted}}>Total debited</span>
                  <span style={{...M,color:C.red,fontWeight:700}}>
                    {fmt((curMonth?.transactions||[]).filter(t=>t.type==="debit").reduce((s,t)=>s+(t.amount||0),0))}
                  </span>
                </div>
              </Card>
            )}
          </div>
        )}

        {/* ══════════════════════════════════ SAVINGS ═══════════════════════ */}
        {tab==="savings"&&(
          <div>
            {invs.length>0&&(
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"8px",marginBottom:"12px"}}>
                <Kpi label="Portfolio Value" value={fmtL(totInv)} color="teal" sub={fmt(totInv)}/>
                <Kpi label="Net Worth"       value={fmtL(netW)}   color={netW<0?"red":"green"} sub={netW<0?"negative":undefined}/>
              </div>
            )}

            {/* Investment cards */}
            {invs.map(inv=>{
              const inst=INSTRUMENTS.find(i=>i.id===inv.type);
              const val=inst?inst.value(inv):0;
              const open=openInv===inv.id;
              const ac=inst?.color||"teal";
              return(
                <Card key={inv.id} accent={ac}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:open?12:0}}>
                    <div>
                      <Badge label={inst?.label||inv.type} color={ac}/>
                      <div style={{fontSize:"13px",fontWeight:700,marginTop:"5px"}}>{inv.name||inst?.full}</div>
                      <div style={{fontSize:"11px",color:C.muted,marginTop:"2px"}}>{inst?.summary?.(inv)}</div>
                    </div>
                    <div style={{textAlign:"right",flexShrink:0,marginLeft:"10px"}}>
                      <div style={{...M,fontSize:"15px",fontWeight:700,color:C[ac]||C.teal}}>{fmt(val)}</div>
                      <div style={{display:"flex",gap:"5px",marginTop:"6px",justifyContent:"flex-end"}}>
                        <button onClick={()=>setOpenInv(open?null:inv.id)}
                          style={{background:"none",border:`1px solid ${C.border}`,borderRadius:"6px",
                            padding:"3px 9px",fontSize:"10px",color:C.muted,cursor:"pointer",fontWeight:700}}>
                          {open?"Done":"Edit"}
                        </button>
                        <button onClick={()=>delInv(inv.id)}
                          style={{background:"none",border:"1px solid #FCA5A5",borderRadius:"6px",
                            padding:"3px 9px",fontSize:"10px",color:C.red,cursor:"pointer",fontWeight:700}}>×</button>
                      </div>
                    </div>
                  </div>
                  {open&&inst?.fields&&(
                    <div style={{borderTop:`1px solid ${C.border}`,paddingTop:"12px"}}>
                      <div style={{marginBottom:"8px"}}>
                        <div style={{fontSize:"10px",color:C.muted,marginBottom:"3px"}}>Display Name</div>
                        <FI value={inv.name||""} onChange={v=>upI(inv.id,"name",v)} type="text" ph={inst.full}/>
                      </div>
                      {inst.fields.map(f=>(
                        <div key={f.k} style={{marginBottom:"8px"}}>
                          <div style={{fontSize:"10px",color:C.muted,marginBottom:"3px"}}>
                            {f.l}{f.ph&&<span style={{color:"#94A3B8"}}> — {f.ph}</span>}
                          </div>
                          {f.tp==="select"
                            ?<Sel value={inv[f.k]||f.options[0].v} onChange={v=>upI(inv.id,f.k,v)} opts={f.options}/>
                            :<FI value={inv[f.k]||""} onChange={v=>upI(inv.id,f.k,v)} type={f.tp} ph={f.ph||""}/>
                          }
                        </div>
                      ))}
                      {val>0&&(
                        <div style={{background:C.greenBg,border:"1px solid #86EFAC",borderRadius:"8px",
                          padding:"10px",textAlign:"center",fontSize:"12px",fontWeight:700,color:C.green}}>
                          Projected Value / Coverage: {fmt(val)}
                        </div>
                      )}
                    </div>
                  )}
                </Card>
              );
            })}

            {/* Add instrument */}
            <Card>
              <SL>Add Savings or Investment</SL>
              <div style={{marginBottom:"10px"}}>
                <div style={{fontSize:"10px",color:C.muted,marginBottom:"5px"}}>Choose instrument type</div>
                <Sel value={newInvType} onChange={setNewInvType}
                  opts={INSTRUMENTS.map(i=>({v:i.id,l:i.full||i.label}))}/>
              </div>
              <div style={{background:C.card2,border:`1px solid ${C.border}`,borderRadius:"8px",
                padding:"10px",marginBottom:"12px",fontSize:"11px",color:C.muted,lineHeight:"1.6"}}>
                {INSTRUMENTS.find(i=>i.id===newInvType)?.desc}
              </div>
              <Btn label={`+ Add ${INSTRUMENTS.find(i=>i.id===newInvType)?.label||"Investment"}`} on={addInv} color="teal" full/>
            </Card>

            {invs.length===0&&(
              <Card style={{textAlign:"center",padding:"28px 16px",marginTop:"0"}}>
                <div style={{fontSize:"36px",marginBottom:"10px"}}>💰</div>
                <div style={{fontSize:"13px",fontWeight:600,color:C.muted,marginBottom:"4px"}}>No investments tracked yet</div>
                <div style={{fontSize:"11px",color:C.muted}}>Add DPS, Sanchaypatra, FDR, insurance and more</div>
              </Card>
            )}

            {/* Quick reference */}
            <Card>
              <SL>Bangladesh Instruments — Quick Reference</SL>
              {[
                {n:"Sanchaypatra (5-yr)",  r:"11.28% p.a.", ri:"Zero",   c:"teal"},
                {n:"Sanchaypatra (Family)",r:"11.52% p.a.", ri:"Zero",   c:"teal"},
                {n:"Treasury Bonds",       r:"8–11% p.a.",  ri:"Zero",   c:"ink"},
                {n:"FDR",                  r:"7–9% p.a.",   ri:"Zero",   c:"sky"},
                {n:"DPS",                  r:"7–10% p.a.",  ri:"Zero",   c:"green"},
                {n:"Life Insurance",       r:"5–8% p.a.",   ri:"Zero",   c:"orange"},
                {n:"Mutual Fund",          r:"10–15% avg",  ri:"Medium", c:"violet"},
                {n:"Share Market",         r:"Varies",      ri:"High",   c:"red"},
              ].map(({n,r,ri,c})=>(
                <div key={n} style={{display:"flex",justifyContent:"space-between",alignItems:"center",
                  padding:"9px 0",borderBottom:`1px solid ${C.dim}`}}>
                  <div style={{fontSize:"12px",fontWeight:600}}>{n}</div>
                  <div style={{textAlign:"right"}}>
                    <div style={{...M,fontSize:"12px",fontWeight:700,color:C[c]||c}}>{r}</div>
                    <div style={{fontSize:"9px",color:C.muted}}>{ri} risk</div>
                  </div>
                </div>
              ))}
            </Card>
          </div>
        )}

        {/* ══════════════════════════════════ PLAN ══════════════════════════ */}
        {tab==="plan"&&(
          <div>
            {/* Monthly plan */}
            <Card accent="ink">
              <div style={{display:"flex",gap:"12px",alignItems:"center",marginBottom:"14px"}}>
                <span style={{fontSize:"24px"}}>📅</span>
                <div>
                  <div style={{fontSize:"10px",color:C.ink,textTransform:"uppercase",letterSpacing:"0.14em",fontWeight:700}}>Based on your current inputs</div>
                  <div style={{fontSize:"16px",fontWeight:700}}>Monthly Action Plan</div>
                </div>
              </div>
              {plan.monthly.map((a,i)=>{
                const bg=a.c==="red"?C.redBg:a.c==="amber"?C.amberBg:a.c==="green"?C.greenBg:C.inkyBg;
                const bord=a.c==="red"?"#FCA5A5":a.c==="amber"?"#FCD34D":a.c==="green"?"#86EFAC":"#BFDBFE";
                return(
                  <div key={i} style={{padding:"12px",background:bg,border:`1px solid ${bord}`,
                    borderRadius:"10px",marginBottom:"8px"}}>
                    <div style={{display:"flex",gap:"7px",alignItems:"center",marginBottom:"5px"}}>
                      <Badge label={a.p} color={a.c}/>
                      <span style={{fontSize:"12px",fontWeight:700}}>{a.t}</span>
                    </div>
                    <div style={{fontSize:"12px",color:C.muted,lineHeight:"1.65"}}>{a.a}</div>
                  </div>
                );
              })}
            </Card>

            {/* 6-month plan */}
            <Card accent="teal">
              <div style={{display:"flex",gap:"12px",alignItems:"center",marginBottom:"14px"}}>
                <span style={{fontSize:"24px"}}>📈</span>
                <div>
                  <div style={{fontSize:"10px",color:C.teal,textTransform:"uppercase",letterSpacing:"0.14em",fontWeight:700}}>6-Month Roadmap</div>
                  <div style={{fontSize:"16px",fontWeight:700}}>Strategic Plan</div>
                </div>
              </div>
              {plan.sixMo.map((a,i)=>{
                const bg=a.c==="green"?C.greenBg:C.tealBg;
                const bord=a.c==="green"?"#86EFAC":"#99F6E4";
                return(
                  <div key={i} style={{padding:"12px",background:bg,border:`1px solid ${bord}`,
                    borderRadius:"10px",marginBottom:"8px"}}>
                    <div style={{display:"flex",gap:"7px",alignItems:"center",marginBottom:"5px"}}>
                      <Badge label={a.p} color={a.c}/>
                      <span style={{fontSize:"12px",fontWeight:700}}>{a.t}</span>
                    </div>
                    <div style={{fontSize:"12px",color:C.muted,lineHeight:"1.65"}}>{a.a}</div>
                  </div>
                );
              })}
            </Card>

            {/* Debt sequence */}
            {debts.length>0&&(
              <Card>
                <SL>Debt Avalanche — Exact Attack Sequence</SL>
                {byRate.map((d,i)=>(
                  <div key={d.id} style={{display:"flex",gap:"12px",padding:"12px",
                    background:i===0?C.redBg:C.card2,borderRadius:"10px",marginBottom:"8px",
                    border:`1px solid ${i===0?"#FCA5A5":C.border}`,alignItems:"flex-start"}}>
                    <div style={{...M,fontSize:"20px",fontWeight:700,
                      color:i===0?C.red:i===1?C.amber:C.muted,minWidth:"30px"}}>{i+1}.</div>
                    <div style={{flex:1}}>
                      <div style={{fontSize:"13px",fontWeight:700,marginBottom:"3px"}}>{d.name}</div>
                      <div style={{fontSize:"11px",color:C.muted,marginBottom:"5px"}}>
                        {fmt(d.balance||0)} outstanding · {d.rate}% p.a.{d.isCC?" (credit card)":""}
                      </div>
                      <div style={{fontSize:"11px",color:C.text,lineHeight:"1.5"}}>
                        {i===0
                          ?`⚡ First target. Pay every extra taka here above the minimum${d.isCC?` (min: ${fmt(d.minDue||0)})`:""}.`
                          :`After #${i} is cleared, roll its freed EMI directly into this balance.`}
                      </div>
                    </div>
                    <div style={{...M,fontSize:"16px",fontWeight:700,
                      color:d.rate>=27?C.red:d.rate>=20?C.amber:C.ink}}>{d.rate}%</div>
                  </div>
                ))}
              </Card>
            )}

            {/* Savings priority */}
            <Card>
              <SL>Savings Priority Order</SL>
              {[
                {n:1,icon:"🛡",t:"Emergency Fund",d:`3–6 months of living expenses in a liquid savings account or short-term FDR. Build this before investing elsewhere.`},
                {n:2,icon:"📜",t:"Sanchaypatra",  d:"Government-guaranteed 11.04–11.76% p.a. — highest risk-free return in Bangladesh. Max ৳50L per instrument per person."},
                {n:3,icon:"🏦",t:"DPS & FDR",    d:"DPS for monthly discipline (7–10%). FDR for lump sums (7–9%). Lock in rates for 1–5 years."},
                {n:4,icon:"📈",t:"Mutual Fund SIP",d:"Once debt is managed, start a monthly SIP for long-term wealth compounding (target 10–15% p.a.)."},
                {n:5,icon:"🏢",t:"Equity & Property",d:"Highest risk, highest reward. Allocate only capital you can lock away for 5+ years without needing."},
              ].map(({n,icon,t,d},i,arr)=>(
                <div key={n} style={{display:"flex",gap:"12px",padding:"12px 0",
                  borderBottom:i<arr.length-1?`1px solid ${C.dim}`:"none"}}>
                  <span style={{fontSize:"20px",minWidth:"26px"}}>{icon}</span>
                  <div>
                    <div style={{fontSize:"13px",fontWeight:700,marginBottom:"3px"}}>Step {n}: {t}</div>
                    <div style={{fontSize:"12px",color:C.muted,lineHeight:"1.55"}}>{d}</div>
                  </div>
                </div>
              ))}
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
