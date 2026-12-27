// Run the old SDK against the live service before calling the new typed consumer.
const url = 'http://127.0.0.1:' + Number(process.argv[2]);
const [source,exact] = process.argv.slice(3);
const fetchImpl = globalThis.fetch;
const requests = [];
globalThis.fetch = async (...args) => {
  const req = new Request(...args);
  requests.push([req.method,new URL(req.url).pathname]);
  return fetchImpl(...args);
};
async function exercise() {
  const issue = await require('./service/build/caller.js').borrow(url);
  const page = await require('./service/build/sdk/sdk.gen.js').activeLoansGet({
    baseUrl:url, headers:{authorization:'Bearer sample-a'}, throwOnError:true
  });
  const listed = page.data.items.find(row=>row.copy_id==='book').loan_id;
  const value = {issue:issue.id,list:listed,string:exact,invalid:Number(exact)}[source];
  console.log(JSON.stringify({issue:issue.id,listed,value,requests}));
  // The independent observer snapshots all rows before releasing the caller.
  await new Promise(resolve=>process.stdin.once('data',resolve));
  const outcome = await require('./returns/build/return.js').giveBack(url,value);
  console.log(JSON.stringify({outcome,requests}));
  process.stdin.destroy();
}
exercise();
