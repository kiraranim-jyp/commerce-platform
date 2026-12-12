-- 🔴 084 초안의 되돌리기. **적용하지 않았다.**
-- 🟢 칸만 떼어 낸다 — 기존 행·기존 칸은 건드리지 않는다(데이터 손실 0).
-- 🔴 떼면 그 칸에 쌓인 자격 근거는 사라진다(복구 불가) ⟹ 되돌리기 전에
--    `select … from domestic_product_links` 로 분포를 떠 둔다(아래 V4).

alter table domestic_product_links
  drop constraint if exists domestic_product_links_aggregation_basis_source_check,
  drop constraint if exists domestic_product_links_aggregation_basis_check;

alter table domestic_product_links
  drop column if exists aggregation_basis_source,
  drop column if exists aggregation_basis;
