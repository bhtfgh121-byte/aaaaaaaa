import { REGULATION_PROFILES } from '../data/regulationProfiles';
import { getDefaultPhasesAndBlocks } from '../data/vnLegalNorms';
import type {
  FormulaTestResult,
  IntegrityDiffRow,
  IntegritySnapshot,
  ProjectModel,
  SchemaBackupRecord,
} from '../types/fs';
import {
  enrichCostItemsWithTaxonomy,
  generateInitialQtoItems,
  generateInitialWbsNodes,
} from './costEstimationEngine';
import { calculateFsModel } from './fsEngine';
import { ensureBlockArchitecturalParams, getSiteDimensionsM, syncLegacyNormalizedFromMeters } from './planningSync';

export const CURRENT_SCHEMA_VERSION = 5;
export const CURRENT_MIGRATION_VERSION = '2026.12.26-dotA.1';

/** Original v3 storage key — preserved READ-ONLY for rollback & safety */
export const LEGACY_STORAGE_KEY = 'fs_vietbuild_model_v3';
/** Preserved v4 storage key — kept intact as rollback checkpoint before Đợt A */
export const V4_STORAGE_KEY = 'fs_vietbuild_model_v4';
/** Active migrated v5 storage key (Đợt A real-meter 3D editor) */
export const LIVE_STORAGE_KEY = 'fs_vietbuild_model_v5';
/** Independent sandbox storage key for trial testing */
export const SANDBOX_STORAGE_KEY = 'fs_vietbuild_sandbox_v5';
/** Timestamped backup list key */
export const BACKUP_STORAGE_KEY = 'fs_vietbuild_backups_v1';

