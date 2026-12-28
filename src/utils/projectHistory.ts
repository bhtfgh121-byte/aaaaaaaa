import type { AuditLogEntry, FsResult, ProjectModel, ProjectSnapshot, UserRole } from '../types/fs';
import { computeProjectPlanningSummary } from './planningSync';
import { getDefaultPhasesAndBlocks } from '../data/vnLegalNorms';

const SNAPSHOTS_KEY = 'fs_vietbuild_snapshots_v1';
const AUDIT_KEY = 'fs_vietbuild_audit_v1';

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Quản trị viên',
  architect: 'Kiến trúc sư / Quy hoạch',
  reviewer: 'Thẩm định viên (DD/FS)',
  viewer: 'Chỉ xem',
};

export function loadSnapshots(): ProjectSnapshot[] {
  try {
    const raw = localStorage.getItem(SNAPSHOTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSnapshots(list: ProjectSnapshot[]): void {
  try {
    localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(list.slice(0, 20)));
  } catch {
    // Ignore storage quota errors
  }
}

export function createSnapshot(
  model: ProjectModel,
  result: FsResult,
  label: string,
  role: UserRole,
  note?: string
): ProjectSnapshot {
  const { blocks } = getDefaultPhasesAndBlocks(model);
  const summary = computeProjectPlanningSummary(blocks, model.land);
  return {
    id: `snap-${Date.now()}`,
    label,
    note,
    createdAt: new Date().toISOString(),
    createdByRole: role,
    model: JSON.parse(JSON.stringify(model)) as ProjectModel,
    summary: {
      siteAreaM2: model.land.siteAreaM2,
      totalGfaM2: summary.totalGfaM2,
      actualFar: summary.actualFar,
      densityPct: summary.actualPodiumDensityPct,
      blockCount: blocks.length,
      totalUnits: result.metrics.totalUnits,
      fullTmdtBillion: result.metrics.fullTmdt,
      npvBillion: result.metrics.projectNpv,
    },
  };
}

export function loadAuditLog(): AuditLogEntry[] {
  try {
    const raw = localStorage.getItem(AUDIT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveAuditLog(list: AuditLogEntry[]): void {
  try {
    localStorage.setItem(AUDIT_KEY, JSON.stringify(list.slice(0, 120)));
  } catch {
    // Ignore storage quota errors
  }
}

export function makeAuditEntry(
  role: UserRole,
  module: string,
  action: string,
  detail: string
): AuditLogEntry {
  return {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    role,
    module,
    action,
    detail,
  };
}

export function downloadJsonBackup(model: ProjectModel, snapshots: ProjectSnapshot[]): void {
  const payload = {
    app: 'FS VietBuild',
    exportedAt: new Date().toISOString(),
    version: '4.0',
    model,
    snapshots,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safe = model.name.replace(/[^a-zA-Z0-9\u00C0-\u1EF9]+/g, '_').slice(0, 40);
  a.href = url;
  a.download = `Backup_${safe}_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
