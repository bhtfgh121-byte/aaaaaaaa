export type PeriodGranularity = 'day' | 'month' | 'quarter' | 'year';

export type ProjectCategory =
  | 'civil'
  | 'industrial'
  | 'infrastructure'
  | 'transport'
  | 'agriculture';

export type BuildingGrade = 'Đặc biệt' | 'Cấp I' | 'Cấp II' | 'Cấp III' | 'Cấp IV';

export type InvestmentPhaseId = 'prep' | 'exec' | 'handover' | 'ops';

export type CostGroupId = 'land' | 'construction' | 'equipment' | 'qlda' | 'consulting' | 'other';

/** 6 phương pháp xác định chi phí theo Nghị định 10/2021 & Thông tư 11/2021 */
export type CostCalcMethod =
  | 'design_qty'       // Thiết kế cơ sở: Khối lượng × Đơn giá
  | 'investment_rate'  // Suất vốn đầu tư (QĐ 816/QĐ-BXD): Quy mô × Suất vốn × K_kv × K_td
  | 'norm_tt12'        // Nội suy định mức % theo Thông tư 12/2021/TT-BXD & văn bản luật
  | 'percent_base'     // Tỷ lệ % trên khoản mục cơ sở (G_XD, G_XD+G_TB, ...)
  | 'similar_project'  // Công trình tương tự: Giá gốc × K_quy_mô × K_kv × Chỉ số giá
  | 'lump_sum';        // Tạm tính / Báo giá / Trọn gói

export type NormKey =
  | 'qlda'
  | 'fs_report'
  | 'design_2step'
  | 'design_verify'
  | 'boq_verify'
  | 'supervision'
  | 'bidding'
  | 'survey_geotech'
  | 'env_impact'
  | 'insurance_work'
  | 'audit_fee'
  | 'settlement_verify'
  | 'appraisal_fee'
  | 'design_product'
  | 'equip_product'
  | 'land_total';

/** Liên kết tiến độ CPM chuẩn */
export type CpmLinkType = 'FS' | 'SS' | 'FF' | 'SF';

/** 6 đường cong phân bổ chi phí vào các kỳ của hạng mục */
export type DistributionCurve =
  | 'even'        // Đều
  | 'ascending'   // Tăng dần (Ramp-up)
  | 'descending'  // Giảm dần (Front-loaded)
  | 'bell'        // Hình chuông (S-Curve / Gaussian)
  | 'random'      // Ngẫu nhiên có seed ổn định
  | 'manual';     // Thủ công (ưu tiên giá trị ghi đè từng ô, phần còn lại tự cân đối)

/** 4 phương pháp tính dự phòng trượt giá G_DP2 */
export type EscalationMethod =
  | 'avg_index'       // PP1: Chỉ số giá XD bình quân (TT 11/2021)
  | 'yearly_index'    // PP2: Nhập chỉ số giá từng năm
  | 'compound_period' // PP3: Trượt giá kép theo kỳ giải ngân thực tế
  | 'by_group';       // PP4: Chỉ số giá riêng theo nhóm chi phí (XD, TB, TV/Khác)

export type ScenarioId = 'base' | 'downside' | 'upside' | 'custom';

/** Đầy đủ tổ hợp 3 nguồn vốn: Vốn tự có (E), Vốn vay (D), Huy động KH (C) + Tự bơm từng kỳ */
export type CapitalComboId =
  | 'E_D_C'
  | 'E_C_D'
  | 'C_E_D'
  | 'C_D_E'
  | 'D_E_C'
  | 'D_C_E'
  | 'C_ED_PAR'
  | 'ALL_PAR'
  | 'OPTIMAL_IDC'
  | 'CUSTOM_MANUAL';

export type CitRecognitionMethod =
  | 'on_handover'      // Ghi nhận theo bàn giao / doanh thu kế toán (TT 78/2014)
  | 'provisional_1pct' // Tạm nộp 1% trên tiền thu trước, quyết toán khi bàn giao (Điều 17 TT 78)
  | 'end_of_project';  // Quyết toán dồn 1 lần cuối dự án (ước tính nhanh Pre-FS)

export type DebtRepaymentMethod =
  | 'cash_sweep'
  | 'equal_principal'
  | 'annuity';

export type PricingMode =
  | 'manual'
  | 'breakeven_markup'
  | 'market_benchmark'
  | 'lump_sum_target';

export type OpexCalcMode = 'pct_revenue' | 'pct_tmdt' | 'lump_sum';

