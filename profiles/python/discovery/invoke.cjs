// Observe the wire independently of the fields the pinned caller happens to use.
const request = globalThis.fetch;
let wire;
globalThis.fetch = async (...args) => {
  const response = await request(...args);
  wire = { status: response.status, body:await response.clone().json() };
  return response;
};
async function invoke() {
  const service = process.argv[3] !== 'consumer';
  const root = service ? './service/build/' : './consumer/build/';
  const url = 'http://127.0.0.1:' + Number(process.argv[2]);
  const caller = await require(root+'caller.js').borrow(url);
  const result = { caller, wire };
  if (service) {
    const listing = await require(root+'list.js').list(url);
    result.list = { caller:listing, wire };
  }
  if (process.argv[3] === 'returns') {
    const receipt = await require('./returns/build/return.js').giveBack(url,caller.id);
    result.return = { caller:receipt, wire };
  }
  console.log(JSON.stringify(result));
}
invoke();
