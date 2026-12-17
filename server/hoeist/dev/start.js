'use strict';

// Single-command local developer lab. Always binds to the loopback interface.
process.env.ROOG_DEV_MODE = '1';
process.env.NODE_ENV = 'development';
const port = Number(process.env.PORT) || 3000;
const { server } = require('../server');
server.listen(port, '127.0.0.1', () => {
  console.log(`🧪 Roog's Games testmodus: http://localhost:${port}/__dev`);
  console.log('Alleen bereikbaar op deze computer. Stop met Ctrl+C.');
});