/** Hình dáng khối BIM 3D tham số */
export type BuildingShapeType =
  | 'twin_tower'
  | 'podium_tower'
  | 'rect'
  | 'l_shape'
  | 'u_shape'
  | 'h_shape'
  | 'o_courtyard'
  | 't_shape'
  | 'setback'
  | 'cylinder'
  | 'hex_tower'
  | 'villa_cluster'
  | 'industrial_hall'
  | 'custom_poly';

/** Trạng thái thẩm định hồ sơ pháp lý (tách riêng 'Chưa có' và 'Thiếu') */
export type LegalDocStatus = 'done' | 'in_progress' | 'not_yet' | 'missing' | 'na';

/** 14 nhóm hồ sơ Due Diligence chuẩn dự án bất động sản */
export type LegalDocGroup =
  | 'corporate'       // Pháp nhân
  | 'policy'          // Chủ trương đầu tư
  | 'land'            // Đất đai
  | 'planning'        // Quy hoạch
  | 'investment'      // Đầu tư
  | 'construction'    // Xây dựng
  | 'fire_safety'     // PCCC
  | 'environment'     // Môi trường
  | 'infrastructure'  // Hạ tầng kỹ thuật
  | 'finance_land'    // Tài chính & nghĩa vụ đất đai
  | 'contract'        // Hợp đồng
  | 'sales_eligible'  // Điều kiện kinh doanh BĐS
  | 'dispute'         // Tranh chấp & xử lý vi phạm
  | 'acceptance';     // Nghiệm thu & bàn giao

export type LegalRiskLevel = 'low' | 'medium' | 'high' | 'critical';

export interface LegalChecklistItem {
  id: string;
  code: string;
  name: string;
  agency: string;
  lawRef: string;
  required: boolean;
  status: LegalDocStatus;
  stage?: 'prep' | 'exec' | 'sales' | 'handover';
  docNumber?: string;
  note?: string;
  // Extended professional DD fields (optional for backwards compatibility)
  group?: LegalDocGroup;
  issueDate?: string;
  expiryDate?: string;
  attachmentName?: string;
  owner?: string;
  updatedAt?: string;
  legalStatus?: 'valid' | 'pending' | 'expired' | 'disputed' | 'not_issued';
  riskLevel?: LegalRiskLevel;
  mitigationPlan?: string;
}

export interface ConstructionPhaseDef {
  id: string;
  name: string;
  startMonth: number;
  durationMonths: number;
  color: string;
}

export interface PolyPoint2D {
  x: number;
  z: number;
}

export type ArchitecturalStyleId =
  | 'modern_glass'
  | 'contemporary'
  | 'minimalist_concrete'
  | 'luxury'
  | 'tropical_green'
  | 'brutalist'
  | 'industrial_steel'
  | 'neoclassical';

export type BuildingArchetypeId =
  | 'apt_highrise'
  | 'apt_midrise'
  | 'townhouse'
  | 'villa'
  | 'shophouse'
  | 'office'
  | 'mall'
  | 'industrial'
  | 'mixed_use'
  | 'amenity';

export type RoofStyleId = 'flat_garden' | 'crown_fin' | 'pitched' | 'helipad_mech';

