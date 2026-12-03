module.exports = {
  forbidden: [
    { name: "no-cycle", severity: "error", from: {}, to: { circular: true } },
    {
      name: "domain-to-storage", severity: "error",
      from: { path: "/domain/" }, to: { path: "/storage/" },
    },
    {
      name: "catalog-public-entry", severity: "error",
      from: { path: "^src/loans/" }, to: { path: "^src/catalog/(?!index\\.mjs$)" },
    },
    {
      name: "loans-public-entry", severity: "error",
      from: { path: "^src/catalog/" }, to: { path: "^src/loans/(?!index\\.mjs$)" },
    },
  ],
};
