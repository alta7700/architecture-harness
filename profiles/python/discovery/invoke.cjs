// Observe the wire independently of the fields the pinned caller happens to use.
const request = globalThis.fetch;
let wire;
globalThis.fetch = async (...args) => {
  const response = await request(...args);
  wire = { status: response.status, body:await response.clone().json() };
  return response;
};
const { borrow } = require('./consumer/build/caller.js');
const port = Number(process.argv[2]);
borrow('http://127.0.0.1:' + port).then(caller => console.log(JSON.stringify({caller,wire})));