export interface BuildingBlockDef {
  id: string;
  name: string;
  phaseId: string;
  startMonth?: number;
  durationMonths?: number;
  rotationDeg?: number;
  shapeType: BuildingShapeType;
  customPoints?: PolyPoint2D[];
  /** Legacy normalized fields (kept in sync for backwards compatibility with Overview3DScene) */
  offsetX: number;
  offsetZ: number;
  widthScale: number;
  depthScale: number;
  podiumFloors: number;
  floorsAbove: number;
  floorsBasement: number;
  /** Thông số kiến trúc riêng từng Block (đồng bộ 2 chiều với Mục B & 3D) */
  podiumAreaM2?: number;
  towerAreaM2?: number;
  podiumFloorHeightM?: number;
  floorHeightM?: number;
  facadeColor: string;
  linkedProductId?: string;
  /** Thuộc tính kiến trúc trình diễn tả thực (tách biệt hình học kỹ thuật) */
  archStyle?: ArchitecturalStyleId;
  roofStyle?: RoofStyleId;
  hasBalconies?: boolean;
  hasSunLouvers?: boolean;
  hasGrandLobby?: boolean;
  windowBayCount?: number;
  hiddenIn3d?: boolean;
  /** Đợt A — Single Source of Truth theo mét thực tế (X=ngang, Z=sâu, Y=cao, gốc (0,0,0)=tâm khu đất) */
  buildingArchetype?: BuildingArchetypeId;
  /** Chiều dài khối tháp / thân chính theo trục X (m) */
  lengthM?: number;
  /** Chiều rộng khối tháp / thân chính theo trục Z (m) */
  widthM?: number;
  /** Chiều dài khối đế theo trục X (m) */
  podiumLengthM?: number;
  /** Chiều rộng khối đế theo trục Z (m) */
  podiumWidthM?: number;
  /** Tọa độ tâm Block theo trục X từ tâm khu đất (m) */
  posXM?: number;
  /** Tọa độ tâm Block theo trục Z từ tâm khu đất (m) */
  posZM?: number;
  /** Khoảng cách tối thiểu riêng (m), mặc định lấy từ land.minBlockSpacingM */
  minSpacingM?: number;
  /** Màu kính / điểm nhấn tùy chọn */
  glassColor?: string;
  /** Mô hình GLB/GLTF tùy chỉnh (giữ tương thích schema v5, tạm ẩn khỏi UI Massing) */
  glbAssetId?: string;
  glbFileName?: string;
  glbScaleMultiplier?: number;
  /** Massing Modeling — hình học polygon thực (hệ tọa độ cục bộ mét quanh tâm Block: X=ngang, Z=sâu) */
  /** Đường bao mặt bằng khối đế (hoặc thân chính nếu không có khối đế) */
  footprintPoly?: PolyPoint2D[];
  /** Các lỗ rỗng sân trong của khối đế/thân chính (ví dụ chữ O courtyard) */
  footprintHoles?: PolyPoint2D[][];
  /** Đường bao mặt bằng khối tháp độc lập (có thể khác hẳn hình dạng khối đế) */
  towerPoly?: PolyPoint2D[];
  /** Các lỗ rỗng sân trong của khối tháp */
  towerHoles?: PolyPoint2D[][];
  /** Độ lệch tâm khối tháp so với tâm Block (mét) */
  towerOffsetXM?: number;
  towerOffsetZM?: number;
  /** Đường bao tháp thứ hai độc lập (dành cho mẫu tháp đôi / tháp lệch) */
  twinTowerPoly?: PolyPoint2D[];
  twinTowerFloors?: number;
  /** Các bậc giật cấp / bậc thang tùy chọn (scale theo từng nhóm tầng trên cùng) */
  tierSteps?: Array<{ floors: number; scale: number; offsetXM?: number; offsetZM?: number }>;
}

export type ScenePropType =
  | 'car'
  | 'tree'
  | 'house'
  | 'highrise'
  | 'river'
  | 'grass'
  | 'playground'
  | 'road'
  | 'streetlamp'
  | 'parking'
  | 'entrance'
  | 'plaza'
  | 'pool'
  | 'bench'
  | 'fence';

export interface ScenePropDef {
  id: string;
  type: ScenePropType;
  name: string;
  x: number;
  z: number;
  rotationDeg: number;
  scale: number;
  color?: string;
  /** Real-meter coordinates & dimensions (1 unit = 1m, origin = site center) */
  xM?: number;
  zM?: number;
  widthM?: number;
  depthM?: number;
  heightM?: number;
}

export interface InvestorShare {
  id: string;
  name: string;
  role: string;
  equitySharePct: number;
}

export interface SalesPaymentGroup {
  id: string;
  name: string;
  productId: string;
  unitCount: number;
  installments: SalesInstallment[];
}

export interface ProductMixItem {
  id: string;
  name: string;
  productType: 'apartment' | 'shophouse' | 'officetel' | 'townhouse' | 'villa' | 'factory';
  allocationPct: number;     // % phân bổ từ tổng GFA nổi theo quy hoạch
  areaM2: number;            // Diện tích sàn XD (m2) — đồng bộ từ quy hoạch
  sellableRatio: number;     // Tỷ lệ thương phẩm / thông thủy (%)
  avgUnitAreaM2: number;     // Diện tích căn/sản phẩm TB (m2)
  unitBuildCost: number;     // Đơn giá XD (triệu đ/m2 sàn) — giữ cho engine FS
  unitEquipmentCost: number; // Đơn giá TB (triệu đ/m2 sàn) — giữ cho engine FS
  unitSalePrice: number;     // Giá bán thủ công (triệu đ/m2 thông thủy, chưa VAT) — chỉ dùng ở module Tính toán/Tài chính
  absorptionRate: number;    // Tỷ lệ hấp thụ (%)
  installmentPresetId?: string;
  // Design & planning product mix fields (used in pure Cơ cấu sản phẩm module)
  linkedBlockId?: string;
  landAreaM2?: number;
  densityPct?: number;
  floors?: number;
  footprintAreaM2?: number;
  functionalAreaLabel?: string;
  mix1PnPct?: number;
  mix2PnPct?: number;
  mix3PnPct?: number;
  parkingAreaM2?: number;
  designNote?: string;
}

