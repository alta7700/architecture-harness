// Only installed, regenerated and compiled code from the trusted schema runs here.
const { borrow } = require('./consumer/build/caller.js');
const port = Number(process.argv[2]);
borrow('http://127.0.0.1:' + port).then(value => console.log(JSON.stringify(value)));
