self.window = self;
importScripts('config.js', 'transit-pack.js', 'remote.js');

self.onmessage = async ({data}) => {
  try {
    if (data.stop !== undefined) {
      const rows = [];
      const profile = {format:'grouped-v1', start:data.start, hours:[], hist:[], routeBinsOnly:true};
      for (const key of Object.keys(data.files)) {
        const route = await summaryFile(data.city, key, {files:data.files});
        for (const row of route) if (String(row[3]) === data.stop) rows.push(row);
        for (const group of route.profile.hours) if (String(group[1]) === data.stop) profile.hours.push(group);
      }
      self.postMessage({rows,profile});
      return;
    }
    const days = new Set(data.days);
    const totals = new Map();
    const routes = Object.keys(data.files).filter(key => key.startsWith('routes/'));
    let next = 0;
    async function readRoutes() {
      while (next < routes.length) {
        const key = routes[next++];
        const rows = await summaryFile(data.city, key, {files:data.files});
        for (const [date, period, , stop, valid, , on, delay] of rows) {
          if (!valid || !days.has(date) || (data.period !== 'all' && period !== data.period)) continue;
          const id = String(stop);
          if (!totals.has(id)) totals.set(id, [0, 0, 0, new Set()]);
          const entry = totals.get(id);
          entry[0] += valid;
          entry[1] += on;
          entry[2] += delay;
          entry[3].add(date);
        }
      }
    }
    await Promise.all([readRoutes(), readRoutes()]);
    self.postMessage({rows:Array.from(totals, ([id,[valid,on,delay,dates]]) => [id,[valid,on,delay,dates.size]])});
  } catch (error) {
    self.postMessage({error:error.message});
  }
};