export interface CostItemSchedule {
  phaseId: InvestmentPhaseId;
  startMonth: number;
  durationMonths: number;
  predecessorId?: string;
  linkType: CpmLinkType;
  lagMonths: number;
  curve: DistributionCurve;
  randomSeed: number;
}

export interface CostItem {
  id: string;
  code: string;
  group: CostGroupId;
  name: string;
  subScope?: string;         // Diễn giải chi tiết công tác/công việc thuộc khoản mục
  legalBasis: string;
  dataSource: 'legal_norm' | 'design_calc' | 'market_quote' | 'user_input';
  vatRate: number;
  calcMethod: CostCalcMethod;
  normKey?: NormKey;
  percentBaseTarget?: 'G_XD' | 'G_TB' | 'G_XD_TB' | 'G_LAND' | 'SUBTOTAL';
  percentRate?: number;
  qty?: number;
  unitPriceMillion?: number;
  investmentRateMillion?: number;
  regionFactor?: number;
  scaleFactor?: number;
  similarCostBillion?: number;
  priceIndexFactor?: number;
  manualBaseValue: number;
  note?: string;
  schedule: CostItemSchedule;
  phaseWeights: Record<InvestmentPhaseId, number>;
  // Stage 1 optional WBS & 3-system cost taxonomy extensions (non-breaking)
  wbsCode?: string;
  unit?: string;
  targetType?: QtoTargetType;
  targetId?: string;
  targetLabel?: string;
  legalCategory?: LegalCostCategory;
  internalCategory?: InternalCostCategory;
  fsCategory?: FsCostCategory;
  includeInTmdt?: boolean;
  costStatus?: CostItemStatus;
  expectedTimingNote?: string;
  methodOrigin?: MethodOriginTag;
  linkedQtoIds?: string[];
}

export interface PhaseTiming {
  id: InvestmentPhaseId;
  label: string;
  shortLabel: string;
  startMonth: number;
  durationMonths: number;
  color: string;
}

export interface LandAssumptions {
  siteAreaM2: number;
  commercialLandAreaM2: number;
  greenInfraAreaM2: number;
  trafficAreaM2: number;
  publicInfraAreaM2: number;
  landCostMode: 'unit_area' | 'lump_sum';
  landUseFeePerM2: number;
  compensationPerM2: number;
  resettlementPerM2: number;
  otherLandCostBillion: number;
  lumpSumLandBillion: number;
  // Chỉ tiêu quy hoạch & kiến trúc (QCVN 01:2021)
  buildingDensityPct: number;       // Mật độ XD khối đế (%)
  towerDensityPct: number;          // Mật độ XD khối tháp (%)
  far: number;                      // Hệ số sử dụng đất (FAR)
  maxBuildingHeightM: number;       // Chiều cao tối đa cho phép (m)
  setbackM: number;                 // Khoảng lùi XD (m)
  plannedPopulation: number;        // Quy mô dân số quy hoạch (người)
  floorHeightM: number;             // Chiều cao tầng TB (m)
  podiumFloorHeightM: number;       // Chiều cao tầng khối đế (m)
  floorsAbove: number;              // Tổng số tầng nổi
  podiumFloors: number;             // Số tầng khối đế
  floorsBasement: number;           // Số tầng hầm
  basementAreaM2: number;           // Tổng DT sàn hầm (m2)
  basementUnitCost: number;         // Đơn giá XD hầm (tr/m2)
  parkingRatioPer100M2: number;     // Chỗ đậu xe / 100m2 sàn XD
  parkingAreaPer100M2?: number;     // DT bãi đỗ xe yêu cầu m2 / 100m2 DTSD (QCVN 04:2021 ≥ 20m2)
  greenRatioMinPct?: number;        // Tỷ lệ đất cây xanh tối thiểu (%) (QCVN 01:2021 ≥ 20%)
  communityAreaPerUnitM2?: number;  // DT sinh hoạt cộng đồng / căn hộ (QCVN 04:2021 ≥ 0.8m2)
  minFloorToFloorAptM?: number;     // Chiều cao thông thủy căn hộ min (m)
  redLineWidthM?: number;           // Lộ giới đường đỏ tiếp giáp (m)
  elevationZeroM?: number;          // Cốt san nền / cao độ ±0.000 (m)
  // Kích thước ranh đất thực tế (mét) — Single Source of Truth cho 3D Editor
  siteWidthM?: number;              // Chiều ngang khu đất trục X (m)
  siteDepthM?: number;              // Chiều sâu khu đất trục Z (m)
  minBlockSpacingM?: number;        // Khoảng cách tối thiểu giữa 2 Block (m)
  // Tham số hình học BIM 3D
  shapeType: BuildingShapeType;
  towerCount: number;
  podiumCoveragePct: number;
  towerCoveragePct: number;
  setbackStepPct: number;
  rotationDeg: number;
  facadeColor: string;
  showGlassCurtain: boolean;
}

