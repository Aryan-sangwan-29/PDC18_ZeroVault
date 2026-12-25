const app = require('./api/index');

if (require.main === module) {
  const port = process.env.PORT || 4018;
  app.listen(port, () => console.log(`ZeroVault running on ${port}`));
}

module.exports = app;
