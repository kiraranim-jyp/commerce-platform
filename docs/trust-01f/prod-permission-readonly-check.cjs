const { PrismaClient } = require(require("module").createRequire(process.cwd() + "/package.json").resolve("@prisma/client"));
const p = new PrismaClient();
(async () => {
  const out = {};
  await p.$transaction(async (tx) => {
    await tx.$executeRawUnsafe("SET TRANSACTION READ ONLY");
    const q = (k, s) => tx.$queryRawUnsafe(s).then(r => out[k] = r);
    await q("version", "select current_setting('server_version') v, current_user u, session_user s");
    await q("roles", "select rolname, rolsuper, rolbypassrls, rolinherit, rolcreaterole from pg_roles where rolname in ('postgres','service_role','anon','authenticated','authenticator','supabase_admin') order by 1");
    await q("member", "select r.rolname role, m.rolname member from pg_auth_members a join pg_roles r on r.oid=a.roleid join pg_roles m on m.oid=a.member where m.rolname in ('postgres','service_role','authenticator') or r.rolname in ('service_role','anon','authenticated') order by 1,2");
    await q("defacl", "select pg_get_userbyid(defaclrole) owner, defaclnamespace::regnamespace::text ns, defaclobjtype t, defaclacl::text acl from pg_default_acl where defaclnamespace = 'public'::regnamespace");
    await q("tableOwner", "select tablename, tableowner from pg_tables where schemaname='public' and tablename in ('product_snapshots','price_observations','candidate_reviews','ceo_judgments') order by 1");
    await q("ceoGrants", "select grantee, string_agg(privilege_type, ',' order by privilege_type) p from information_schema.role_table_grants where table_schema='public' and table_name='ceo_judgments' group by 1 order by 1");
    await q("exists", "select to_regclass('public.price_confirmations')::text t, (select count(*)::int from pg_proc where proname in ('confirm_price','invalidate_price_confirmation','price_confirmations_guard')) f");
    await q("ext", "select extname, extversion from pg_extension where extname in ('pgcrypto','uuid-ossp')");
    await q("secdef", "select count(*)::int n from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosecdef");
    await q("canCreate", "select has_database_privilege(current_user, current_database(), 'CREATE') db, has_schema_privilege(current_user,'public','CREATE') sch");
  }, { timeout: 60000 });
  console.log(JSON.stringify(out, null, 1));
})().catch(e => { console.error(e.message); process.exit(1); }).finally(() => p.$disconnect());