export interface EscalationConfig {
  method: EscalationMethod;
  contingencyQtyPct: number;
  avgAnnualIndexPct: number;
  indexDeltaPct: number;
  yearlyIndicesPct: number[];
  groupIndicesPct: Record<Exclude<CostGroupId, 'land'>, number>;
  applyToLand: boolean;
  applyToContingency: boolean;
}

export interface SalesInstallment {
  id: string;
  label: string;
  phase: 'during_exec' | 'handover' | 'ops';
  pct: number;
}

export interface ProductPaymentPlan {
  productId: string;
  presetName: string;
  installments: SalesInstallment[];
}

export interface CustomCapitalInjection {
  equity?: number;
  debt?: number;
  custUsed?: number;
}

export interface CapitalAssumptions {
  comboId: CapitalComboId;
  investorMode?: 'single' | 'multi';
  investors?: InvestorShare[];
  equityRatioPct: number;
  maxDebtRatioPct: number;
  debtInterestRatePct: number;
  debtTermYears: number;
  gracePeriodMonths: number;
  repaymentMethod: DebtRepaymentMethod;
  capitalizeIdc: boolean;
  usePreSalesForFunding: boolean;
  preSaleCollectionPctDuringExec: number;
  preSaleAtHandoverPct: number;
  salesStartOffsetMonths: number;
  costOfEquityPct: number;
  pricingMode: PricingMode;
  targetNetMarginPct: number;
  marketBenchmarkPrice: number;
  lumpSumTargetRevenue: number;
  installments: SalesInstallment[];
  productPaymentPlans?: Record<string, ProductPaymentPlan>;
  salesPaymentGroups?: SalesPaymentGroup[];
  customPeriodInjections?: Record<string, CustomCapitalInjection>;
  equityReturnEnabled?: boolean;
}

export interface OpexAssumptions {
  salesMktMode: OpexCalcMode;
  salesMarketingPct: number;
  salesMarketingLumpSum: number;
  // Chi tiết chi phí BH & Tiếp thị
  mktAdsDigitalPct?: number;
  mktEventLaunchPct?: number;
  mktModelHousePct?: number;
  mktBonusKpiPct?: number;
  brokeragePct: number;
  discountPct: number;
  gaMode: OpexCalcMode;
  gaPct: number;
  gaLumpSum: number;
  warrantyMode: OpexCalcMode;
  warrantyMaintenancePct: number;
  warrantyLumpSum: number;
  // Chi tiết chi phí hậu mãi & bảo hành
  warrantyDefectPct?: number;
  maintenanceFundPct?: number;
  handoverOpsCertPct?: number;
  // Thuế
  citMethod?: CitRecognitionMethod;
  corporateTaxPct: number;
  vatOnSalesPct: number;
}

export interface ScenarioOverrides {
  id: ScenarioId;
  name: string;
  description: string;
  landCostDeltaPct: number;
  buildCostDeltaPct: number;
  equipCostDeltaPct: number;
  softCostDeltaPct: number;
  prepDelayMonths: number;
  execDelayMonths: number;
  salesDelayMonths: number;
  salePriceDeltaPct: number;
  absorptionDeltaPct: number;
  escalationDeltaPct: number;
  interestRateDeltaPct: number;
  debtRatioDeltaPct: number;
}

export interface SiteBoundaryPoint {
  id: string;
  label?: string;
  lat: number;
  lng: number;
}

export interface ProjectGeneralInfo {
  projectCode?: string;
  investmentType?: 'new' | 'renovation' | 'expansion';
  fundingSourceType?: 'non_state' | 'ppp' | 'public';
  legalRepresentative?: string;
  consultantName?: string;
  investmentObjective?: string;
  parcelInfo?: string;
  locationLat?: number;
  locationLng?: number;
  siteBoundary?: SiteBoundaryPoint[];
  boundaryAreaM2?: number;
  landOrigin?: 'allocated_paid' | 'leased_once' | 'leased_annual' | 'transfer';
  landStatus?: 'clean' | 'clearing' | 'assets_on_land';
  investorSelectionMethod?: 'auction' | 'bidding' | 'approval';
  operationTermYears?: number;
  managementForm?: 'self' | 'specialized_board' | 'consultant_pm';
  socialHousingNote?: string;
  handoverInfraNote?: string;
  appliedStandards?: string;
  salesConditionNote?: string;
  riskSummary?: string;
}

