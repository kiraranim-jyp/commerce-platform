const { PrismaClient } = require(require("module").createRequire(process.cwd() + "/package.json").resolve("@prisma/client"));
const p = new PrismaClient();
(async () => {
  const out = {};
  await p.$transaction(async (tx) => {
    await tx.$executeRawUnsafe("SET TRANSACTION READ ONLY");
    out.snaps = await tx.$queryRawUnsafe(`select id::text, status, source_url, workspace->'canonicalProduct'->'price'->'value'->>'currency' cur, workspace->'canonicalProduct'->>'priceValidity' validity, workspace->'canonicalProduct'->'priceOverrideKrw' ov, workspace->'canonicalProduct'->'channelPriceOverrides' cpo from product_snapshots`);
    out.obs = await tx.$queryRawUnsafe(`select id::text oid, snapshot_id::text sid, source_label, to_char(checked_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') checked_at, currency, price_krw::float pk, sale_price_krw::float sk, sold_out from price_observations where source='SELLER_ORIGIN' order by checked_at desc`);
    out.at = await tx.$queryRawUnsafe(`select now()::text t`);
  }, { timeout: 120000, maxWait: 20000 });
  require("fs").writeFileSync(process.argv[2], JSON.stringify(out));
  console.log("snaps", out.snaps.length, "obs", out.obs.length, out.at[0].t);
})().catch(e => { console.error(e.message); process.exit(1); }).finally(() => p.$disconnect());