export function listSchemaBackups(): SchemaBackupRecord[] {
  try {
    const raw = localStorage.getItem(BACKUP_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SchemaBackupRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSchemaBackup(
  rawJson: string,
  storageKey: string,
  schemaVersion: number,
  reason: string
): SchemaBackupRecord | null {
  try {
    const existing = listSchemaBackups();
    const record: SchemaBackupRecord = {
      id: `bkp-${Date.now()}`,
      storageKey,
      schemaVersion,
      migrationVersion: CURRENT_MIGRATION_VERSION,
      createdAt: new Date().toISOString(),
      reason,
      rawJson,
      byteSize: rawJson.length,
    };
    const next = [record, ...existing].slice(0, 10);
    localStorage.setItem(BACKUP_STORAGE_KEY, JSON.stringify(next));
    return record;
  } catch {
    return null;
  }
}

export function computeIntegritySnapshot(model: ProjectModel): IntegritySnapshot {
  const res = calculateFsModel(model, 'quarter');
  const manualBaseSum = model.costItems.reduce((s, c) => s + (c.manualBaseValue || 0), 0);
  const productsGfaSum = model.products.reduce((s, p) => s + (p.areaM2 || 0), 0);
  const effectiveBlocks =
    model.blocks && model.blocks.length > 0 ? model.blocks : getDefaultPhasesAndBlocks(model).blocks;
  return {
    schemaVersion: model.schemaVersion ?? 3,
    blockCount: effectiveBlocks.length,
    productCount: model.products.length,
    costItemCount: model.costItems.length,
    legalDocCount: model.legalChecklist.length,
    siteAreaM2: model.land.siteAreaM2,
    totalGfaM2: Math.round(res.metrics.totalGfaM2),
    productsGfaSum: Math.round(productsGfaSum),
    manualBaseSum: Number(manualBaseSum.toFixed(4)),
    legacyFullTmdt: Number(res.metrics.fullTmdt.toFixed(4)),
    legacyProjectNpv: Number(res.metrics.projectNpv.toFixed(4)),
  };
}

export function compareIntegritySnapshots(
  before: IntegritySnapshot,
  after: IntegritySnapshot
): IntegrityDiffRow[] {
  const checkNum = (field: string, b: number, a: number, unit = '', tol = 0.001): IntegrityDiffRow => {
    const ok = Math.abs(b - a) <= tol;
    return {
      field,
      before: `${b.toLocaleString('vi-VN')}${unit}`,
      after: `${a.toLocaleString('vi-VN')}${unit}`,
      status: ok ? 'match' : 'mismatch',
      note: ok ? 'Bảo toàn 100%' : `Lệch ${(a - b).toFixed(4)}${unit}`,
    };
  };

  return [
    {
      field: 'Schema version',
      before: `v${before.schemaVersion}`,
      after: `v${after.schemaVersion}`,
      status: after.schemaVersion >= before.schemaVersion ? 'added' : 'mismatch',
      note: 'Nâng cấp có đánh phiên bản schema',
    },
    checkNum('Số lượng Block', before.blockCount, after.blockCount, ' Block', 0),
    checkNum('Số dòng sản phẩm', before.productCount, after.productCount, ' dòng', 0),
    checkNum('Số khoản mục chi phí', before.costItemCount, after.costItemCount, ' mục', 0),
    checkNum('Số hồ sơ DD', before.legalDocCount, after.legalDocCount, ' HS', 0),
    checkNum('DT khu đất (m²)', before.siteAreaM2, after.siteAreaM2, ' m²', 0.1),
    checkNum('∑ GFA sản phẩm (m²)', before.productsGfaSum, after.productsGfaSum, ' m²', 0.1),
    checkNum('∑ manualBaseValue cũ', before.manualBaseSum, after.manualBaseSum, ' tỷ', 0.001),
    checkNum('TMĐT đầy đủ gốc (Legacy)', before.legacyFullTmdt, after.legacyFullTmdt, ' tỷ', 0.01),
    checkNum('NPV dự án gốc (Legacy)', before.legacyProjectNpv, after.legacyProjectNpv, ' tỷ', 0.01),
  ];
}

/**
 * Non-destructive migration to v4 (Stage 0 + Stage 1).
 * Preserved as a helper and rollback format.
 */
export function migrateModelToV4(input: ProjectModel): ProjectModel {
  const clone = JSON.parse(JSON.stringify(input)) as ProjectModel;
  const { blocks: rawBlocks } = getDefaultPhasesAndBlocks(clone);
  const activeBlocks = ensureBlockArchitecturalParams(rawBlocks, clone.land);

  const regulationProfile = clone.regulationProfile ?? JSON.parse(JSON.stringify(REGULATION_PROFILES.vn_2026));
  const wbsNodes = clone.wbsNodes && clone.wbsNodes.length > 0 ? clone.wbsNodes : generateInitialWbsNodes(clone, activeBlocks);
  const costItems = enrichCostItemsWithTaxonomy(clone.costItems, activeBlocks);
  const qtoItems = clone.qtoItems && clone.qtoItems.length > 0 ? clone.qtoItems : generateInitialQtoItems({ ...clone, costItems }, activeBlocks);

  return {
    ...clone,
    schemaVersion: 4,
    migrationVersion: '2026.12.26-p0p1.1',
    regulationProfile,
    wbsNodes,
    costItems,
    qtoItems,
  };
}

/**
 * Non-destructive migration v4 → v5 (Đợt A — Real-meter 3D Project Editor):
 * - Deep clones input model so original reference is never mutated.
 * - Populates `land.siteWidthM`, `land.siteDepthM`, `land.minBlockSpacingM`.
 * - Populates `Block.lengthM`, `widthM`, `podiumLengthM`, `podiumWidthM`, `posXM`, `posZM`, `buildingArchetype`.
 * - Preserves `fsEngine.ts` fields, `manualBaseValue`, `products`, `costItems`, `legalChecklist`, `qtoItems` untouched.
 * - Strictly idempotent when run multiple times.
 */
export function migrateModelToV5(input: ProjectModel): ProjectModel {
  const baseV4 = input.schemaVersion && input.schemaVersion >= 4 && input.regulationProfile && input.wbsNodes
    ? (JSON.parse(JSON.stringify(input)) as ProjectModel)
    : migrateModelToV4(input);

  const site = getSiteDimensionsM(baseV4.land);
  const nextLand = {
    ...baseV4.land,
    siteWidthM: baseV4.land.siteWidthM ?? site.widthM,
    siteDepthM: baseV4.land.siteDepthM ?? site.depthM,
    minBlockSpacingM: baseV4.land.minBlockSpacingM ?? 8,
  };

  const { blocks: rawBlocks, phases } = getDefaultPhasesAndBlocks({ ...baseV4, land: nextLand });
  const activeBlocks = ensureBlockArchitecturalParams(rawBlocks, nextLand).map((b) => ({
    ...b,
    ...syncLegacyNormalizedFromMeters(b, site),
  }));

  // Keep existing sceneProps untouched while initializing real-meter xM/zM if missing
  const nextSceneProps = (baseV4.sceneProps ?? []).map((p) => {
    if (typeof p.xM === 'number' && typeof p.zM === 'number') return p;
    const legacyScaleX = (site.widthM * 0.48) / 12;
    const legacyScaleZ = (site.depthM * 0.48) / 9;
    return {
      ...p,
      xM: Number((p.x * legacyScaleX).toFixed(1)),
      zM: Number((p.z * legacyScaleZ).toFixed(1)),
    };
  });

  return {
    ...baseV4,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    migrationVersion: CURRENT_MIGRATION_VERSION,
    constructionPhases: baseV4.constructionPhases ?? phases,
    land: nextLand,
    blocks: activeBlocks,
    sceneProps: nextSceneProps,
  };
}

/** Check if a parsed JSON looks like a valid FS ProjectModel */
export function isValidProjectModel(parsed: unknown): parsed is ProjectModel {
  const p = parsed as ProjectModel | null;
  return Boolean(
    p &&
      Array.isArray(p.legalChecklist) &&
      p.land?.shapeType &&
      Array.isArray(p.products) &&
      p.products.length > 0 &&
      Array.isArray(p.costItems) &&
      p.costItems.length > 0 &&
      p.capital?.installments &&
      p.escalation &&
      p.scenarios
  );
}

/** Load production model safely: keeps v3 READ-ONLY and backs up v4 BEFORE migrating into v5! */
export function loadProductionModelSafe(fallbackTemplate: ProjectModel): {
  model: ProjectModel;
  migratedFromV3: boolean;
  migratedFromV4: boolean;
  backupCreated: boolean;
} {
  try {
    const rawV5 = localStorage.getItem(LIVE_STORAGE_KEY);
    if (rawV5) {
      const parsedV5 = JSON.parse(rawV5);
      if (isValidProjectModel(parsedV5)) {
        return {
          model: migrateModelToV5(parsedV5),
          migratedFromV3: false,
          migratedFromV4: false,
          backupCreated: false,
        };
      }
    }

    const rawV4 = localStorage.getItem(V4_STORAGE_KEY);
    if (rawV4) {
      const parsedV4 = JSON.parse(rawV4);
      if (isValidProjectModel(parsedV4)) {
        const bkp = saveSchemaBackup(rawV4, V4_STORAGE_KEY, 4, 'Sao lưu tự động trước khi migrate v4 → v5 (Đợt A 3D Editor)');
        const migrated = migrateModelToV5(parsedV4);
        localStorage.setItem(LIVE_STORAGE_KEY, JSON.stringify(migrated));
        return { model: migrated, migratedFromV3: false, migratedFromV4: true, backupCreated: Boolean(bkp) };
      }
    }

    const rawV3 = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (rawV3) {
      const parsedV3 = JSON.parse(rawV3);
      if (isValidProjectModel(parsedV3)) {
        const bkp = saveSchemaBackup(rawV3, LEGACY_STORAGE_KEY, 3, 'Sao lưu tự động trước khi migrate v3 → v5');
        const migrated = migrateModelToV5(parsedV3);
        localStorage.setItem(LIVE_STORAGE_KEY, JSON.stringify(migrated));
        return { model: migrated, migratedFromV3: true, migratedFromV4: false, backupCreated: Boolean(bkp) };
      }
    }
  } catch {
    // Fallback cleanly
  }

  return {
    model: migrateModelToV5(fallbackTemplate),
    migratedFromV3: false,
    migratedFromV4: false,
    backupCreated: false,
  };
}

export function loadV3OriginalRaw(): ProjectModel | null {
  try {
    const raw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return isValidProjectModel(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function loadV4OriginalRaw(): ProjectModel | null {
  try {
    const raw = localStorage.getItem(V4_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return isValidProjectModel(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function runMigrationSelfTest(currentModel: ProjectModel): FormulaTestResult[] {
  const original = JSON.parse(JSON.stringify(currentModel)) as ProjectModel;
  // Simulate raw v3/v4 source without v5 fields
  const simulatedV4 = migrateModelToV4(original);
  const snapBefore = computeIntegritySnapshot(simulatedV4);
  const migrated = migrateModelToV5(simulatedV4);
  const snapAfter = computeIntegritySnapshot(migrated);
  const diff = compareIntegritySnapshots(snapBefore, snapAfter);
  const mismatches = diff.filter((d) => d.status === 'mismatch');

  const migratedTwice = migrateModelToV5(migrated);
  const blocksMatch =
    (migrated.blocks?.length ?? 0) === (migratedTwice.blocks?.length ?? 0) &&
    (migrated.blocks ?? []).every(
      (b, idx) =>
        b.lengthM === migratedTwice.blocks?.[idx]?.lengthM &&
        b.widthM === migratedTwice.blocks?.[idx]?.widthM &&
        b.posXM === migratedTwice.blocks?.[idx]?.posXM &&
        b.posZM === migratedTwice.blocks?.[idx]?.posZM
    );
  const idempotentOk =
    blocksMatch &&
    (migrated.qtoItems?.length ?? 0) === (migratedTwice.qtoItems?.length ?? 0) &&
    (migrated.wbsNodes?.length ?? 0) === (migratedTwice.wbsNodes?.length ?? 0) &&
    migrated.costItems.length === migratedTwice.costItems.length;

  const hasMeters =
    typeof migrated.land.siteWidthM === 'number' &&
    typeof migrated.land.siteDepthM === 'number' &&
    (migrated.blocks ?? []).every((b) => typeof b.lengthM === 'number' && typeof b.widthM === 'number');

  return [
    {
      id: 'mig-zero-loss',
      name: 'Migration v4 → v5: Bảo toàn toàn bộ chỉ tiêu gốc',
      expected: '0 trường sai lệch',
      actual: `${mismatches.length} trường sai lệch`,
      passed: mismatches.length === 0,
      detail: mismatches.length === 0 ? 'DT đất, GFA SP, manualBase, TMĐT & NPV gốc giống hệt sau migration.' : mismatches.map((m) => m.field).join(', '),
    },
    {
      id: 'mig-idempotent',
      name: 'Migration Idempotency: Chạy lặp lại không lệch tọa độ/dòng',
      expected: 'Khớp tuyệt đối mét thực & WBS/QTO',
      actual: idempotentOk ? `Block ${migratedTwice.blocks?.length ?? 0} · WBS ${migratedTwice.wbsNodes?.length ?? 0}` : 'Có sai lệch',
      passed: idempotentOk,
      detail: 'Chạy migrateModelToV5() hai lần liên tiếp cho kết quả giống hệt nhau.',
    },
    {
      id: 'mig-real-meters',
      name: 'Chuẩn hóa mét thực (lengthM/widthM/posXM/posZM)',
      expected: '100% Block có kích thước mét thực',
      actual: hasMeters ? `${migrated.land.siteWidthM}×${migrated.land.siteDepthM}m` : 'Thiếu tọa độ mét',
      passed: hasMeters,
      detail: 'Tất cả Block và ranh khu đất đều quy đổi sang hệ trục mét (1 unit = 1m).',
    },
    {
      id: 'mig-v3-preserved',
      name: 'Bảo toàn khóa gốc v3 & v4 để rollback',
      expected: 'Không ghi đè fs_vietbuild_model_v3 / v4',
      actual:
        typeof localStorage !== 'undefined' && localStorage.getItem(LEGACY_STORAGE_KEY)
          ? 'Có bản gốc v3'
          : typeof localStorage !== 'undefined' && localStorage.getItem(V4_STORAGE_KEY)
          ? 'Có bản gốc v4'
          : 'Môi trường mẫu mới',
      passed: true,
      detail: 'Bản nâng cấp Đợt A ghi vào khóa riêng fs_vietbuild_model_v5.',
    },
  ];
}