export type WorkspaceMode =
  | 'overview'
  | 'selection'
  | 'isolate'
  | 'dependency'
  | 'compare'
  | 'impact'
  | 'history';

export type UserRole = 'admin' | 'architect' | 'reviewer' | 'viewer';

export interface ProjectSnapshot {
  id: string;
  label: string;
  note?: string;
  createdAt: string;
  createdByRole: UserRole;
  model: ProjectModel;
  summary: {
    siteAreaM2: number;
    totalGfaM2: number;
    actualFar: number;
    densityPct: number;
    blockCount: number;
    totalUnits: number;
    fullTmdtBillion: number;
    npvBillion: number;
  };
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  role: UserRole;
  module: string;
  action: string;
  detail: string;
}

export type RegulationFrameworkId = 'vn_2026' | 'vn_2021_transitional' | 'internal_custom';

export type MethodOriginTag = 'legal_regulation' | 'internal_fs' | 'cashflow_model';

export interface RegulationDocumentRef {
  code: string;
  title: string;
  agency: string;
  issuedDate: string;
  effectiveDate: string;
  replaces?: string;
  amendedBy?: string;
  scope: string;
  transitionNote?: string;
  status: 'effective' | 'transitional' | 'reference' | 'replaced';
}

export interface RegulationProfile {
  id: RegulationFrameworkId;
  name: string;
  effectiveDate: string;
  scopeDescription: string;
  transitionMode: 'new_project' | 'transitional' | 'internal_only';
  transitionNote: string;
  normDataWarning?: string;
  documents: RegulationDocumentRef[];
  updatedAt: string;
}

/** Hệ thống 1: Cơ cấu chi phí theo quy định pháp luật QL chi phí ĐTXD */
export type LegalCostCategory =
  | 'G_BT_TDC'
  | 'G_XD'
  | 'G_TB'
  | 'G_QLDA'
  | 'G_TV'
  | 'G_K'
  | 'G_DP1'
  | 'G_DP2';

/** Hệ thống 2: Cơ cấu chi phí quản trị nội bộ của Chủ đầu tư */
export type InternalCostCategory =
  | 'INT_LAND'
  | 'INT_LEGAL'
  | 'INT_DESIGN'
  | 'INT_CONSTRUCTION'
  | 'INT_EQUIPMENT'
  | 'INT_PM'
  | 'INT_CONSULTING'
  | 'INT_OTHER'
  | 'INT_CONTINGENCY'
  | 'INT_SALES_MKT'
  | 'INT_FINANCE';

/** Hệ thống 3: Cơ cấu chi phí dùng trong mô hình FS */
export type FsCostCategory =
  | 'FS_CAPEX_LAND'
  | 'FS_CAPEX_HARD'
  | 'FS_CAPEX_SOFT'
  | 'FS_CAPEX_CONTINGENCY'
  | 'FS_CAPEX_IDC'
  | 'FS_OPEX_SGA'
  | 'FS_NON_TMDT_EXCLUDED';

export type CostItemStatus = 'preliminary' | 'estimate' | 'approved' | 'contract' | 'actual';

export type QtoTargetType = 'project' | 'block' | 'basement' | 'floor' | 'product';

export type QtoBasisSource =
  | 'site_area'
  | 'block_podium_gfa'
  | 'block_tower_gfa'
  | 'block_total_gfa'
  | 'block_footprint'
  | 'basement_area'
  | 'product_gfa'
  | 'product_nsa'
  | 'manual_input';

export type QtoConfirmationStatus =
  | 'auto_derived'
  | 'pending_confirmation'
  | 'confirmed'
  | 'manual_override';

export interface WbsNode {
  id: string;
  code: string;
  parentCode?: string;
  level: 1 | 2 | 3;
  name: string;
  targetType: QtoTargetType;
  targetId?: string;
  active: boolean;
  note?: string;
}

