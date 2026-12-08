// Fisher–Jenks: minimize total within-class squared error. Equal values stay together.
function createMapScale(values, palette) {
  const missing = '#dfe4e1';
  const frequency = new Map();
  for (const value of values) {
    if (Number.isFinite(value)) frequency.set(value, (frequency.get(value) || 0) + 1);
  }
  const x = Array.from(frequency.keys()).sort((a,b) => a-b);
  const n = x.length, k = Math.min(n, palette.length);
  if (!k) return {min:null,max:null,classes:[],missing,color:()=>missing};
  const w = new Float64Array(n+1), sum = new Float64Array(n+1), squares = new Float64Array(n+1);
  for (let i=0; i<n; i++) {
    const count = frequency.get(x[i]), delta = x[i]-x[Math.floor(n/2)];
    w[i+1] = w[i]+count;
    sum[i+1] = sum[i]+count*delta;
    squares[i+1] = squares[i]+count*delta*delta;
  }
  const splits = [];
  let previous = new Float64Array(n+1).fill(Infinity);
  previous[0] = 0;
  for (let group=1; group<=k; group++) {
    const current = new Float64Array(n+1), split = new Int32Array(n+1);
    // For sorted observations, optimal split indices are nondecreasing.
    function solve(left,right,first,last) {
      if (left>right) return;
      const end = (left+right)>>>1;
      let best = Infinity, cut = first;
      for (let start=first; start<=Math.min(last,end-1); start++) {
        const total = sum[end]-sum[start];
        const cost = previous[start]+Math.max(0,squares[end]-squares[start]-total*total/(w[end]-w[start]));
        if (cost<best) {best=cost; cut=start;}
      }
      current[end]=best; split[end]=cut;
      solve(left,end-1,first,cut);
      solve(end+1,right,cut,last);
    }
    solve(group,n,group-1,group===1?0:n-1);
    splits.push(split); previous=current;
  }
  const classes = Array(k);
  for (let i=k-1,end=n; i>=0; i--) {
    const start = splits[i][end];
    const index = k===1 ? Math.floor(palette.length/2) : Math.round(i*(palette.length-1)/(k-1));
    classes[i]={low:x[start],high:x[end-1],color:palette[index]};
    end=start;
  }
  return {min:x[0],max:x[n-1],classes,missing,color(value) {
    if (!Number.isFinite(value)) return missing;
    return (classes.find(c=>value<=c.high)||classes[k-1]).color;
  }};
}

function drawClassKey(element,scale) {
  const ends = [...new Set(scale.classes.flatMap(c=>[c.low,c.high]))];
  let digits=1;
  while (digits<15 && new Set(ends.map(x=>x.toFixed(digits))).size<ends.length) digits++;
  const format = new Intl.NumberFormat('en-US',{maximumFractionDigits:digits});
  const items = scale.classes.map(({low,high,color})=>({
    label:low===high?format.format(low):format.format(low)+' – '+format.format(high), color
  }));
  items.push({label:'No data',color:scale.missing});
  element.classList.add('class-key');
  element.replaceChildren(...items.map(({label,color})=>{
    const item=document.createElement('span'),swatch=document.createElement('i');
    swatch.style.background=color;
    item.append(swatch,label);
    return item;
  }));
}
