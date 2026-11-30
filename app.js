"use strict";
let workbookData = {periods:[],accounts:[],loans:[]};
const safeText = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
})[char]);
let {periods,accounts,loans} = workbookData;
const labels = {
  Overview:"Cash flow and spending by account",
  Monthly:"Checking, credit cards, and other accounts",
  Budget:"Checking and credit card budgets",
  Accounts:"Balances from the saved Excel workbook",
  Loans:"Saved payment schedules"
};
const money = new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",minimumFractionDigits:2,maximumFractionDigits:2});
const dollars = n => money.format(n);
const percent = n => Number.isFinite(n) ? new Intl.NumberFormat("en-US",{style:"percent",maximumFractionDigits:1}).format(n) : "Unavailable";
const sum = rows => rows.reduce((total,n) => total+n,0);
const cardDebt = () => sum(accounts.filter(a=>a.limit).map(a=>a.balance));
const limits = () => sum(accounts.filter(a=>a.limit).map(a=>a.limit));
const month = document.querySelector("#month");
const title = document.querySelector("#title");
const view = document.querySelector("#view");
const tabs = [...document.querySelectorAll("[data-page]")];
let page = "Overview";
let sourceScope="month";
let sourceCategory=null;
let sourceIncome=false;
let index = periods.length-1;
const periodName = p => safeText(p.name)+" "+safeText(p.year);
const chartPeriods = () => periods.slice(Math.max(0,index-5),index+1);
function updatePeriodOptions(){
  month.innerHTML=periods.map((p,i)=>'<option value="'+i+'">'+safeText(p.short)+' '+safeText(p.year)+'</option>').join("");
  month.value=String(index);
}
function metric(label,value){return '<div class="metric"><small>'+label+'</small><span class="value">'+value+'</span></div>';}
function row(label,value,note=""){return '<div class="row"><div><p>'+safeText(label)+'</p>'+(note?'<small>'+note+'</small>':'')+'</div><strong>'+value+'</strong></div>';}
function card(title,body,classes=""){return '<section class="card '+classes+'"><div class="card-head"><h2>'+title+'</h2></div>'+body+'</section>';}
const fundingNames={debit:"Checking / debit",credit:"Credit cards",savings:"Savings",other:"Other accounts"};
const visibleFunding=p=>Object.keys(fundingNames).filter(key=>key==="debit"||key==="credit"||p.funding[key].entries>0);
const cashFlow=p=>p.income-p.net;
const chartSeries=[
  {label:"Income",value:p=>p.income,tone:"--accent",swatch:""},
  {label:"Savings to checking",value:p=>p.savingsToChecking,tone:"--savings-transfer",swatch:"savings-transfer"},
  {label:"Checking / debit",value:p=>p.funding.debit.net,tone:"--debit",swatch:"debit"},
  {label:"Credit cards",value:p=>p.funding.credit.net,tone:"--secondary",swatch:"secondary"}
];
function spendingMix(p){
  return visibleFunding(p).map(key=>{
    const b=p.funding[key];
    const details=["Fixed","Variable","Unclassified"].filter(kind=>Object.hasOwn(b.mix,kind));
    return '<div class="spending-group"><h3>'+fundingNames[key]+'</h3>'+
      (details.length?details.map(kind=>row(kind,dollars(b.mix[kind]))).join(""):row("Net spending",dollars(0)))+'</div>';
  }).join("");
}
function sourcePanel(){
  return '<section class="card source-panel"><div class="card-head"><h2>Sources by category</h2>'+
    '<div class="source-filters">'+
    '<label class="period"><span>Category</span><select id="source-category"></select></label>'+
    '<label class="period"><span>Period</span><select id="source-scope"></select></label>'+
    '</div></div><div id="source-results" aria-live="polite"></div></section>';
}
function renderSources(p){
  const category=document.querySelector("#source-category");
  const scope=document.querySelector("#source-scope");
  const results=document.querySelector("#source-results");
  const items=(workbookData.sources||[]).filter(item=>
    item.year===p.year&&(sourceScope==="year"||item.month===p.short));
  const cats=[...new Set(items.filter(item=>item.kind==="Spending").map(item=>item.category))].sort((a,b)=>a.localeCompare(b));
  if(sourceCategory!==null&&!cats.includes(sourceCategory)) sourceCategory=null;
  scope.replaceChildren(new Option(periodName(p),"month"),new Option("Full year "+p.year,"year"));
  scope.value=sourceScope;
  category.replaceChildren(new Option("All spending categories","all"),new Option("Income sources","income"));
  cats.forEach((label,i)=>category.append(new Option(label,String(i))));
  category.value=sourceIncome?"income":sourceCategory===null?"all":String(cats.indexOf(sourceCategory));
  category.onchange=()=>{
    sourceIncome=category.value==="income";
    sourceCategory=category.value==="all"||sourceIncome?null:cats[Number(category.value)];
    renderSources(p);
  };
  scope.onchange=()=>{sourceScope=scope.value;renderSources(p);};
  const netBySource=new Map();
  for(const item of items){
    if(sourceIncome?item.kind!=="Income":item.kind!=="Spending"||(sourceCategory!==null&&item.category!==sourceCategory)) continue;
    netBySource.set(item.name,(netBySource.get(item.name)||0)+item.net);
  }
  results.replaceChildren();
  if(!netBySource.size){
    const message=document.createElement("p");
    message.className="muted";
    message.textContent=workbookData.sources?"No sources for this selection.":"Source details will appear after the next dashboard export.";
    results.append(message);
    return;
  }
  const table=document.createElement("table");
  table.className="source-table";
  const label=sourceIncome?"Income":"Net spending";
  const header=table.createTHead().insertRow();
  for(const title of ["Source",label]){
    const th=document.createElement("th");
    th.scope="col";
    th.textContent=title;
    header.append(th);
  }
  const body=table.createTBody();
  const sorted=[...netBySource].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
  for(const [name,total] of sorted){
    const line=body.insertRow();
    line.insertCell().textContent=name;
    line.insertCell().textContent=dollars(total);
  }
  const footer=table.createTFoot().insertRow();
  footer.insertCell().textContent="Total";
  footer.insertCell().textContent=dollars(sum(sorted.map(pair=>pair[1])));
  results.append(table);
}
function overview(p){
  const figures=[["Income",p.income],["Checking / debit spending",p.funding.debit.net],
    ["Savings to checking",p.savingsToChecking],["Credit-card spending",p.funding.credit.net],
    ...visibleFunding(p).filter(key=>key==="savings"||key==="other").map(key=>[fundingNames[key]+" spending",p.funding[key].net])];
  const hero='<section class="card hero"><p>Net cash flow</p><div class="big">'+dollars(cashFlow(p))+'</div><small>'+periodName(p)+'</small><div class="hero-details">'+
    figures.map(([label,value])=>'<div><small>'+label+'</small><strong>'+dollars(value)+'</strong></div>').join("")+'</div></section>';
  const stats='<div class="metrics overview-metrics">'+[
    ["Savings rate",percent(p.income>0?cashFlow(p)/p.income:NaN)],
    ["Credit card debt",dollars(cardDebt())],
    ["Credit utilization",percent(cardDebt()/limits())],
    ["Avg. monthly income",dollars(sum(periods.map(r=>r.income))/periods.length)],
    ["Avg. monthly debit",dollars(sum(periods.map(r=>r.funding.debit.net))/periods.length)],
    ["Avg. monthly credit",dollars(sum(periods.map(r=>r.funding.credit.net))/periods.length)]
  ].map(r=>metric(...r)).join("")+'</div>';
  const legend=chartSeries.map(s=>'<span class="chart-legend-item"><span class="swatch '+s.swatch+'"></span><small>'+s.label+'</small></span>').join("");
  const chartLabel=chartPeriods().map(r=>safeText(r.name)+": "+chartSeries.map(s=>s.label+" "+dollars(s.value(r))).join(", ")).join("; ");
  const trend='<section class="card trend"><div class="card-head"><h2>Cash flow trend</h2></div><div class="key">'+legend+'</div><canvas class="chart" role="img" aria-label="'+chartLabel+'"></canvas></section>';
  return '<div class="grid overview-grid">'+hero+trend+stats+card("Spending mix",spendingMix(p),"spending-mix")+'</div><p class="page-note muted">Spending is net of refunds. Savings to checking is an internal transfer. Latest transaction '+safeText(workbookData.latest)+'.'+(workbookData.updated?' Preview updated '+safeText(workbookData.updated)+'.':'')+'</p>'+sourcePanel();
}
function monthly(p){
  const accountDetails=visibleFunding(p).map(key=>{
    const b=p.funding[key];
    const byAccount=b.accounts.length?'<h3 class="spending-group-title">By account</h3>'+b.accounts.map(a=>row(a.name,dollars(a.actual))).join(""):"";
    const details=["Fixed","Variable","Unclassified"].map(kind=>{
      const byCategory=b.breakdown.filter(r=>r.kind===kind).sort((a,b)=>b.actual-a.actual);
      return byCategory.length?'<h3 class="spending-group-title">'+kind+'</h3>'+byCategory.map(r=>row(r.name,dollars(r.actual))).join(""):"";
    }).join("");
    return card(fundingNames[key],row("Net spending",dollars(b.net))+row("Gross spending",dollars(b.gross))+row("Refunds",dollars(b.refund))+byAccount+details,"payment-card");
  }).join("");
  return '<div class="grid detail-grid">'+card("Monthly totals",row("Income",dollars(p.income))+row("Savings to checking",dollars(p.savingsToChecking))+row("Net cash flow",dollars(cashFlow(p))),"span")+
    accountDetails+card("Transfers",row("Money in",dollars(p.transferIn))+row("Money out",dollars(p.transferOut)),"span")+
    '</div><p class="page-note muted">Savings to checking includes only deposits from savings. Transfers are separate from income and spending.</p>';
}
function budget(p){
  const monthlyBudgets=["debit","credit"].map(key=>{
    const b=p.funding[key];
    const planned=sum(b.budgetRows.map(r=>r.budget)), spent=sum(b.budgetRows.map(r=>r.actual));
    const remaining=Math.round((planned-spent)*100)/100;
    const summary=row("Planned",dollars(planned))+row("Spent in budget categories",dollars(spent))+
      row(remaining>=0?"Remaining":"Over budget",dollars(Math.abs(remaining)))+
      row("Spent outside budget categories",dollars(b.budgetOther));
    const details=b.budgetRows.map(r=>{
      const delta=Math.round((r.budget-r.actual)*100)/100;
      const progress=r.budget>0?Math.max(0,Math.min(100,r.actual/r.budget*100)):0;
      const caption=delta===0?"On budget":dollars(Math.abs(delta))+(delta<0?" over":" left");
      return '<div class="budget-row">'+row(r.name,dollars(r.actual)+' / '+dollars(r.budget))+
        '<div class="bar" aria-hidden="true"><span class="'+(delta<0?"over":"")+'" style="width:'+progress+'%"></span></div>'+
        '<small class="'+(delta<0?"warning":"")+'">'+caption+'</small></div>';
    }).join("");
    return card(fundingNames[key]+" budget",b.budgetRows.length?
      summary+'<h3 class="spending-group-title">By category</h3>'+details:
      row("Spending without a budget",dollars(b.budgetOther))+'<p class="page-note muted">No budget amounts set for this year.</p>',"payment-card");
  }).join("");
  const extra=visibleFunding(p).filter(key=>key==="savings"||key==="other").map(key=>card(fundingNames[key],
    row("Net spending outside these budgets",dollars(p.funding[key].net)),"span")).join("");
  return '<div class="grid detail-grid">'+monthlyBudgets+extra+
    '</div><p class="page-note muted">Budget categories follow Excel. Actuals use the account that paid, so card purchases never count against the checking budget.</p>';
}
function accountsPage(){
  return '<div class="grid detail-grid">'+accounts.map(a=>'<section class="card account"><span class="pill">'+safeText(a.kind)+'</span><h2>'+safeText(a.name)+'</h2><p class="balance">'+dollars(a.balance)+'</p>'+
    (a.limit?row("Credit limit",dollars(a.limit))+row("Available credit",dollars(a.available))+row("Utilization",percent(a.balance/a.limit)):"")+'</section>').join("")+'</div>';
}
function loansPage(){
  return '<div class="grid detail-grid">'+loans.map(a=>'<section class="card account"><h2>'+safeText(a.name)+'</h2><p class="balance">'+dollars(a.balance)+'</p><small>Remaining balance</small>'+
    row("Principal paid this year",dollars(a.principal))+row("Interest paid this year",dollars(a.interest))+row("Last payment",safeText(a.last))+'</section>').join("")+'</div>';
}
const renderers={Overview:overview,Monthly:monthly,Budget:budget,Accounts:accountsPage,Loans:loansPage};
function render(){
  const p=periods[index];
  title.textContent=page;
  document.querySelector("#subtitle").textContent=page==="Loans"?labels.Loans+" · "+workbookData.year:labels[page];
  document.querySelector("#period").hidden=page==="Accounts"||page==="Loans";
  tabs.forEach(tab=>{
    if(tab.dataset.page===page) tab.setAttribute("aria-current","page");
    else tab.removeAttribute("aria-current");
  });
  view.innerHTML=renderers[page](p);
  if(page==="Overview") renderSources(p);
  drawChart();
}
function drawChart(){
  const canvas=view.querySelector("canvas");
  if(!canvas) return;
  const width=canvas.clientWidth, height=canvas.clientHeight;
  if(!width||!height) return;
  const scale=window.devicePixelRatio||1;
  canvas.width=Math.round(width*scale);
  canvas.height=Math.round(height*scale);
  const ctx=canvas.getContext("2d"), style=getComputedStyle(document.documentElement);
  const color=name=>style.getPropertyValue(name).trim();
  ctx.scale(scale,scale);
  const windowPeriods=chartPeriods();
  const amounts=windowPeriods.flatMap(p=>chartSeries.map(s=>s.value(p)));
  const limit=Math.max(1,...amounts.map(Math.abs));
  const unit=10**Math.floor(Math.log10(limit));
  const max=Math.ceil(Math.max(1,...amounts)/unit)*unit;
  const min=Math.floor(Math.min(0,...amounts)/unit)*unit;
  const left=36, bottom=height-25, top=13, step=(width-left-4)/windowPeriods.length;
  const yAt=value=>bottom-(value-min)/(max-min)*(bottom-top);
  ctx.font='11px system-ui';
  ctx.textBaseline="middle";
  const levels=min<0?[min,0,max]:[0,max/2,max];
  const axisMoney=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",notation:"compact",maximumFractionDigits:1});
  for(const level of levels){
    const y=yAt(level);
    ctx.fillStyle=color("--muted");
    ctx.fillText(axisMoney.format(level).toLowerCase(),0,y);
    ctx.beginPath();
    ctx.strokeStyle=color("--line");
    ctx.moveTo(left,y+.5);
    ctx.lineTo(width,y+.5);
    ctx.stroke();
  }
  windowPeriods.forEach((p,i)=>{
    const center=left+step*(i+.5), barWidth=Math.min(15,step*.19), gap=2;
    const drawBar=(value,x,tone)=>{
      const baseY=yAt(0), valueY=yAt(value), h=Math.abs(baseY-valueY), barTop=Math.min(baseY,valueY);
      ctx.fillStyle=color(tone);
      ctx.beginPath();
      if(typeof ctx.roundRect==="function") ctx.roundRect(x,barTop,barWidth,h,[3,3,0,0]);
      else ctx.rect(x,barTop,barWidth,h);
      ctx.fill();
    };
    ctx.globalAlpha=i===windowPeriods.length-1?1:.8;
    const start=center-(chartSeries.length*(barWidth+gap)-gap)/2;
    chartSeries.forEach((series,n)=>drawBar(series.value(p),start+n*(barWidth+gap),series.tone));
    ctx.globalAlpha=1;
    ctx.fillStyle=color(i===windowPeriods.length-1?"--text":"--muted");
    ctx.textAlign="center";
    ctx.fillText(p.short,center,height-7);
    ctx.textAlign="start";
  });
}
tabs.forEach(tab=>tab.addEventListener("click",()=>{
  page=tab.dataset.page;
  render();
  window.scrollTo(0,0);
  title.focus({preventScroll:true});
}));
month.addEventListener("change",()=>{index=Number(month.value);render();});
window.addEventListener("resize",drawChart);

window.showDashboardData = (next, resetPage = false) => {
  const selected = periods[index];
  const latest = index === periods.length - 1;
  workbookData = next;
  ({periods,accounts,loans} = workbookData);
  if (resetPage) {
    page = "Overview";
    sourceScope = "month";
    sourceCategory = null;
    sourceIncome = false;
  }
  const previousIndex = periods.findIndex(p => p.year === selected?.year && p.short === selected?.short);
  index = latest || resetPage || previousIndex < 0 ? periods.length - 1 : previousIndex;
  updatePeriodOptions();
  render();
};

window.clearDashboardData = () => {
  workbookData = {periods:[],accounts:[],loans:[]};
  ({periods,accounts,loans} = workbookData);
  view.replaceChildren();
  month.replaceChildren();
  index = -1;
};

if (window.isSecureContext && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("./service-worker.js").catch(error => {
    console.warn("Offline mode is unavailable.", error);
  });
}