export interface QtoLineItem {
  id: string;
  code: string;
  wbsCode: string;
  name: string;
  targetType: QtoTargetType;
  targetId: string;
  targetLabel: string;
  basisSource: QtoBasisSource;
  confirmationStatus: QtoConfirmationStatus;
  formulaText: string;
  qty: number | null;
  unit: string;
  /** Đơn giá tham chiếu gợi ý từ dữ liệu cũ/suất vốn (không tự động áp dụng nếu chưa xác nhận) */
  suggestedUnitPriceMillion?: number | null;
  /** Đơn giá do người dùng xác nhận/nhập (null nếu chưa xác nhận) */
  unitPriceMillion: number | null;
  vatRate: number;
  linkedCostItemId?: string;
  legalCategory: LegalCostCategory;
  internalCategory: InternalCostCategory;
  fsCategory: FsCostCategory;
  costStatus: CostItemStatus;
  expectedTimingNote?: string;
  evidenceNote?: string;
  methodOrigin: MethodOriginTag;
  includeInTmdt: boolean;
  updatedAt?: string;
  /** Guard against silent overwrite: remembers last confirmed qty when 3D geometry changes */
  lastConfirmedQty?: number | null;
  qtyChangedWarning?: boolean;
  qtyChangedAt?: string;
}

export interface SchemaBackupRecord {
  id: string;
  storageKey: string;
  schemaVersion: number;
  migrationVersion: string;
  createdAt: string;
  reason: string;
  rawJson: string;
  byteSize: number;
}

export interface IntegritySnapshot {
  schemaVersion: number;
  blockCount: number;
  productCount: number;
  costItemCount: number;
  legalDocCount: number;
  siteAreaM2: number;
  totalGfaM2: number;
  productsGfaSum: number;
  manualBaseSum: number;
  legacyFullTmdt: number;
  legacyProjectNpv: number;
}

export interface IntegrityDiffRow {
  field: string;
  before: string;
  after: string;
  status: 'match' | 'added' | 'mismatch';
  note: string;
}

export interface FormulaTestResult {
  id: string;
  name: string;
  expected: string;
  actual: string;
  passed: boolean;
  detail: string;
}

export interface ProjectModel {
  id: string;
  name: string;
  location: string;
  investor: string;
  category: ProjectCategory;
  grade: BuildingGrade;
  designStep: 'BCNCTKT' | 'BCNCKT (FS)' | 'TKKT / TKBVTC';
  currencyUnit: 'tỷ đồng';
  startYear: number;
  startQuarter: number;
  projectInfo?: ProjectGeneralInfo;
  legalChecklist: LegalChecklistItem[];
  constructionPhases?: ConstructionPhaseDef[];
  blocks?: BuildingBlockDef[];
  sceneProps?: ScenePropDef[];
  showSiteContext?: boolean;
  customNormRates?: Record<string, Partial<Record<ProjectCategory, number[]>>>;
  land: LandAssumptions;
  products: ProductMixItem[];
  phases: PhaseTiming[];
  costItems: CostItem[];
  escalation: EscalationConfig;
  capital: CapitalAssumptions;
  opex: OpexAssumptions;
  manualPeriodOverrides: Record<string, Record<string, number>>;
  salesMktManualOverrides?: Record<string, number>;
  activeScenarioId: ScenarioId;
  scenarios: Record<ScenarioId, ScenarioOverrides>;
  // Stage 0 & Stage 1 versioned extensions (optional, preserves legacy fields 100%)
  schemaVersion?: number;
  migrationVersion?: string;
  regulationProfile?: RegulationProfile;
  wbsNodes?: WbsNode[];
  qtoItems?: QtoLineItem[];
  // Đợt B optional extensions (Master Schedule & Cost Allocation workspace — runs alongside legacy v5)
  timelineConfig?: import('./schedule').ProjectTimelineConfig;
  masterTasks?: import('./schedule').ScheduleTask[];
  costAllocationConfig?: import('./schedule').CostAllocationWorkspaceConfig;
}

export interface ComputedScheduleTask {
  itemId: string;
  code: string;
  name: string;
  group: CostGroupId;
  phaseId: InvestmentPhaseId;
  startMonth: number;
  endMonth: number;
  durationMonths: number;
  predecessorId?: string;
  linkType: CpmLinkType;
  lagMonths: number;
  curve: DistributionCurve;
  totalWithVat: number;
  isCritical: boolean;
}

export interface ComputedCostRow {
  item: CostItem;
  baseBeforeVat: number;
  normPercent?: number;
  formulaText: string;
  normDetails?: string;
  vatAmount: number;
  baseWithVat: number;
  phaseAmounts: Record<InvestmentPhaseId, number>;
  escalationAmount: number;
  totalWithEscalationAndVat: number;
  effectiveStartMonth: number;
  effectiveEndMonth: number;
}

export interface PeriodBucket {
  index: number;
  key: string;
  label: string;
  shortLabel: string;
  startMonth: number;
  endMonth: number;
  durationMonths: number;
  dominantPhase: InvestmentPhaseId;
  yearOffset: number;
  costByGroup: Record<CostGroupId, number>;
  contingencyQty: number;
  escalation: number;
  totalCapexNoIdc: number;
  totalCapexNoIdcCumulative: number;
  revenueRecognized: number;
  customerCashIn: number;
  customerCashInByProduct?: Record<string, number>;
  opexSalesMkt: number;
  opexGa: number;
  opexWarranty: number;
  opexTotal: number;
  taxAmount: number;
  equityDrawdown: number;
  debtDrawdown: number;
  customerUsedForFunding: number;
  debtOpening: number;
  debtInterest: number;
  debtInterestCapitalized: number;
  debtInterestExpensed: number;
  debtPrincipalRepaid: number;
  debtClosing: number;
  // Cân đối quỹ tiền mặt & hoàn vốn / chia lợi nhuận
  cashOpening?: number;
  cashClosing?: number;
  equityReturn?: number;
  dividendPaid?: number;
  taxProvisional?: number;
  dscr: number | null;
  tipCashFlow: number;
  tipCumulative: number;
  epvCashFlow: number;
  epvCumulative: number;
  fundingGap: number;
}

export interface FsMetrics {
  gLand: number;
  gConstruction: number;
  gEquipment: number;
  gQlda: number;
  gConsulting: number;
  gOther: number;
  subtotalBeforeContingency: number;
  subtotalVat: number;
  subtotalBeforeContingencyWithVat: number;
  gDp1: number;
  gDp2: number;
  prelimTmdtWithVat: number;
  totalIdc: number;
  fullTmdt: number;
  totalEquity: number;
  totalDebt: number;
  totalCustomerFunding: number;
  totalCustomerUsedForFunding: number;
  peakDebt: number;
  peakCapitalNeed: number;
  totalRevenue: number;
  effectiveAvgSalePriceMillion: number;
  breakevenPriceNoVatMillion: number;
  breakevenPriceWithVatMillion: number;
  breakevenPriceDeltaPct: number;
  breakevenVolumePct: number;
  totalOpex: number;
  totalInterestAll: number;
  totalTax: number;
  grossProfit: number;
  grossMarginPct: number;
  ebitda: number;
  ebitdaMarginPct: number;
  ebit: number;
  ebtTotal: number;
  netProfitAfterTax: number;
  netMarginPct: number;
  waccPct: number;
  afterTaxDebtCostPct: number;
  projectNpv: number;
  projectIrrPct: number | null;
  projectMirrPct: number | null;
  equityNpv: number;
  equityIrrPct: number | null;
  roePct: number;
  roiPct: number;
  roaPct: number;
  roicPct: number;
  pi: number;
  bcRatio: number;
  icrRatio: number | null;
  debtToEquityRatio: number;
  debtToTmdtPct: number;
  paybackYearsStatic: number | null;
  paybackYearsDiscounted: number | null;
  minDscr: number | null;
  avgDscr: number | null;
  projectGroup: 'Quan trọng QG' | 'Nhóm A' | 'Nhóm B' | 'Nhóm C';
  totalDurationMonths: number;
  totalSellableAreaM2: number;
  totalGfaM2: number;
  totalUnits: number;
  unitTmdtPerGfaMillion: number;
  overrideOverflowItems?: Array<{ itemId: string; code: string; manualSum: number; budget: number }>;
}

export interface FsResult {
  scenario: ScenarioOverrides;
  granularity: PeriodGranularity;
  phasesEffective: PhaseTiming[];
  scheduleTasks: ComputedScheduleTask[];
  costRows: ComputedCostRow[];
  periods: PeriodBucket[];
  metrics: FsMetrics;
  costMatrixByItem: Record<string, number[]>;
  yearlyEscalationFactors: Array<{
    yearIndex: number;
    yearLabel: string;
    ratePct: number;
    cumulativeFactor: number;
  }>;
}

export interface BenchmarkLookupResult {
  text: string;
  suggestedValue: number | null;
  suggestedUnit: string | null;
  sources: Array<{ title?: string; url: string }>;
  category: 'unit_cost' | 'selling_price' | 'land_price' | 'price_index' | 'legal_regulation';
  fetchedAt: string;
}

export type SurfaceAxisKey =
  | 'build_cost'
  | 'sale_price'
  | 'exec_delay'
  | 'interest_rate'
  | 'land_cost'
  | 'escalation';

export interface Surface3DData {
  xKey: SurfaceAxisKey;
  zKey: SurfaceAxisKey;
  xLabel: string;
  zLabel: string;
  xValues: number[];
  zValues: number[];
  npvGrid: number[][];
  irrGrid: Array<Array<number | null>>;
  roeGrid: number[][];
  minNpv: number;
  maxNpv: number;
}
