import type {
  BuildingBlockDef,
  BuildingGrade,
  CapitalComboId,
  ConstructionPhaseDef,
  CostCalcMethod,
  CostGroupId,
  DistributionCurve,
  LegalChecklistItem,
  ProjectCategory,
  ProjectModel,
  SalesInstallment,
  ScenarioId,
  ScenarioOverrides,
  ScenePropDef,
} from '../types/fs';

export interface NormCurve {
  label: string;
  code: string;
  legalBasis: string;
  baseDesc: string;
  thresholds: number[];
  ratesByCategory: Record<ProjectCategory, number[]>;
}

export const TT12_NORMS: Record<string, NormCurve> = {
  qlda: {
    label: 'Chi phí quản lý dự án (G_QLDA)',
    code: 'Bảng 1.1',
    legalBasis: 'Thông tư 12/2021/TT-BXD (Phụ lục VIII)',
    baseDesc: '% trên (G_XD + G_TB) trước VAT',
    thresholds: [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000],
    ratesByCategory: {
      civil:          [3.446, 2.912, 2.389, 2.028, 1.714, 1.388, 1.132, 0.902, 0.678, 0.542],
      industrial:     [3.618, 3.058, 2.508, 2.129, 1.800, 1.457, 1.189, 0.947, 0.712, 0.569],
      infrastructure: [2.757, 2.330, 1.911, 1.622, 1.371, 1.110, 0.906, 0.722, 0.542, 0.434],
      transport:      [2.653, 2.242, 1.840, 1.562, 1.320, 1.069, 0.872, 0.695, 0.522, 0.417],
      agriculture:    [3.032, 2.563, 2.102, 1.785, 1.508, 1.221, 0.996, 0.794, 0.597, 0.477],
    },
  },
  fs_report: {
    label: 'Lập Báo cáo nghiên cứu khả thi (BCNCKT / FS)',
    code: 'Bảng 2.2',
    legalBasis: 'Thông tư 12/2021/TT-BXD',
    baseDesc: '% trên (G_XD + G_TB) trước VAT',
    thresholds: [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000],
    ratesByCategory: {
      civil:          [1.265, 1.032, 0.785, 0.618, 0.495, 0.378, 0.292, 0.228, 0.165, 0.128],
      industrial:     [1.380, 1.120, 0.840, 0.665, 0.530, 0.405, 0.312, 0.244, 0.178, 0.138],
      infrastructure: [1.050, 0.860, 0.650, 0.515, 0.412, 0.315, 0.245, 0.192, 0.140, 0.108],
      transport:      [1.010, 0.825, 0.625, 0.495, 0.396, 0.302, 0.235, 0.184, 0.135, 0.105],
      agriculture:    [1.140, 0.930, 0.708, 0.558, 0.446, 0.340, 0.264, 0.205, 0.150, 0.116],
    },
  },
  design_2step: {
    label: 'Thiết kế kỹ thuật / BVTC (2 bước)',
    code: 'Bảng 2.4–2.8',
    legalBasis: 'Thông tư 12/2021/TT-BXD',
    baseDesc: '% trên G_XD trước VAT',
    thresholds: [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000],
    ratesByCategory: {
      civil:          [3.280, 2.840, 2.390, 2.080, 1.790, 1.480, 1.240, 1.020, 0.780, 0.620],
      industrial:     [2.950, 2.550, 2.150, 1.870, 1.610, 1.330, 1.110, 0.910, 0.700, 0.560],
      infrastructure: [2.420, 2.080, 1.760, 1.520, 1.310, 1.080, 0.900, 0.740, 0.570, 0.450],
      transport:      [2.180, 1.880, 1.580, 1.370, 1.180, 0.970, 0.810, 0.670, 0.510, 0.410],
      agriculture:    [2.620, 2.270, 1.910, 1.660, 1.430, 1.180, 0.990, 0.810, 0.620, 0.500],
    },
  },
  design_verify: {
    label: 'Thẩm tra thiết kế xây dựng',
    code: 'Bảng 2.15',
    legalBasis: 'Thông tư 12/2021/TT-BXD',
    baseDesc: '% trên G_XD trước VAT',
    thresholds: [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000],
    ratesByCategory: {
      civil:          [0.320, 0.275, 0.228, 0.195, 0.165, 0.132, 0.108, 0.088, 0.068, 0.055],
      industrial:     [0.295, 0.252, 0.208, 0.178, 0.150, 0.120, 0.098, 0.080, 0.062, 0.050],
      infrastructure: [0.240, 0.205, 0.170, 0.145, 0.122, 0.098, 0.080, 0.065, 0.050, 0.040],
      transport:      [0.220, 0.188, 0.156, 0.134, 0.112, 0.090, 0.074, 0.060, 0.046, 0.037],
      agriculture:    [0.265, 0.226, 0.188, 0.160, 0.135, 0.108, 0.089, 0.072, 0.056, 0.045],
    },
  },
  boq_verify: {
    label: 'Thẩm tra dự toán xây dựng',
    code: 'Bảng 2.16',
    legalBasis: 'Thông tư 12/2021/TT-BXD',
    baseDesc: '% trên G_XD trước VAT',
    thresholds: [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000],
    ratesByCategory: {
      civil:          [0.305, 0.260, 0.215, 0.185, 0.156, 0.125, 0.102, 0.082, 0.064, 0.051],
      industrial:     [0.280, 0.238, 0.197, 0.169, 0.142, 0.114, 0.093, 0.075, 0.058, 0.046],
      infrastructure: [0.228, 0.195, 0.161, 0.138, 0.116, 0.093, 0.076, 0.062, 0.048, 0.038],
      transport:      [0.210, 0.179, 0.148, 0.127, 0.107, 0.085, 0.070, 0.057, 0.044, 0.035],
      agriculture:    [0.252, 0.214, 0.178, 0.152, 0.128, 0.102, 0.084, 0.068, 0.052, 0.042],
    },
  },
  supervision: {
    label: 'Giám sát thi công xây dựng',
    code: 'Bảng 2.19',
    legalBasis: 'Thông tư 12/2021/TT-BXD',
    baseDesc: '% trên G_XD trước VAT',
    thresholds: [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000],
    ratesByCategory: {
      civil:          [2.780, 2.380, 1.980, 1.710, 1.460, 1.190, 0.990, 0.810, 0.620, 0.500],
      industrial:     [2.640, 2.260, 1.880, 1.620, 1.380, 1.130, 0.940, 0.770, 0.590, 0.475],
      infrastructure: [2.220, 1.900, 1.580, 1.360, 1.160, 0.950, 0.790, 0.650, 0.500, 0.400],
      transport:      [2.110, 1.810, 1.500, 1.300, 1.100, 0.900, 0.750, 0.610, 0.470, 0.380],
      agriculture:    [2.450, 2.090, 1.740, 1.500, 1.280, 1.050, 0.870, 0.710, 0.545, 0.440],
    },
  },
  bidding: {
    label: 'Lập HSMT & đánh giá HSDT',
    code: 'Bảng 2.17–2.18',
    legalBasis: 'Thông tư 12/2021/TT-BXD',
    baseDesc: '% trên (G_XD + G_TB) trước VAT',
    thresholds: [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000],
    ratesByCategory: {
      civil:          [0.340, 0.275, 0.205, 0.160, 0.125, 0.092, 0.072, 0.056, 0.042, 0.032],
      industrial:     [0.340, 0.275, 0.205, 0.160, 0.125, 0.092, 0.072, 0.056, 0.042, 0.032],
      infrastructure: [0.340, 0.275, 0.205, 0.160, 0.125, 0.092, 0.072, 0.056, 0.042, 0.032],
      transport:      [0.340, 0.275, 0.205, 0.160, 0.125, 0.092, 0.072, 0.056, 0.042, 0.032],
      agriculture:    [0.340, 0.275, 0.205, 0.160, 0.125, 0.092, 0.072, 0.056, 0.042, 0.032],
    },
  },
  survey_geotech: {
    label: 'Khảo sát địa chất, địa hình phục vụ TK',
    code: 'TT 12/2021',
    legalBasis: 'Thông tư 12/2021/TT-BXD (tham khảo % G_XD)',
    baseDesc: '% trên G_XD trước VAT (tham chiếu lập FS)',
    thresholds: [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000],
    ratesByCategory: {
      civil:          [0.950, 0.800, 0.620, 0.480, 0.380, 0.280, 0.220, 0.175, 0.130, 0.100],
      industrial:     [0.850, 0.720, 0.560, 0.430, 0.340, 0.250, 0.195, 0.155, 0.115, 0.090],
      infrastructure: [1.100, 0.920, 0.710, 0.550, 0.440, 0.320, 0.250, 0.200, 0.150, 0.115],
      transport:      [1.250, 1.050, 0.810, 0.630, 0.500, 0.370, 0.290, 0.230, 0.175, 0.135],
      agriculture:    [0.980, 0.820, 0.640, 0.495, 0.390, 0.290, 0.225, 0.180, 0.135, 0.105],
    },
  },
  env_impact: {
    label: 'Lập Báo cáo ĐTM / Giấy phép môi trường',
    code: 'NĐ 08/2022',
    legalBasis: 'Nghị định 08/2022/NĐ-CP & TT 02/2022/TT-BTNMT',
    baseDesc: '% trên (G_XD + G_TB) trước VAT (ước tính FS)',
    thresholds: [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000],
    ratesByCategory: {
      civil:          [0.320, 0.260, 0.190, 0.145, 0.110, 0.080, 0.060, 0.045, 0.032, 0.024],
      industrial:     [0.420, 0.340, 0.250, 0.190, 0.145, 0.105, 0.078, 0.058, 0.042, 0.031],
      infrastructure: [0.360, 0.290, 0.210, 0.160, 0.122, 0.088, 0.066, 0.049, 0.035, 0.026],
      transport:      [0.380, 0.310, 0.225, 0.170, 0.130, 0.094, 0.070, 0.052, 0.038, 0.028],
      agriculture:    [0.350, 0.285, 0.205, 0.155, 0.118, 0.085, 0.064, 0.048, 0.034, 0.025],
    },
  },
  insurance_work: {
    label: 'Bảo hiểm công trình trong TGXD (bắt buộc)',
    code: 'TT 50/2022',
    legalBasis: 'Nghị định 67/2023/NĐ-CP & Thông tư 50/2022/TT-BTC',
    baseDesc: '% trên (G_XD + G_TB) trước VAT',
    thresholds: [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000],
    ratesByCategory: {
      civil:          [0.240, 0.220, 0.200, 0.185, 0.170, 0.155, 0.140, 0.130, 0.120, 0.110],
      industrial:     [0.260, 0.240, 0.215, 0.195, 0.180, 0.165, 0.150, 0.140, 0.128, 0.118],
      infrastructure: [0.220, 0.200, 0.185, 0.170, 0.158, 0.145, 0.132, 0.122, 0.112, 0.105],
      transport:      [0.250, 0.230, 0.210, 0.192, 0.178, 0.162, 0.148, 0.138, 0.125, 0.115],
      agriculture:    [0.230, 0.210, 0.192, 0.178, 0.164, 0.150, 0.136, 0.126, 0.116, 0.108],
    },
  },
  audit_fee: {
    label: 'Chi phí kiểm toán độc lập báo cáo quyết toán',
    code: 'TT 10/2020',
    legalBasis: 'Thông tư 10/2020/TT-BTC (Điều 20)',
    baseDesc: '% trên (G_XD + G_TB) trước VAT',
    thresholds: [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000],
    ratesByCategory: {
      civil:          [0.980, 0.720, 0.510, 0.380, 0.295, 0.210, 0.165, 0.128, 0.095, 0.072],
      industrial:     [0.980, 0.720, 0.510, 0.380, 0.295, 0.210, 0.165, 0.128, 0.095, 0.072],
      infrastructure: [0.980, 0.720, 0.510, 0.380, 0.295, 0.210, 0.165, 0.128, 0.095, 0.072],
      transport:      [0.980, 0.720, 0.510, 0.380, 0.295, 0.210, 0.165, 0.128, 0.095, 0.072],
      agriculture:    [0.980, 0.720, 0.510, 0.380, 0.295, 0.210, 0.165, 0.128, 0.095, 0.072],
    },
  },
  settlement_verify: {
    label: 'Chi phí thẩm tra, phê duyệt quyết toán vốn ĐT',
    code: 'TT 10/2020',
    legalBasis: 'Thông tư 10/2020/TT-BTC (Điều 20)',
    baseDesc: '% trên (G_XD + G_TB) trước VAT',
    thresholds: [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000],
    ratesByCategory: {
      civil:          [0.570, 0.420, 0.295, 0.220, 0.170, 0.120, 0.095, 0.074, 0.055, 0.042],
      industrial:     [0.570, 0.420, 0.295, 0.220, 0.170, 0.120, 0.095, 0.074, 0.055, 0.042],
      infrastructure: [0.570, 0.420, 0.295, 0.220, 0.170, 0.120, 0.095, 0.074, 0.055, 0.042],
      transport:      [0.570, 0.420, 0.295, 0.220, 0.170, 0.120, 0.095, 0.074, 0.055, 0.042],
      agriculture:    [0.570, 0.420, 0.295, 0.220, 0.170, 0.120, 0.095, 0.074, 0.055, 0.042],
    },
  },
  appraisal_fee: {
    label: 'Lệ phí thẩm định dự án & thiết kế (Cơ quan NN)',
    code: 'TT 27/2023',
    legalBasis: 'Thông tư 27/2023/TT-BTC (Biểu phí thẩm định)',
    baseDesc: '% trên (G_XD + G_TB) trước VAT',
    thresholds: [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000],
    ratesByCategory: {
      civil:          [0.085, 0.068, 0.052, 0.041, 0.032, 0.024, 0.019, 0.015, 0.011, 0.008],
      industrial:     [0.085, 0.068, 0.052, 0.041, 0.032, 0.024, 0.019, 0.015, 0.011, 0.008],
      infrastructure: [0.085, 0.068, 0.052, 0.041, 0.032, 0.024, 0.019, 0.015, 0.011, 0.008],
      transport:      [0.085, 0.068, 0.052, 0.041, 0.032, 0.024, 0.019, 0.015, 0.011, 0.008],
      agriculture:    [0.085, 0.068, 0.052, 0.041, 0.032, 0.024, 0.019, 0.015, 0.011, 0.008],
    },
  },
};

export interface G8GroupMeta {
  id: CostGroupId;
  roman: string;
  symbol: string;
  label: string;
  legalBasis: string;
  workScope: string;
  headerBg: string;
  headerText: string;
  tintBg: string;
  accentHex: string;
}

export const G8_COST_GROUPS: G8GroupMeta[] = [
  {
    id: 'land',
    roman: 'I',
    symbol: 'G_BT,TĐC',
    label: 'Chi phí bồi thường, hỗ trợ, tái định cư & đất',
    legalBasis: 'Điều 5 NĐ 10/2021/NĐ-CP & Luật Đất đai 2024',
    workScope: 'Bao gồm: Tiền sử dụng đất / thuê đất, bồi thường GPMB, hỗ trợ di dời tái định cư, san lấp mặt bằng bàn giao, đo đạc trích lục, rà phá bom mìn (nếu gắn bàn giao đất).',
    headerBg: 'bg-indigo-900',
    headerText: 'text-white',
    tintBg: 'bg-indigo-50/60',
    accentHex: '#312e81',
  },
  {
    id: 'construction',
    roman: 'II',
    symbol: 'G_XD',
    label: 'Chi phí xây dựng',
    legalBasis: 'Điều 5 NĐ 10/2021/NĐ-CP & TT 11/2021/TT-BXD',
    workScope: 'Bao gồm: Cọc móng, tường vây, tầng hầm, kết cấu thân, kiến trúc hoàn thiện, xây dựng hạ tầng kỹ thuật nội khu (đường, thoát nước, cảnh quan), nhà tạm phục vụ thi công.',
    headerBg: 'bg-teal-800',
    headerText: 'text-white',
    tintBg: 'bg-teal-50/60',
    accentHex: '#115e59',
  },
  {
    id: 'equipment',
    roman: 'III',
    symbol: 'G_TB',
    label: 'Chi phí thiết bị',
    legalBasis: 'Điều 5 NĐ 10/2021/NĐ-CP & TT 11/2021/TT-BXD',
    workScope: 'Bao gồm: Mua sắm & lắp đặt thiết bị công nghệ, hệ thống MEP (điện, HVAC, cấp thoát nước), thang máy, PCCC tự động, BMS, trạm biến áp, xử lý nước thải, chạy thử liên động.',
    headerBg: 'bg-cyan-800',
    headerText: 'text-white',
    tintBg: 'bg-cyan-50/60',
    accentHex: '#155e75',
  },
  {
    id: 'qlda',
    roman: 'IV',
    symbol: 'G_QLDA',
    label: 'Chi phí quản lý dự án',
    legalBasis: 'Phụ lục VIII TT 12/2021/TT-BXD (Bảng 1.1)',
    workScope: 'Bao gồm: Tổ chức bộ máy QLDA, lương phụ cấp ban QLDA, quản lý hợp đồng, kiểm soát tiến độ/chất lượng/chi phí từ chuẩn bị đến quyết toán bàn giao.',
    headerBg: 'bg-slate-700',
    headerText: 'text-white',
    tintBg: 'bg-slate-100/70',
    accentHex: '#334155',
  },
  {
    id: 'consulting',
    roman: 'V',
    symbol: 'G_TV',
    label: 'Chi phí tư vấn đầu tư xây dựng',
    legalBasis: 'Phụ lục VIII TT 12/2021/TT-BXD (Bảng 2.1–2.22)',
    workScope: 'Bao gồm: Khảo sát địa chất/địa hình, lập BCNCTKT/BCNCKT (FS), thiết kế 2–3 bước (TKKT/BVTC), thẩm tra TK & dự toán, lập ĐTM, lập HSMT/đánh giá HSDT, giám sát thi công, kiểm định.',
    headerBg: 'bg-sky-800',
    headerText: 'text-white',
    tintBg: 'bg-sky-50/60',
    accentHex: '#075985',
  },
  {
    id: 'other',
    roman: 'VI',
    symbol: 'G_K',
    label: 'Chi phí khác',
    legalBasis: 'NĐ 10/2021, TT 50/2022/BTC, TT 10/2020/BTC, TT 27/2023/BTC',
    workScope: 'Bao gồm: Bảo hiểm công trình bắt buộc (TT 50/2022), lệ phí thẩm định DA/TK (TT 27/2023), kiểm toán độc lập & thẩm tra quyết toán (TT 10/2020), rà phá bom mìn, đấu nối hạ tầng, bảo trì ban đầu.',
    headerBg: 'bg-amber-800',
    headerText: 'text-white',
    tintBg: 'bg-amber-50/60',
    accentHex: '#92400e',
  },
];

export const PAYMENT_PLAN_PRESETS: Array<{
  id: string;
  name: string;
  desc: string;
  installments: SalesInstallment[];
}> = [
  {
    id: 'std-70',
    name: 'Chuẩn 30–35–30–5%',
    desc: 'Thu 65% trong TGXD (tuân thủ trần 70%)',
    installments: [
      { id: 'p-1', label: 'Đặt cọc & Ký HĐMB', phase: 'during_exec', pct: 20 },
      { id: 'p-2', label: 'Xong móng / tầng 5', phase: 'during_exec', pct: 15 },
      { id: 'p-3', label: 'Cất nóc công trình', phase: 'during_exec', pct: 30 },
      { id: 'p-4', label: 'Bàn giao nhà', phase: 'handover', pct: 30 },
      { id: 'p-5', label: 'Cấp sổ hồng', phase: 'ops', pct: 5 },
    ],
  },
  {
    id: 'fast-70',
    name: 'Nhanh 50–20–25–5%',
    desc: 'Thu tối đa 70% trước bàn giao (giảm vay NH)',
    installments: [
      { id: 'p-1', label: 'Ký HĐMB / Đặt cọc', phase: 'during_exec', pct: 30 },
      { id: 'p-2', label: 'Xong kết cấu tầng 10', phase: 'during_exec', pct: 20 },
      { id: 'p-3', label: 'Cất nóc & MEP', phase: 'during_exec', pct: 20 },
      { id: 'p-4', label: 'Bàn giao', phase: 'handover', pct: 25 },
      { id: 'p-5', label: 'Cấp sổ', phase: 'ops', pct: 5 },
    ],
  },
  {
    id: 'stretch-50',
    name: 'Giãn tiến độ 20–30–45–5%',
    desc: 'Hỗ trợ người mua, thu 50% trước bàn giao',
    installments: [
      { id: 'p-1', label: 'Đặt cọc & Ký HĐMB', phase: 'during_exec', pct: 20 },
      { id: 'p-2', label: 'Theo tiến độ thi công', phase: 'during_exec', pct: 30 },
      { id: 'p-3', label: 'Bàn giao nhận nhà', phase: 'handover', pct: 45 },
      { id: 'p-4', label: 'Cấp sổ hồng', phase: 'ops', pct: 5 },
    ],
  },
  {
    id: 'handover-heavy',
    name: 'Bàn giao thu lớn 15–15–65–5%',
    desc: 'Phù hợp khách vay ngân hàng hoặc nhà xưởng',
    installments: [
      { id: 'p-1', label: 'Đặt cọc giữ chỗ', phase: 'during_exec', pct: 15 },
      { id: 'p-2', label: 'Ký HĐMB / xong móng', phase: 'during_exec', pct: 15 },
      { id: 'p-3', label: 'Bàn giao công trình', phase: 'handover', pct: 65 },
      { id: 'p-4', label: 'Quyết toán / sổ', phase: 'ops', pct: 5 },
    ],
  },
];

/** Sinh danh mục Hồ sơ Pháp lý Due Diligence động theo Loại công trình × Cấp công trình (luật 2024–2025) */
export function generateLegalChecklist(
  category: ProjectCategory,
  grade: BuildingGrade,
  existing?: LegalChecklistItem[]
): LegalChecklistItem[] {
  const isHighGrade = grade === 'Đặc biệt' || grade === 'Cấp I';
  const appraisalAgency = isHighGrade
    ? 'Cục chuyên môn Bộ Xây dựng'
    : grade === 'Cấp II'
    ? 'Sở Xây dựng'
    : 'Sở Xây dựng / Phòng QLĐT cấp huyện';

  const fireAgency = isHighGrade
    ? 'Cục Cảnh sát PCCC & CNCH (C07)'
    : 'Phòng Cảnh sát PCCC & CNCH Công an tỉnh/TP';

  const items: LegalChecklistItem[] = [
    {
      id: 'ld-inv',
      code: 'PL-01',
      name:
        category === 'industrial'
          ? 'Giấy chứng nhận đăng ký đầu tư (IRC) / Chấp thuận chủ trương ĐT'
          : 'Chấp thuận chủ trương đầu tư & Nhà đầu tư',
      agency: isHighGrade ? 'Thủ tướng CP / UBND tỉnh, TP' : 'UBND tỉnh/TP / Ban QL KCN',
      lawRef: 'Luật Đầu tư 61/2020/QH14 & NĐ 31/2021/NĐ-CP',
      required: true,
      stage: 'prep',
      status: 'done',
      docNumber: 'QĐ 1428/QĐ-UBND',
    },
    {
      id: 'ld-plan',
      code: 'PL-02',
      name:
        category === 'transport' || category === 'infrastructure'
          ? 'Quy hoạch tuyến / Phê duyệt tổng mặt bằng & chỉ giới đường đỏ'
          : 'Phê duyệt Quy hoạch chi tiết tỷ lệ 1/500 (hoặc Tổng MB)',
      agency: 'UBND tỉnh/TP hoặc cấp huyện',
      lawRef: 'Luật QH đô thị & nông thôn 47/2024/QH15; QCVN 01:2021/BXD',
      required: true,
      stage: 'prep',
      status: 'done',
      docNumber: 'QĐ 215/QĐ-QH',
    },
    {
      id: 'ld-land',
      code: 'PL-03',
      name:
        category === 'transport'
          ? 'Phương án bồi thường, GPMB hành lang tuyến & Giao đất'
          : 'Quyết định giao đất / cho thuê đất / chuyển MĐSDĐ & Bảng giá đất',
      agency: 'Sở TN&MT / UBND tỉnh, TP',
      lawRef: 'Luật Đất đai 31/2024/QH15 & NĐ 102/2024/NĐ-CP',
      required: true,
      stage: 'prep',
      status: 'in_progress',
      note: 'Đang xác định nghĩa vụ tài chính tiền sử dụng đất theo bảng giá mới',
    },
    {
      id: 'ld-env',
      code: 'PL-04',
      name:
        isHighGrade || category === 'industrial' || category === 'transport'
          ? 'Quyết định phê duyệt ĐTM & Giấy phép môi trường (GPMT)'
          : 'Đăng ký môi trường / Giấy phép môi trường',
      agency: isHighGrade ? 'Bộ TN&MT' : 'Sở TN&MT / UBND cấp huyện',
      lawRef: 'Luật BVMT 72/2020/QH14; NĐ 08/2022 & NĐ 05/2025/NĐ-CP',
      required: true,
      stage: 'prep',
      status: 'in_progress',
    },
    {
      id: 'ld-pccc',
      code: 'PL-05',
      name:
        grade === 'Cấp IV'
          ? 'Cam kết / Giải pháp an toàn PCCC cơ bản'
          : 'Thẩm định thiết kế về Phòng cháy & Chữa cháy (PCCC)',
      agency: fireAgency,
      lawRef: 'Luật PCCC & CNCH 55/2024/QH15; NĐ 50/2024/NĐ-CP',
      required: grade !== 'Cấp IV',
      stage: 'prep',
      status: 'missing',
      note: 'Cần hoàn thiện hồ sơ TKCS để trình thẩm duyệt PCCC',
    },
    {
      id: 'ld-fs',
      code: 'PL-06',
      name: 'Thẩm định Báo cáo nghiên cứu khả thi (BCNCKT / FS)',
      agency: appraisalAgency,
      lawRef: 'Luật XD 62/2020/QH14 & NĐ 175/2024/NĐ-CP (thay thế NĐ 15/2021)',
      required: true,
      stage: 'prep',
      status: 'in_progress',
    },
    {
      id: 'ld-tk',
      code: 'PL-07',
      name: 'Thẩm định thiết kế triển khai sau TKCS (TKKT / BVTC)',
      agency: `${appraisalAgency} & Chủ đầu tư`,
      lawRef: 'NĐ 175/2024/NĐ-CP (Điều 43–49) & TT 06/2021/TT-BXD',
      required: true,
      stage: 'exec',
      status: 'not_yet',
      note: 'Thực hiện ngay sau khi phê duyệt BCNCKT (FS)',
    },
    {
      id: 'ld-gpxd',
      code: 'PL-08',
      name: 'Giấy phép xây dựng (GPXD) / Thông báo miễn GPXD',
      agency: isHighGrade ? 'Sở Xây dựng' : 'Sở XD / UBND cấp huyện',
      lawRef: 'Luật XD sửa đổi 2020 & NĐ 175/2024/NĐ-CP',
      required: true,
      stage: 'exec',
      status: 'not_yet',
    },
    {
      id: 'ld-ins',
      code: 'PL-09',
      name: 'Bảo hiểm công trình bắt buộc trong thời gian xây dựng',
      agency: 'Doanh nghiệp bảo hiểm',
      lawRef: 'NĐ 67/2023/NĐ-CP & TT 50/2022/TT-BTC',
      required: true,
      stage: 'exec',
      status: 'not_yet',
      note: 'Chi phí đã đưa vào nhóm VI (G_K) trong TMĐT',
    },
  ];

  // Bổ sung theo Cấp công trình
  if (isHighGrade && (category === 'civil' || category === 'transport')) {
    items.push({
      id: 'ld-height',
      code: 'PL-10',
      name: 'Thỏa thuận chấp thuận độ cao tĩnh không công trình',
      agency: 'Cục Tác chiến – Bộ Quốc phòng',
      lawRef: 'NĐ 32/2016/NĐ-CP (quản lý độ cao chướng ngại vật hàng không)',
      required: true,
      stage: 'prep',
      status: 'missing',
      note: 'Bắt buộc cho công trình cao tầng cấp Đặc biệt / Cấp I',
    });
  }

  // Bổ sung đặc thù theo Loại công trình
  if (category === 'civil') {
    items.push(
      {
        id: 'ld-sale',
        code: 'PL-11',
        name: 'Văn bản đủ điều kiện bán nhà ở hình thành trong tương lai',
        agency: 'Sở Xây dựng',
        lawRef: 'Luật KDBĐS 29/2023/QH15 (Điều 24–25) & NĐ 96/2024/NĐ-CP',
        required: true,
        stage: 'sales',
        status: 'not_yet',
        note: 'Yêu cầu xong móng, giải chấp ngân hàng & hoàn thành nghĩa vụ tài chính đất',
      },
      {
        id: 'ld-bank',
        code: 'PL-12',
        name: 'Thư bảo lãnh nghĩa vụ tài chính của Ngân hàng (trước khi ký HĐMB)',
        agency: 'Ngân hàng thương mại đủ ĐK',
        lawRef: 'Luật KDBĐS 29/2023/QH15 (Điều 26)',
        required: true,
        stage: 'sales',
        status: 'not_yet',
      },
      {
        id: 'ld-housing',
        code: 'PL-13',
        name: 'Xác nhận nghĩa vụ nhà ở xã hội / quỹ đất 20% (nếu thuộc diện)',
        agency: 'Sở Xây dựng / UBND tỉnh, TP',
        lawRef: 'Luật Nhà ở 27/2023/QH15 & NĐ 95/2024/NĐ-CP',
        required: true,
        stage: 'prep',
        status: 'missing',
      }
    );
  } else if (category === 'industrial') {
    items.push(
      {
        id: 'ld-iz',
        code: 'PL-11',
        name: 'Hợp đồng thuê lại đất KCN & Thỏa thuận đấu nối XLNT / Điện trung thế',
        agency: 'Ban QL KCN & Chủ đầu tư hạ tầng KCN',
        lawRef: 'NĐ 35/2022/NĐ-CP (quản lý KCN & KKT)',
        required: true,
        stage: 'prep',
        status: 'done',
      },
      {
        id: 'ld-tech',
        code: 'PL-12',
        name: 'Thẩm định công nghệ sản xuất / Giấy phép nhập khẩu dây chuyền (nếu có)',
        agency: 'Sở KH&CN / Bộ KH&CN',
        lawRef: 'Luật Chuyển giao công nghệ 2017 & NĐ 76/2018',
        required: true,
        stage: 'prep',
        status: 'not_yet',
      }
    );
  } else if (category === 'infrastructure') {
    items.push(
      {
        id: 'ld-conn',
        code: 'PL-11',
        name: 'Thỏa thuận đấu nối hạ tầng kỹ thuật (điện, nước, thoát nước, GT)',
        agency: 'Sở GT, Điện lực, Cấp thoát nước',
        lawRef: 'NĐ 175/2024/NĐ-CP & Luật XD',
        required: true,
        stage: 'prep',
        status: 'in_progress',
      },
      {
        id: 'ld-bid',
        code: 'PL-12',
        name: 'Kế hoạch lựa chọn nhà thầu (nếu dự án PPP / vốn công)',
        agency: 'Cơ quan có thẩm quyền phê duyệt',
        lawRef: 'Luật Đấu thầu 22/2023/QH14 & NĐ 24/2024/NĐ-CP',
        required: false,
        stage: 'exec',
        status: 'na',
      }
    );
  } else if (category === 'transport') {
    items.push(
      {
        id: 'ld-traffic',
        code: 'PL-11',
        name: 'Thỏa thuận phương án tổ chức & đảm bảo an toàn giao thông',
        agency: 'Cục Đường bộ VN / Sở GTVT',
        lawRef: 'Luật Đường bộ 35/2024/QH15 & Luật Trật tự ATGT 36/2024/QH15',
        required: true,
        stage: 'exec',
        status: 'not_yet',
      },
      {
        id: 'ld-bid',
        code: 'PL-12',
        name: 'Phê duyệt KH lựa chọn nhà thầu thi công & giám sát',
        agency: 'Người quyết định đầu tư',
        lawRef: 'Luật Đấu thầu 22/2023/QH14 & NĐ 24/2024/NĐ-CP',
        required: true,
        stage: 'exec',
        status: 'not_yet',
      }
    );
  } else if (category === 'agriculture') {
    items.push({
      id: 'ld-water',
      code: 'PL-11',
      name: 'Giấy phép khai thác / sử dụng nước mặt & Đánh giá an toàn đập, hồ',
      agency: 'Sở NN&PTNT / Bộ TN&MT',
      lawRef: 'Luật Tài nguyên nước 28/2023/QH15 & Luật Thủy lợi 2017',
      required: true,
      stage: 'prep',
      status: 'missing',
    });
  }

  // Luôn có mục Nghiệm thu bàn giao cuối dự án
  items.push({
    id: 'ld-acc',
    code: `PL-${String(items.length + 1).padStart(2, '0')}`,
    name: 'Kiểm tra công tác nghiệm thu hoàn thành & Chấp thuận PCCC đưa vào sử dụng',
    agency: `${appraisalAgency} & ${fireAgency}`,
    lawRef: 'NĐ 06/2021/NĐ-CP & NĐ 175/2024/NĐ-CP',
    required: true,
    stage: 'handover',
    status: 'not_yet',
  });

  // Giữ lại số hiệu VB / trạng thái / ghi chú người dùng đã nhập nếu trùng mã ID
  if (existing && existing.length > 0) {
    const byId = new Map(existing.map((e) => [e.id, e]));
    return items.map((item) => {
      const prev = byId.get(item.id);
      if (!prev) return item;
      return {
        ...item,
        status: prev.status,
        docNumber: prev.docNumber ?? item.docNumber,
        note: prev.note ?? item.note,
      };
    });
  }
  return items;
}

export function createDefaultLegalChecklist(preset: 'highrise' | 'townhouse' | 'factory'): LegalChecklistItem[] {
  if (preset === 'factory') return generateLegalChecklist('industrial', 'Cấp II');
  if (preset === 'townhouse') return generateLegalChecklist('infrastructure', 'Cấp III');
  return generateLegalChecklist('civil', 'Cấp I');
}

/** Nội suy trần mật độ xây dựng thuần tối đa theo QCVN 01:2021/BXD (Bảng 2.8) */
export function calcMaxDensityQcvn01(siteAreaM2: number, heightM: number): number {
  const area = Math.max(1000, siteAreaM2);
  const h = Math.max(6, heightM);
  // Mốc diện tích (m2) -> theo độ cao công trình (<=16m, 25m, 34m, >=46m)
  const cols = [3000, 10000, 18000, 35000];
  const table: Array<{ maxH: number; vals: number[] }> = [
    { maxH: 16, vals: [75, 65, 60, 50] },
    { maxH: 25, vals: [60, 52, 48, 42] },
    { maxH: 34, vals: [55, 47, 43, 39] },
    { maxH: 46, vals: [50, 44, 40, 35] },
    { maxH: 999, vals: [45, 40, 38, 32] },
  ];
  const row = table.find((r) => h <= r.maxH) ?? table[table.length - 1];
  if (area <= cols[0]) return row.vals[0];
  if (area >= cols[cols.length - 1]) return row.vals[row.vals.length - 1];
  for (let i = 0; i < cols.length - 1; i++) {
    if (area >= cols[i] && area <= cols[i + 1]) {
      const r = (area - cols[i]) / (cols[i + 1] - cols[i]);
      return Number((row.vals[i] + (row.vals[i + 1] - row.vals[i]) * r).toFixed(1));
    }
  }
  return 40;
}

/** Danh sách vật thể phối cảnh đô thị mặc định xung quanh dự án 3D */
export function getDefaultSceneProps(category: ProjectCategory): ScenePropDef[] {
  if (category === 'industrial') {
    return [
      { id: 'sp-road-1', type: 'road', name: 'Trục đường KCN chính', x: 0, z: 11.5, rotationDeg: 0, scale: 1.5 },
      { id: 'sp-road-2', type: 'road', name: 'Đường nhánh Đông', x: 14, z: 0, rotationDeg: 90, scale: 1.2 },
      { id: 'sp-grass-1', type: 'grass', name: 'Mảng xanh cách ly Nam', x: -13, z: 6, rotationDeg: 0, scale: 1.1 },
      { id: 'sp-tree-1', type: 'tree', name: 'Hàng cây xanh 1', x: -12, z: 8, rotationDeg: 0, scale: 1.1 },
      { id: 'sp-tree-2', type: 'tree', name: 'Hàng cây xanh 2', x: -8, z: 9, rotationDeg: 0, scale: 1.0 },
      { id: 'sp-car-1', type: 'car', name: 'Xe vận tải / ô tô 1', x: -4, z: 11.2, rotationDeg: 0, scale: 1.0, color: '#0284c7' },
      { id: 'sp-car-2', type: 'car', name: 'Xe ô tô 2', x: 6, z: 12.0, rotationDeg: 180, scale: 1.0, color: '#dc2626' },
      { id: 'sp-house-1', type: 'house', name: 'Nhà điều hành lân cận', x: -15.5, z: -5, rotationDeg: 90, scale: 1.2 },
      { id: 'sp-lamp-1', type: 'streetlamp', name: 'Đèn đường 1', x: -6, z: 10, rotationDeg: 0, scale: 1.0 },
      { id: 'sp-lamp-2', type: 'streetlamp', name: 'Đèn đường 2', x: 6, z: 10, rotationDeg: 0, scale: 1.0 },
    ];
  }
  return [
    { id: 'sp-river-1', type: 'river', name: 'Sông / Kênh cảnh quan', x: 0, z: -15.5, rotationDeg: 0, scale: 1.6 },
    { id: 'sp-road-1', type: 'road', name: 'Đại lộ mặt tiền', x: 0, z: 10.8, rotationDeg: 0, scale: 1.5 },
    { id: 'sp-road-2', type: 'road', name: 'Đường nội khu Tây', x: -14.2, z: -1, rotationDeg: 90, scale: 1.2 },
    { id: 'sp-grass-1', type: 'grass', name: 'Công viên ven sông', x: -8, z: -10.5, rotationDeg: 0, scale: 1.25 },
    { id: 'sp-play-1', type: 'playground', name: 'Khu vui chơi & Hồ bơi', x: 7.5, z: -10.0, rotationDeg: 0, scale: 1.1 },
    { id: 'sp-house-1', type: 'house', name: 'Khu dân cư thấp tầng Tây 1', x: -18.5, z: 3, rotationDeg: 0, scale: 1.05 },
    { id: 'sp-house-2', type: 'house', name: 'Khu dân cư thấp tầng Tây 2', x: -18.5, z: -3.5, rotationDeg: 0, scale: 0.95 },
    { id: 'sp-tower-1', type: 'highrise', name: 'Cao ốc lân cận Đông A', x: 18.5, z: -4, rotationDeg: 0, scale: 1.1, color: '#64748b' },
    { id: 'sp-tower-2', type: 'highrise', name: 'Cao ốc lân cận Đông B', x: 19.2, z: 5.5, rotationDeg: 18, scale: 0.92, color: '#475569' },
    { id: 'sp-car-1', type: 'car', name: 'Xe ô tô 1', x: -5, z: 10.4, rotationDeg: 0, scale: 1.0, color: '#e11d48' },
    { id: 'sp-car-2', type: 'car', name: 'Xe ô tô 2', x: 5.5, z: 11.4, rotationDeg: 180, scale: 1.0, color: '#0284c7' },
    { id: 'sp-car-3', type: 'car', name: 'Xe ô tô 3', x: -14.0, z: 4, rotationDeg: 90, scale: 1.0, color: '#f59e0b' },
    { id: 'sp-tree-1', type: 'tree', name: 'Cây xanh ven đường 1', x: -11, z: 9.2, rotationDeg: 0, scale: 1.15 },
    { id: 'sp-tree-2', type: 'tree', name: 'Cây xanh ven đường 2', x: 11, z: 9.2, rotationDeg: 0, scale: 1.05 },
    { id: 'sp-tree-3', type: 'tree', name: 'Cây xanh công viên 3', x: -4.5, z: -9.8, rotationDeg: 0, scale: 1.2 },
    { id: 'sp-lamp-1', type: 'streetlamp', name: 'Đèn đường 1', x: -6, z: 9.4, rotationDeg: 0, scale: 1.0 },
    { id: 'sp-lamp-2', type: 'streetlamp', name: 'Đèn đường 2', x: 6, z: 9.4, rotationDeg: 0, scale: 1.0 },
  ];
}

export interface NormInterpolationDetail {
  rate: number;
  ga: number;
  gb: number;
  na: number;
  nb: number;
}

export function interpolateNormDetail(
  normKey: string,
  category: ProjectCategory,
  costBillion: number,
  customRates?: number[]
): NormInterpolationDetail {
  const curve = TT12_NORMS[normKey];
  if (!curve || costBillion <= 0) return { rate: 0, ga: 0, gb: 0, na: 0, nb: 0 };
  const xs = curve.thresholds;
  const ys =
    customRates && customRates.length === xs.length
      ? customRates
      : curve.ratesByCategory[category] ?? curve.ratesByCategory.civil;

  if (costBillion <= xs[0]) {
    return { rate: ys[0], ga: xs[0], gb: xs[0], na: ys[0], nb: ys[0] };
  }
  if (costBillion >= xs[xs.length - 1]) {
    const last = xs.length - 1;
    return { rate: ys[last], ga: xs[last], gb: xs[last], na: ys[last], nb: ys[last] };
  }

  for (let i = 0; i < xs.length - 1; i++) {
    if (costBillion >= xs[i] && costBillion <= xs[i + 1]) {
      const ratio = (costBillion - xs[i]) / (xs[i + 1] - xs[i]);
      const rate = Number((ys[i] + (ys[i + 1] - ys[i]) * ratio).toFixed(4));
      return { rate, ga: xs[i + 1], gb: xs[i], na: ys[i + 1], nb: ys[i] };
    }
  }
  const last = xs.length - 1;
  return { rate: ys[last], ga: xs[last], gb: xs[last], na: ys[last], nb: ys[last] };
}

export function interpolateNormRate(
  normKey: string,
  category: ProjectCategory,
  costBillion: number,
  customRates?: number[]
): number {
  return interpolateNormDetail(normKey, category, costBillion, customRates).rate;
}

export const COST_METHOD_LABELS: Record<CostCalcMethod, { label: string; short: string; desc: string }> = {
  design_qty: {
    label: 'Khối lượng × Đơn giá (TKCS)',
    short: 'KL × ĐG',
    desc: 'Xác định từ khối lượng thiết kế cơ sở / phương án kiến trúc nhân đơn giá tổng hợp hoặc chi tiết.',
  },
  investment_rate: {
    label: 'Suất vốn đầu tư (QĐ 816/BXD)',
    short: 'Suất vốn',
    desc: 'Quy mô × Suất vốn ĐT Bộ Xây dựng × Hệ số khu vực (K_kv) × Hệ số tiến độ/điều chỉnh.',
  },
  norm_tt12: {
    label: 'Nội suy định mức TT 12/2021',
    short: 'ĐM TT12',
    desc: 'Nội suy tuyến tính định mức % theo quy mô G_XD / G_XD+TB và loại công trình.',
  },
  percent_base: {
    label: 'Tỷ lệ % trên khoản mục cơ sở',
    short: '% cơ sở',
    desc: 'Áp dụng tỷ lệ % trực tiếp lên khoản mục gốc (G_XD, G_TB, G_XD+TB, Đất hoặc Tổng I).',
  },
  similar_project: {
    label: 'Công trình tương tự quy đổi',
    short: 'CT tương tự',
    desc: 'Giá trị công trình tương tự × Hệ số quy mô × Hệ số khu vực × Chỉ số giá trượt về hiện tại.',
  },
  lump_sum: {
    label: 'Tạm tính / Báo giá / Trọn gói',
    short: 'Trọn gói',
    desc: 'Nhập trực tiếp giá trị ước tính, báo giá nhà thầu hoặc hợp đồng dự kiến (tỷ đồng).',
  },
};

export const CURVE_LABELS: Record<DistributionCurve, string> = {
  even: 'Đều',
  ascending: 'Tăng dần',
  descending: 'Giảm dần',
  bell: 'Hình chuông (S-Curve)',
  random: 'Ngẫu nhiên',
  manual: 'Thủ công',
};

export const CAPITAL_COMBO_LABELS: Record<CapitalComboId, { name: string; desc: string }> = {
  OPTIMAL_IDC: {
    name: 'Tối ưu IDC (KH → Tự có → Vay ít nhất)',
    desc: 'Tận dụng tối đa tiền KH không lãi suất, sau đó dùng vốn tự có, chỉ vay phần thực sự thiếu.',
  },
  E_D_C: {
    name: 'Tự có → Vay → KH (E→D→C)',
    desc: 'Dùng vốn tự có trước (đúng thông lệ ngân hàng), tiếp đến vay, cuối cùng mới giải ngân nguồn KH.',
  },
  E_C_D: {
    name: 'Tự có → KH → Vay (E→C→D)',
    desc: 'Chủ đầu tư bỏ vốn tự có giai đoạn đầu, mở bán dùng tiền KH, thiếu mới rút vay ngân hàng.',
  },
  C_E_D: {
    name: 'KH → Tự có → Vay (C→E→D)',
    desc: 'Ưu tiên dùng dòng tiền bán hàng, tiếp theo là vốn tự có, hạn chế vay.',
  },
  C_D_E: {
    name: 'KH → Vay → Tự có (C→D→E)',
    desc: 'Dùng tiền KH trước, sau đó đòn bẩy nợ vay để tiết kiệm vốn chủ sở hữu.',
  },
  D_E_C: {
    name: 'Vay → Tự có → KH (D→E→C)',
    desc: 'Giải ngân vốn vay trước (cần tài sản đảm bảo mạnh), sau đó vốn tự có và nguồn KH.',
  },
  D_C_E: {
    name: 'Vay → KH → Tự có (D→C→E)',
    desc: 'Tối đa hóa đòn bẩy ngân hàng và tiền KH ở giai đoạn đầu.',
  },
  C_ED_PAR: {
    name: 'KH trước → Tự có & Vay song song',
    desc: 'Trừ tiền thu KH trong kỳ trước, phần thiếu giải ngân song song Vốn tự có và Vay theo tỷ lệ.',
  },
  ALL_PAR: {
    name: 'Song song cả 3 nguồn (E ∥ D ∥ C)',
    desc: 'Phân bổ chi phí kỳ đồng thời từ 3 nguồn theo đúng tỷ trọng thiết lập.',
  },
  CUSTOM_MANUAL: {
    name: 'Tự chọn / Tự bơm từng nguồn vốn vào từng kỳ',
    desc: 'Người dùng tự nhập trực tiếp số tiền Vốn tự có, Vốn vay và Tiền KH sử dụng cho từng kỳ.',
  },
};

export const G8_WORK_LISTS: Record<CostGroupId, string[]> = {
  land: [
    'Tiền sử dụng đất / thuê đất một lần theo Luật Đất đai 2024',
    'Chi phí bồi thường đất, nhà ở, tài sản gắn liền trên đất',
    'Hỗ trợ di dời, ổn định đời sống, đào tạo chuyển đổi nghề, tái định cư',
    'Chi phí tổ chức thực hiện bồi thường GPMB (tối đa 2% kinh phí BT)',
    'Đo đạc, trích lục bản đồ địa chính, cắm mốc ranh đất',
    'Chi phí san lấp mặt bằng, phá dỡ công trình cũ & rà phá bom mìn (nếu gắn bàn giao đất)',
  ],
  construction: [
    'Cọc khoan nhồi / cọc ly tâm, tường vây barrette, hệ giằng chống Shoring',
    'Đào đất hố móng, hạ mực nước ngầm, kết cấu móng & tầng hầm',
    'Kết cấu thân bê tông cốt thép (cột, vách, lõi thang, dầm, sàn)',
    'Xây tô tường ngăn, chống thấm, cán nền, ốp lát, trần thạch cao, sơn nước',
    'Mặt dựng nhôm kính (Curtain wall), lan can, cửa gỗ/chống cháy, thiết bị vệ sinh',
    'Hạ tầng kỹ thuật nội khu (đường nội bộ, cấp thoát nước, điện chiếu sáng, cây xanh cảnh quan)',
    'Nhà tạm tại hiện trường để ở và điều hành thi công',
  ],
  equipment: [
    'Hệ thống thang máy chở người, thang hàng & thang chữa cháy',
    'Hệ thống điện động lực, tủ điện MSB/DB, trạm biến áp & máy phát điện dự phòng',
    'Hệ thống điều hòa không khí trung tâm VRV/Chiller & thông gió tăng áp cầu thang',
    'Hệ thống cấp thoát nước sinh hoạt, bơm tăng áp & trạm xử lý nước thải (XLNT)',
    'Hệ thống phòng cháy chữa cháy (PCCC tự động Sprinkler, báo cháy, chữa cháy khí)',
    'Hệ thống điện nhẹ ELV (camera CCTV, kiểm soát ra vào, BMS, viễn thông, âm thanh PA)',
    'Thiết bị công nghệ / dây chuyền sản xuất (đối với công trình công nghiệp)',
  ],
  qlda: [
    'Lương, phụ cấp, bảo hiểm cho nhân sự Ban Quản lý dự án (hoặc thuê Tư vấn QLDA)',
    'Chi phí văn phòng phẩm, đi lại, hội họp, thông tin liên lạc phục vụ QLDA',
    'Tổ chức quản lý chất lượng, an toàn lao động, tiến độ và chi phí hợp đồng',
    'Theo dõi nghiệm thu từng giai đoạn, bàn giao đưa công trình vào sử dụng',
    'Quản lý thanh quyết toán hợp đồng xây dựng và quyết toán vốn đầu tư',
  ],
  consulting: [
    'Khảo sát địa hình, khảo sát địa chất công trình, thí nghiệm mẫu đất',
    'Lập quy hoạch chi tiết tỷ lệ 1/500 & lập Báo cáo đánh giá tác động môi trường (ĐTM)',
    'Lập Báo cáo nghiên cứu tiền khả thi (Pre-FS) & Báo cáo nghiên cứu khả thi (FS)',
    'Thiết kế kỹ thuật (TKKT), Thiết kế bản vẽ thi công (BVTC) & lập dự toán',
    'Thẩm tra thiết kế xây dựng, thẩm tra dự toán (đơn vị tư vấn độc lập)',
    'Lập HSMT, đánh giá HSDT lựa chọn nhà thầu thi công & cung cấp thiết bị',
    'Giám sát thi công xây dựng, giám sát lắp đặt thiết bị & thí nghiệm kiểm định',
    'Tư vấn BIM, tư vấn chứng chỉ xanh (LEED/LOTUS/EDGE), quan trắc lún nghiêng',
  ],
  other: [
    'Bảo hiểm công trình bắt buộc trong thời gian xây dựng (TT 50/2022/TT-BTC)',
    'Lệ phí thẩm định dự án đầu tư, thẩm định thiết kế & dự toán (TT 27/2023/TT-BTC)',
    'Chi phí kiểm toán độc lập báo cáo quyết toán dự án hoàn thành (TT 10/2020/TT-BTC)',
    'Chi phí thẩm tra, phê duyệt quyết toán vốn đầu tư (TT 10/2020/TT-BTC)',
    'Lệ phí thẩm duyệt & nghiệm thu PCCC, phí đấu nối điện/nước/giao thông',
    'Chi phí kiểm tra công tác nghiệm thu của cơ quan chuyên môn, chạy thử liên động',
    'Chi phí bảo vệ an ninh công trường, biển báo an toàn & hoàn trả hạ tầng xung quanh',
  ],
};

export interface InvestmentRateEntry {
  code: string;
  group: string;
  type: string;
  scale: string;
  category: ProjectCategory;
  xdMillion: number;
  tbMillion: number;
  totalMillion: number;
  unit: string;
  region: string;
  kRegionDefault: number;
  legalRef: string;
}

export const INVESTMENT_RATE_TABLE: InvestmentRateEntry[] = [
  { code: 'SV-01.1', group: 'Nhà ở cao tầng', type: 'Chung cư ≤ 7 tầng (không hầm)', scale: '≤ 7 tầng, Cấp III', category: 'civil', xdMillion: 7.85, tbMillion: 1.45, totalMillion: 9.3, unit: 'tr/m² sàn', region: 'Vùng 1 (Toàn quốc gốc)', kRegionDefault: 1.0, legalRef: 'QĐ 816/QĐ-BXD' },
  { code: 'SV-01.2', group: 'Nhà ở cao tầng', type: 'Chung cư 8–15 tầng (1 hầm)', scale: '8–15 tầng, Cấp II', category: 'civil', xdMillion: 9.65, tbMillion: 2.05, totalMillion: 11.7, unit: 'tr/m² sàn', region: 'Vùng 1 (Toàn quốc gốc)', kRegionDefault: 1.0, legalRef: 'QĐ 816/QĐ-BXD' },
  { code: 'SV-01.3', group: 'Nhà ở cao tầng', type: 'Chung cư 16–25 tầng (2 hầm)', scale: '16–25 tầng, Cấp I', category: 'civil', xdMillion: 11.4, tbMillion: 2.65, totalMillion: 14.05, unit: 'tr/m² sàn', region: 'Vùng 1 (HCM/HN ×1.04)', kRegionDefault: 1.04, legalRef: 'QĐ 816/QĐ-BXD' },
  { code: 'SV-01.4', group: 'Nhà ở cao tầng', type: 'Chung cư 26–35 tầng (3 hầm)', scale: '26–35 tầng, Cấp I', category: 'civil', xdMillion: 13.6, tbMillion: 3.15, totalMillion: 16.75, unit: 'tr/m² sàn', region: 'Vùng 1 (HCM/HN ×1.05)', kRegionDefault: 1.05, legalRef: 'QĐ 816/QĐ-BXD' },
  { code: 'SV-01.5', group: 'Nhà ở cao tầng', type: 'Chung cư > 35 tầng (cao cấp)', scale: '> 35 tầng, Cấp Đặc biệt', category: 'civil', xdMillion: 15.8, tbMillion: 3.9, totalMillion: 19.7, unit: 'tr/m² sàn', region: 'Vùng 1 (HCM/HN ×1.06)', kRegionDefault: 1.06, legalRef: 'QĐ 816/QĐ-BXD' },
  { code: 'SV-02.1', group: 'Nhà ở thấp tầng', type: 'Nhà phố liền kề (xây thô hoàn thiện mặt ngoài)', scale: '3–4 tầng, Cấp III', category: 'civil', xdMillion: 6.4, tbMillion: 0.45, totalMillion: 6.85, unit: 'tr/m² sàn', region: 'Toàn quốc', kRegionDefault: 1.0, legalRef: 'QĐ 816/QĐ-BXD' },
  { code: 'SV-02.2', group: 'Nhà ở thấp tầng', type: 'Shophouse / Nhà phố thương mại hoàn thiện', scale: '4–5 tầng, Cấp III', category: 'civil', xdMillion: 8.1, tbMillion: 0.95, totalMillion: 9.05, unit: 'tr/m² sàn', region: 'KĐT loại I–II', kRegionDefault: 1.02, legalRef: 'QĐ 816/QĐ-BXD' },
  { code: 'SV-02.3', group: 'Nhà ở thấp tầng', type: 'Biệt thự đơn lập / song lập cao cấp', scale: '2–3 tầng, Cấp II', category: 'civil', xdMillion: 11.2, tbMillion: 1.85, totalMillion: 13.05, unit: 'tr/m² sàn', region: 'KĐT loại I', kRegionDefault: 1.03, legalRef: 'QĐ 816/QĐ-BXD' },
  { code: 'SV-03.1', group: 'Văn phòng & TMDV', type: 'Tòa nhà văn phòng hạng B (12–20 tầng)', scale: '12–20 tầng, Cấp II', category: 'civil', xdMillion: 12.6, tbMillion: 3.4, totalMillion: 16.0, unit: 'tr/m² sàn', region: 'HCM / HN / ĐN', kRegionDefault: 1.04, legalRef: 'QĐ 816/QĐ-BXD' },
  { code: 'SV-03.2', group: 'Văn phòng & TMDV', type: 'Tòa nhà văn phòng hạng A (20–35 tầng)', scale: '20–35 tầng, Cấp I', category: 'civil', xdMillion: 15.9, tbMillion: 4.85, totalMillion: 20.75, unit: 'tr/m² sàn', region: 'Trung tâm HCM / HN', kRegionDefault: 1.06, legalRef: 'QĐ 816/QĐ-BXD' },
  { code: 'SV-03.3', group: 'Văn phòng & TMDV', type: 'Trung tâm thương mại / Retail Podium', scale: '3–6 tầng, Cấp I–II', category: 'civil', xdMillion: 11.8, tbMillion: 3.55, totalMillion: 15.35, unit: 'tr/m² sàn', region: 'HCM / HN', kRegionDefault: 1.03, legalRef: 'QĐ 816/QĐ-BXD' },
  { code: 'SV-04.1', group: 'Công nghiệp & Kho bãi', type: 'Nhà xưởng thép tiền chế 1 tầng tiêu chuẩn', scale: 'Nhịp 18–24m, Cấp III', category: 'industrial', xdMillion: 4.35, tbMillion: 0.75, totalMillion: 5.1, unit: 'tr/m² sàn', region: 'Bình Dương / Đồng Nai / BN', kRegionDefault: 1.0, legalRef: 'QĐ 816/QĐ-BXD' },
  { code: 'SV-04.2', group: 'Công nghiệp & Kho bãi', type: 'Nhà xưởng cao tầng / Ready-built Factory 2–4 tầng', scale: 'Tải trọng 1–2 tấn/m²', category: 'industrial', xdMillion: 6.9, tbMillion: 1.4, totalMillion: 8.3, unit: 'tr/m² sàn', region: 'KCN trọng điểm', kRegionDefault: 1.02, legalRef: 'QĐ 816/QĐ-BXD' },
  { code: 'SV-04.3', group: 'Công nghiệp & Kho bãi', type: 'Kho lạnh / Logistics tiêu chuẩn quốc tế', scale: 'Cao thông thủy 10–14m', category: 'industrial', xdMillion: 7.4, tbMillion: 2.8, totalMillion: 10.2, unit: 'tr/m² sàn', region: 'Toàn quốc', kRegionDefault: 1.0, legalRef: 'QĐ 816/QĐ-BXD' },
  { code: 'SV-05.1', group: 'Hạ tầng kỹ thuật KĐT', type: 'Hạ tầng KĐT đồng bộ (đường, cấp thoát nước, điện ngầm)', scale: 'KĐT ≥ 10 ha', category: 'infrastructure', xdMillion: 2.15, tbMillion: 0.35, totalMillion: 2.5, unit: 'tr/m² đất', region: 'Toàn quốc', kRegionDefault: 1.0, legalRef: 'QĐ 816/QĐ-BXD' },
  { code: 'SV-05.2', group: 'Hạ tầng kỹ thuật KĐT', type: 'Hạ tầng Khu công nghiệp đồng bộ', scale: 'KCN ≥ 50 ha', category: 'infrastructure', xdMillion: 1.85, tbMillion: 0.42, totalMillion: 2.27, unit: 'tr/m² đất', region: 'Toàn quốc', kRegionDefault: 1.0, legalRef: 'QĐ 816/QĐ-BXD' },
];

export const STRUCTURED_LEGAL_GROUPS: Array<{
  group: string;
  colorClass: string;
  docs: Array<{ code: string; title: string; scope: string; keyProvision: string; status: string }>;
}> = [
  {
    group: '1. Pháp lý Đầu tư & Hoạt động Xây dựng',
    colorClass: 'bg-slate-800 text-white',
    docs: [
      { code: 'Luật 61/2020/QH14', title: 'Luật Đầu tư 2020', scope: 'Chấp thuận chủ trương ĐT', keyProvision: 'Điều 29–33 quy định thẩm quyền chấp thuận chủ trương đầu tư dự án nhà ở, KĐT, KCN.', status: 'Còn hiệu lực' },
      { code: 'NĐ 175/2024/NĐ-CP', title: 'Quản lý hoạt động đầu tư xây dựng', scope: 'Thẩm định BCNCKT / GPXD', keyProvision: 'Thay thế NĐ 15/2021; quy định quy trình lập, thẩm định FS, thiết kế sau TKCS và cấp phép XD.', status: 'Hiệu lực 2025' },
      { code: 'TT 06/2021/TT-BXD', title: 'Phân cấp công trình xây dựng', scope: 'Xác định Cấp I–IV / Đặc biệt', keyProvision: 'Cơ sở phân cấp công trình để tra định mức, thẩm quyền thẩm định và bảo hiểm.', status: 'Còn hiệu lực' },
    ],
  },
  {
    group: '2. Đất đai, Quy hoạch & Kiến trúc',
    colorClass: 'bg-indigo-900 text-white',
    docs: [
      { code: 'Luật 31/2024/QH15', title: 'Luật Đất đai 2024', scope: 'Tiền SD đất & GPMB', keyProvision: 'Bỏ khung giá đất, áp dụng bảng giá đất hàng năm sát thị trường; phương pháp định giá đất mới.', status: 'Hiệu lực 08/2024' },
      { code: 'QCVN 01:2021/BXD', title: 'Quy chuẩn kỹ thuật quốc gia về Quy hoạch XD', scope: 'MĐXD, FAR, khoảng lùi, dân số', keyProvision: 'Quy định trần mật độ xây dựng thuần, hệ số sử dụng đất, diện tích cây xanh & tầng cao.', status: 'Còn hiệu lực' },
      { code: 'QCVN 04:2021/BXD', title: 'Quy chuẩn nhà chung cư', scope: 'Chỗ đậu xe, thông thủy, MEP', keyProvision: 'Tối thiểu 20 m² chỗ đậu xe / 100 m² diện tích sử dụng căn hộ (nhà ở thương mại).', status: 'Còn hiệu lực' },
    ],
  },
  {
    group: '3. Quản lý Chi phí, TMĐT & Định mức Xây dựng',
    colorClass: 'bg-teal-800 text-white',
    docs: [
      { code: 'NĐ 10/2021/NĐ-CP', title: 'Quản lý chi phí đầu tư xây dựng', scope: 'Cơ cấu & 5 PP lập TMĐT', keyProvision: 'Điều 5–6: G_TMĐT = G_BT,TĐC + G_XD + G_TB + G_QLDA + G_TV + G_K + G_DP (DP1 + DP2).', status: 'Còn hiệu lực' },
      { code: 'TT 11/2021/TT-BXD', title: 'Hướng dẫn xác định & quản lý chi phí ĐTXD', scope: 'Công thức DP1 & Trượt giá DP2', keyProvision: 'DP1 tối đa 5% (BCNCKT), 10% (TKKT/BVTC). DP2 tính theo chỉ số giá XD bình quân I_XDctbq và ΔI.', status: 'Còn hiệu lực' },
      { code: 'TT 12/2021/TT-BXD', title: 'Ban hành định mức xây dựng (Phụ lục VIII)', scope: 'Định mức % QLDA & Tư vấn', keyProvision: 'Cơ sở nội suy tuyến tính chi phí QLDA, lập FS, thiết kế, thẩm tra, giám sát, HSMT.', status: 'Còn hiệu lực' },
      { code: 'QĐ 816/QĐ-BXD', title: 'Công bố Suất vốn đầu tư xây dựng công trình', scope: 'Benchmark đơn giá XD & TB', keyProvision: 'Suất vốn đầu tư tham chiếu theo loại hình, số tầng, cấp công trình × hệ số vùng.', status: 'Tham khảo mới nhất' },
    ],
  },
  {
    group: '4. Kinh doanh BĐS, Bảo hiểm, Kiểm toán & Thuế',
    colorClass: 'bg-amber-800 text-white',
    docs: [
      { code: 'Luật 29/2023/QH15', title: 'Luật Kinh doanh Bất động sản 2023', scope: 'Trần thu tiền 70% / 50%', keyProvision: 'Cấm thu quá 70% giá trị HĐMB trước bàn giao (DN nội), 50% (DN FDI); đặt cọc tối đa 5%.', status: 'Hiệu lực 08/2024' },
      { code: 'TT 78/2014/TT-BTC', title: 'Hướng dẫn Thuế TNDN (Điều 17 về BĐS)', scope: 'Tạm nộp 1% & Quyết toán CIT', keyProvision: 'Cho phép tạm nộp 1% trên tiền thu trước theo tiến độ, quyết toán chính thức khi bàn giao nhà.', status: 'Còn hiệu lực' },
      { code: 'TT 50/2022/TT-BTC', title: 'Bảo hiểm bắt buộc trong hoạt động XD', scope: 'Bảo hiểm công trình (G_K)', keyProvision: 'Quy định tỷ lệ phí bảo hiểm công trình trong thời gian xây dựng (gồm mức khấu trừ).', status: 'Còn hiệu lực' },
      { code: 'TT 10/2020/TT-BTC', title: 'Quyết toán dự án hoàn thành', scope: 'Kiểm toán & Thẩm tra QT', keyProvision: 'Điều 20 quy định định mức % chi phí kiểm toán độc lập và thẩm tra phê duyệt quyết toán.', status: 'Còn hiệu lực' },
    ],
  },
];

export function getDefaultPhasesAndBlocks(model: ProjectModel): {
  phases: ConstructionPhaseDef[];
  blocks: BuildingBlockDef[];
} {
  if (model.constructionPhases?.length && model.blocks?.length) {
    return { phases: model.constructionPhases, blocks: model.blocks };
  }
  const land = model.land;
  if (model.category === 'industrial') {
    return {
      phases: [
        { id: 'cp-1', name: 'Giai đoạn 1: Xưởng A & VP', startMonth: 0, durationMonths: 14, color: '#0f766e' },
        { id: 'cp-2', name: 'Giai đoạn 2: Xưởng B & Kho', startMonth: 10, durationMonths: 14, color: '#0284c7' },
      ],
      blocks: [
        { id: 'blk-1', name: 'Nhà xưởng A', phaseId: 'cp-1', startMonth: 0, durationMonths: 14, rotationDeg: 0, shapeType: 'industrial_hall', offsetX: -3.2, offsetZ: -1.5, widthScale: 1, depthScale: 0.9, podiumFloors: 0, floorsAbove: 2, floorsBasement: 0, facadeColor: '#0f766e', linkedProductId: model.products[0]?.id },
        { id: 'blk-2', name: 'Nhà xưởng B', phaseId: 'cp-2', startMonth: 10, durationMonths: 14, rotationDeg: 0, shapeType: 'industrial_hall', offsetX: 3.2, offsetZ: 1.5, widthScale: 0.95, depthScale: 0.85, podiumFloors: 0, floorsAbove: 2, floorsBasement: 0, facadeColor: '#0284c7', linkedProductId: model.products[1]?.id ?? model.products[0]?.id },
      ],
    };
  }
  if (model.category === 'infrastructure' || land.floorsAbove <= 6) {
    return {
      phases: [
        { id: 'cp-1', name: 'GĐ 1: Phân khu Shophouse', startMonth: 0, durationMonths: 16, color: '#b45309' },
        { id: 'cp-2', name: 'GĐ 2: Phân khu Liền kề', startMonth: 8, durationMonths: 18, color: '#0f766e' },
      ],
      blocks: [
        { id: 'blk-1', name: 'Dãy Shophouse A', phaseId: 'cp-1', startMonth: 0, durationMonths: 16, rotationDeg: 0, shapeType: 'rect', offsetX: -3.8, offsetZ: -2.2, widthScale: 0.9, depthScale: 0.5, podiumFloors: 1, floorsAbove: 4, floorsBasement: 0, facadeColor: '#b45309', linkedProductId: model.products[0]?.id },
        { id: 'blk-2', name: 'Dãy Liền kề B', phaseId: 'cp-2', startMonth: 8, durationMonths: 16, rotationDeg: 0, shapeType: 'l_shape', offsetX: 2.2, offsetZ: 0.5, widthScale: 0.85, depthScale: 0.75, podiumFloors: 0, floorsAbove: 4, floorsBasement: 0, facadeColor: '#0f766e', linkedProductId: model.products[1]?.id ?? model.products[0]?.id },
        { id: 'blk-3', name: 'Khu Biệt thự C', phaseId: 'cp-2', startMonth: 12, durationMonths: 18, rotationDeg: 0, shapeType: 'villa_cluster', offsetX: -1.2, offsetZ: 3.0, widthScale: 0.8, depthScale: 0.65, podiumFloors: 0, floorsAbove: 3, floorsBasement: 0, facadeColor: '#334155', linkedProductId: model.products[1]?.id ?? model.products[0]?.id },
      ],
    };
  }
  return {
    phases: [
      { id: 'cp-1', name: 'Giai đoạn 1: Khối đế & Tháp A', startMonth: 0, durationMonths: 24, color: '#0f766e' },
      { id: 'cp-2', name: 'Giai đoạn 2: Tháp B & C', startMonth: 9, durationMonths: 24, color: '#1e3a5f' },
    ],
    blocks: [
      { id: 'blk-1', name: 'Block A (Tháp chính)', phaseId: 'cp-1', startMonth: 0, durationMonths: 24, rotationDeg: 0, shapeType: land.shapeType ?? 'podium_tower', offsetX: -3.1, offsetZ: -0.4, widthScale: 0.85, depthScale: 0.85, podiumFloors: land.podiumFloors ?? 3, floorsAbove: land.floorsAbove, floorsBasement: land.floorsBasement, facadeColor: land.facadeColor || '#0f766e', linkedProductId: model.products[0]?.id },
      { id: 'blk-2', name: 'Block B (Tháp phụ)', phaseId: 'cp-2', startMonth: 9, durationMonths: 22, rotationDeg: 0, shapeType: 'rect', offsetX: 2.9, offsetZ: 0.4, widthScale: 0.78, depthScale: 0.78, podiumFloors: Math.max(1, (land.podiumFloors ?? 3) - 1), floorsAbove: Math.max(8, land.floorsAbove - 3), floorsBasement: land.floorsBasement, facadeColor: '#1e3a5f', linkedProductId: model.products[1]?.id ?? model.products[0]?.id },
    ],
  };
}

export const PROJECT_CATEGORY_LABELS: Record<ProjectCategory, string> = {
  civil: 'Công trình dân dụng',
  industrial: 'Công trình công nghiệp',
  infrastructure: 'Hạ tầng kỹ thuật / KĐT',
  transport: 'Công trình giao thông',
  agriculture: 'Nông nghiệp & PTNT',
};

export function classifyProjectGroup(
  category: ProjectCategory,
  tmdtBillion: number
): 'Quan trọng QG' | 'Nhóm A' | 'Nhóm B' | 'Nhóm C' {
  if (tmdtBillion >= 10000) return 'Quan trọng QG';
  const groupAThreshold: Record<ProjectCategory, number> = {
    civil: 2300,
    industrial: 1500,
    infrastructure: 1500,
    transport: 2300,
    agriculture: 800,
  };
  const groupBThreshold: Record<ProjectCategory, number> = {
    civil: 120,
    industrial: 80,
    infrastructure: 80,
    transport: 120,
    agriculture: 45,
  };
  if (tmdtBillion >= groupAThreshold[category]) return 'Nhóm A';
  if (tmdtBillion >= groupBThreshold[category]) return 'Nhóm B';
  return 'Nhóm C';
}

export interface LegalReferenceItem {
  code: string;
  title: string;
  scope: string;
  keyProvision: string;
}

export const VN_LEGAL_LIBRARY: LegalReferenceItem[] = [
  {
    code: 'NĐ 10/2021/NĐ-CP',
    title: 'Quản lý chi phí đầu tư xây dựng',
    scope: 'Cơ cấu TMĐT (Điều 5)',
    keyProvision: 'G_TMĐT = G_BT,TĐC + G_XD + G_TB + G_QLDA + G_TV + G_K + G_DP (DP1 + DP2). Quy định 5 phương pháp xác định TMĐT (Điều 6).',
  },
  {
    code: 'TT 11/2021/TT-BXD',
    title: 'Hướng dẫn xác định & quản lý chi phí ĐTXD',
    scope: 'Dự phòng phí DP1 & DP2',
    keyProvision: 'DP1 tối đa 5% cho BCNCKT (FS), 10% cho TKKT/BVTC. DP2 tính theo chỉ số giá XD bình quân I_XDctbq và độ lệch ΔI.',
  },
  {
    code: 'TT 12/2021/TT-BXD',
    title: 'Ban hành định mức xây dựng',
    scope: 'Phụ lục VIII (QLDA & Tư vấn)',
    keyProvision: 'Nội suy tuyến tính định mức % theo quy mô chi phí XD+TB (hoặc XD) chưa VAT và loại công trình.',
  },
  {
    code: 'TT 13/2021/TT-BXD',
    title: 'Phương pháp xác định chỉ tiêu KT-KT & đo bóc KL',
    scope: 'Chỉ số giá & Suất vốn ĐT',
    keyProvision: 'Phương pháp tính chỉ số giá xây dựng liên hoàn theo khu vực và loại công trình.',
  },
  {
    code: 'NĐ 175/2024/NĐ-CP',
    title: 'Quản lý hoạt động đầu tư xây dựng (thay thế NĐ 15/2021)',
    scope: 'Phân loại, thẩm định BCNCKT / FS',
    keyProvision: 'Cập nhật quy trình thẩm định Báo cáo nghiên cứu khả thi, thiết kế sau TKCS và cấp phép xây dựng.',
  },
  {
    code: 'Luật 31/2024/QH15',
    title: 'Luật Đất đai 2024',
    scope: 'Chi phí đất & GPMB',
    keyProvision: 'Bỏ khung giá đất, áp dụng bảng giá đất hàng năm sát thị trường.',
  },
  {
    code: 'Luật 29/2023/QH15',
    title: 'Luật Kinh doanh Bất động sản 2023',
    scope: 'Tiến độ thu tiền KH',
    keyProvision: 'Thu tiền mua nhà hình thành trong tương lai trước bàn giao tối đa 70% (DN trong nước) hoặc 50% (DN có vốn nước ngoài).',
  },
  {
    code: 'QĐ 816/QĐ-BXD',
    title: 'Suất vốn đầu tư xây dựng công trình & Giá XD tổng hợp',
    scope: 'Benchmark đơn giá (tham khảo)',
    keyProvision: 'Cung cấp suất vốn tham chiếu theo loại hình, số tầng, cấp công trình (cần nhân hệ số khu vực).',
  },
];

export const UNIT_COST_BENCHMARKS = [
  { type: 'Chung cư 20–25 tầng (2 hầm)', xdRange: '10,5 – 13,2', tbRange: '2,2 – 3,1', totalRange: '12,7 – 16,3', unit: 'triệu đ/m² sàn', region: 'TP.HCM / Hà Nội' },
  { type: 'Chung cư 26–35 tầng (3 hầm)', xdRange: '12,2 – 15,8', tbRange: '2,6 – 3,8', totalRange: '14,8 – 19,6', unit: 'triệu đ/m² sàn', region: 'TP.HCM / Hà Nội' },
  { type: 'Nhà phố liền kề / Shophouse (4 tầng)', xdRange: '6,8 – 9,2', tbRange: '0,6 – 1,2', totalRange: '7,4 – 10,4', unit: 'triệu đ/m² sàn', region: 'KĐT vệ tinh' },
  { type: 'Văn phòng Hạng A (20–30 tầng)', xdRange: '14,5 – 18,5', tbRange: '3,8 – 5,5', totalRange: '18,3 – 24,0', unit: 'triệu đ/m² sàn', region: 'Trung tâm HCM / HN' },
  { type: 'Nhà xưởng tiêu chuẩn KCN (nhịp lớn)', xdRange: '4,2 – 6,1', tbRange: '0,8 – 1,6', totalRange: '5,0 – 7,7', unit: 'triệu đ/m² sàn', region: 'Bình Dương / Bắc Ninh' },
  { type: 'Hạ tầng kỹ thuật KĐT đồng bộ', xdRange: '1,8 – 3,2', tbRange: '0,2 – 0,5', totalRange: '2,0 – 3,7', unit: 'triệu đ/m² đất', region: 'Toàn quốc' },
];

export function createDefaultScenarios(): Record<ScenarioId, ScenarioOverrides> {
  return {
    base: {
      id: 'base',
      name: 'Cơ sở (Base)',
      description: 'Giả định lập FS chuẩn theo đơn giá, tổ hợp vốn và tiến độ kế hoạch.',
      landCostDeltaPct: 0,
      buildCostDeltaPct: 0,
      equipCostDeltaPct: 0,
      softCostDeltaPct: 0,
      prepDelayMonths: 0,
      execDelayMonths: 0,
      salesDelayMonths: 0,
      salePriceDeltaPct: 0,
      absorptionDeltaPct: 0,
      escalationDeltaPct: 0,
      interestRateDeltaPct: 0,
      debtRatioDeltaPct: 0,
    },
    downside: {
      id: 'downside',
      name: 'Thận trọng',
      description: 'Đất +3%, XD +8%, TB +6%, trễ chuẩn bị 2 th + trễ XD 6 th, giá bán -7%, lãi suất +1,5%.',
      landCostDeltaPct: 3,
      buildCostDeltaPct: 8,
      equipCostDeltaPct: 6,
      softCostDeltaPct: 5,
      prepDelayMonths: 2,
      execDelayMonths: 6,
      salesDelayMonths: 3,
      salePriceDeltaPct: -7,
      absorptionDeltaPct: -5,
      escalationDeltaPct: 1.5,
      interestRateDeltaPct: 1.5,
      debtRatioDeltaPct: 5,
    },
    upside: {
      id: 'upside',
      name: 'Lạc quan',
      description: 'Tiết giảm XD -4%, TB -2%, mở bán sớm 2 th, giá bán +8%, lãi suất -1%.',
      landCostDeltaPct: 0,
      buildCostDeltaPct: -4,
      equipCostDeltaPct: -2,
      softCostDeltaPct: 0,
      prepDelayMonths: 0,
      execDelayMonths: 0,
      salesDelayMonths: -2,
      salePriceDeltaPct: 8,
      absorptionDeltaPct: 3,
      escalationDeltaPct: -0.8,
      interestRateDeltaPct: -1,
      debtRatioDeltaPct: -5,
    },
    custom: {
      id: 'custom',
      name: 'Tùy chỉnh',
      description: 'Tự động mô phỏng động khi thay đổi lệch từng nhóm chi phí, tiến độ và vĩ mô.',
      landCostDeltaPct: 0,
      buildCostDeltaPct: 5,
      equipCostDeltaPct: 3,
      softCostDeltaPct: 0,
      prepDelayMonths: 0,
      execDelayMonths: 3,
      salesDelayMonths: 2,
      salePriceDeltaPct: -3,
      absorptionDeltaPct: 0,
      escalationDeltaPct: 0.5,
      interestRateDeltaPct: 1.0,
      debtRatioDeltaPct: 0,
    },
  };
}

export const PROJECT_TEMPLATES: ProjectModel[] = [
  {
    id: 'tpl-highrise-hcm',
    name: 'Khu căn hộ TMDV Riverside Tower',
    location: 'TP. Thủ Đức, TP. Hồ Chí Minh',
    investor: 'Công ty CP Đầu tư Địa ốc Minh Phát',
    category: 'civil',
    grade: 'Cấp I',
    designStep: 'BCNCKT (FS)',
    currencyUnit: 'tỷ đồng',
    startYear: 2026,
    startQuarter: 1,
    legalChecklist: createDefaultLegalChecklist('highrise'),
    land: {
      siteAreaM2: 14500,
      commercialLandAreaM2: 9800,
      greenInfraAreaM2: 2900,
      trafficAreaM2: 1400,
      publicInfraAreaM2: 400,
      landCostMode: 'unit_area',
      landUseFeePerM2: 26,
      compensationPerM2: 8.5,
      resettlementPerM2: 0,
      otherLandCostBillion: 28,
      lumpSumLandBillion: 528.25,
      buildingDensityPct: 38,
      towerDensityPct: 26,
      far: 6.2,
      maxBuildingHeightM: 105,
      setbackM: 6,
      plannedPopulation: 2450,
      floorHeightM: 3.3,
      podiumFloorHeightM: 4.5,
      floorsAbove: 28,
      podiumFloors: 3,
      floorsBasement: 2,
      basementAreaM2: 21000,
      basementUnitCost: 14.5,
      parkingRatioPer100M2: 1.2,
      shapeType: 'twin_tower',
      towerCount: 2,
      podiumCoveragePct: 92,
      towerCoveragePct: 58,
      setbackStepPct: 12,
      rotationDeg: 0,
      facadeColor: '#e2e8f0',
      showGlassCurtain: true,
    },
    products: [
      {
        id: 'p-apt',
        name: 'Căn hộ thương mại (25 tầng tháp)',
        productType: 'apartment',
        allocationPct: 87.3,
        areaM2: 78500,
        sellableRatio: 74,
        avgUnitAreaM2: 72,
        unitBuildCost: 11.4,
        unitEquipmentCost: 2.35,
        unitSalePrice: 64,
        absorptionRate: 98,
        installmentPresetId: 'std-70',
      },
      {
        id: 'p-retail',
        name: 'Khối đế Shophouse / TMDV (3 tầng đế)',
        productType: 'shophouse',
        allocationPct: 12.7,
        areaM2: 11400,
        sellableRatio: 78,
        avgUnitAreaM2: 140,
        unitBuildCost: 12.6,
        unitEquipmentCost: 2.8,
        unitSalePrice: 92,
        absorptionRate: 95,
        installmentPresetId: 'fast-70',
      },
    ],
    phases: [
      { id: 'prep', label: 'Chuẩn bị đầu tư', shortLabel: 'Chuẩn bị', startMonth: 0, durationMonths: 12, color: '#475569' },
      { id: 'exec', label: 'Thực hiện đầu tư XD', shortLabel: 'Thực hiện XD', startMonth: 9, durationMonths: 30, color: '#0f766e' },
      { id: 'handover', label: 'Bàn giao & Quyết toán', shortLabel: 'Bàn giao', startMonth: 36, durationMonths: 6, color: '#d97706' },
      { id: 'ops', label: 'Vận hành & Thu hồi vốn', shortLabel: 'Vận hành', startMonth: 42, durationMonths: 18, color: '#2563eb' },
    ],
    costItems: [
      {
        id: 'c-land',
        code: 'I.1',
        group: 'land',
        name: 'Tiền SD đất, bồi thường GPMB & hỗ trợ TĐC',
        subScope: 'Tính theo đơn giá × diện tích đất hoặc nhập trọn gói ngay tại nhóm I này',
        legalBasis: 'Luật Đất đai 2024 & NĐ 10/2021',
        dataSource: 'user_input',
        vatRate: 0,
        calcMethod: 'design_qty',
        normKey: 'land_total',
        manualBaseValue: 528.25,
        schedule: { phaseId: 'prep', startMonth: 0, durationMonths: 12, linkType: 'FS', lagMonths: 0, curve: 'descending', randomSeed: 11 },
        phaseWeights: { prep: 85, exec: 15, handover: 0, ops: 0 },
      },
      {
        id: 'c-xd',
        code: 'II.1',
        group: 'construction',
        name: 'Xây dựng công trình chính (tầng nổi + tầng hầm)',
        subScope: 'Cọc móng, tường vây, kết cấu BTCT, kiến trúc hoàn thiện & hạ tầng nội khu',
        legalBasis: 'TT 11/2021/TT-BXD & QĐ 816/QĐ-BXD',
        dataSource: 'design_calc',
        vatRate: 10,
        calcMethod: 'design_qty',
        normKey: 'design_product',
        manualBaseValue: 1343.0,
        schedule: { phaseId: 'exec', startMonth: 12, durationMonths: 27, predecessorId: 'c-tv-tk', linkType: 'FS', lagMonths: -1, curve: 'bell', randomSeed: 15 },
        phaseWeights: { prep: 0, exec: 90, handover: 10, ops: 0 },
      },
      {
        id: 'c-tb',
        code: 'III.1',
        group: 'equipment',
        name: 'Thiết bị MEP, thang máy, PCCC tự động & BMS',
        subScope: 'Cung cấp, lắp đặt, thí nghiệm và chạy thử liên động hệ thống cơ điện',
        legalBasis: 'TT 11/2021/TT-BXD',
        dataSource: 'design_calc',
        vatRate: 10,
        calcMethod: 'design_qty',
        normKey: 'equip_product',
        manualBaseValue: 216.4,
        schedule: { phaseId: 'exec', startMonth: 21, durationMonths: 18, predecessorId: 'c-xd', linkType: 'SS', lagMonths: 9, curve: 'ascending', randomSeed: 16 },
        phaseWeights: { prep: 0, exec: 75, handover: 25, ops: 0 },
      },
      {
        id: 'c-qlda',
        code: 'IV.1',
        group: 'qlda',
        name: 'Chi phí quản lý dự án (Ban QLDA)',
        subScope: 'Tự động nội suy theo bảng 1.1 TT 12/2021 trên (G_XD + G_TB)',
        legalBasis: 'TT 12/2021/TT-BXD (Bảng 1.1)',
        dataSource: 'legal_norm',
        vatRate: 10,
        calcMethod: 'norm_tt12',
        normKey: 'qlda',
        manualBaseValue: 15.8,
        schedule: { phaseId: 'exec', startMonth: 3, durationMonths: 39, predecessorId: 'c-tv-fs', linkType: 'SS', lagMonths: 2, curve: 'even', randomSeed: 17 },
        phaseWeights: { prep: 20, exec: 65, handover: 15, ops: 0 },
      },
      {
        id: 'c-tv-ks',
        code: 'V.1',
        group: 'consulting',
        name: 'Khảo sát địa chất & địa hình xây dựng',
        subScope: 'Khoan khảo sát địa chất công trình, đo vẽ bản đồ hiện trạng 1/500',
        legalBasis: 'TT 12/2021/TT-BXD',
        dataSource: 'legal_norm',
        vatRate: 10,
        calcMethod: 'norm_tt12',
        normKey: 'survey_geotech',
        manualBaseValue: 2.8,
        schedule: { phaseId: 'prep', startMonth: 0, durationMonths: 3, linkType: 'SS', lagMonths: 0, curve: 'even', randomSeed: 112 },
        phaseWeights: { prep: 100, exec: 0, handover: 0, ops: 0 },
      },
      {
        id: 'c-tv-fs',
        code: 'V.2',
        group: 'consulting',
        name: 'Lập Báo cáo nghiên cứu khả thi (BCNCKT / FS)',
        subScope: 'Tư vấn lập thuyết minh dự án, thiết kế cơ sở & tổng mức đầu tư',
        legalBasis: 'TT 12/2021/TT-BXD (Bảng 2.2)',
        dataSource: 'legal_norm',
        vatRate: 10,
        calcMethod: 'norm_tt12',
        normKey: 'fs_report',
        manualBaseValue: 4.0,
        schedule: { phaseId: 'prep', startMonth: 0, durationMonths: 6, linkType: 'SS', lagMonths: 0, curve: 'even', randomSeed: 12 },
        phaseWeights: { prep: 100, exec: 0, handover: 0, ops: 0 },
      },
      {
        id: 'c-tv-dtm',
        code: 'V.3',
        group: 'consulting',
        name: 'Lập Báo cáo ĐTM / Giấy phép môi trường',
        subScope: 'Đánh giá tác động môi trường, quan trắc nền & hồ sơ cấp GPMT',
        legalBasis: 'NĐ 08/2022/NĐ-CP & TT 02/2022',
        dataSource: 'legal_norm',
        vatRate: 10,
        calcMethod: 'norm_tt12',
        normKey: 'env_impact',
        manualBaseValue: 0.9,
        schedule: { phaseId: 'prep', startMonth: 2, durationMonths: 5, predecessorId: 'c-tv-ks', linkType: 'SS', lagMonths: 2, curve: 'even', randomSeed: 113 },
        phaseWeights: { prep: 100, exec: 0, handover: 0, ops: 0 },
      },
      {
        id: 'c-tv-tk',
        code: 'V.4',
        group: 'consulting',
        name: 'Thiết kế kỹ thuật & bản vẽ thi công (2 bước)',
        subScope: 'Thiết kế kiến trúc, kết cấu, MEP, PCCC và lập dự toán chi tiết',
        legalBasis: 'TT 12/2021/TT-BXD (Bảng 2.4–2.8)',
        dataSource: 'legal_norm',
        vatRate: 10,
        calcMethod: 'norm_tt12',
        normKey: 'design_2step',
        manualBaseValue: 15.2,
        schedule: { phaseId: 'prep', startMonth: 3, durationMonths: 9, predecessorId: 'c-tv-fs', linkType: 'SS', lagMonths: 3, curve: 'bell', randomSeed: 13 },
        phaseWeights: { prep: 70, exec: 30, handover: 0, ops: 0 },
      },
      {
        id: 'c-tv-tt',
        code: 'V.5',
        group: 'consulting',
        name: 'Thẩm tra thiết kế xây dựng & dự toán',
        subScope: 'Tư vấn độc lập thẩm tra an toàn kết cấu, giải pháp MEP & dự toán',
        legalBasis: 'TT 12/2021/TT-BXD (Bảng 2.15–2.16)',
        dataSource: 'legal_norm',
        vatRate: 10,
        calcMethod: 'norm_tt12',
        normKey: 'design_verify',
        manualBaseValue: 1.4,
        schedule: { phaseId: 'prep', startMonth: 9, durationMonths: 3, predecessorId: 'c-tv-tk', linkType: 'FF', lagMonths: 1, curve: 'even', randomSeed: 14 },
        phaseWeights: { prep: 80, exec: 20, handover: 0, ops: 0 },
      },
      {
        id: 'c-tv-dt',
        code: 'V.6',
        group: 'consulting',
        name: 'Lập HSMT & đánh giá HSDT các gói thầu',
        subScope: 'Đấu thầu gói tổng thầu XD, MEP, thang máy, nội thất',
        legalBasis: 'TT 12/2021/TT-BXD (Bảng 2.17–2.18)',
        dataSource: 'legal_norm',
        vatRate: 10,
        calcMethod: 'norm_tt12',
        normKey: 'bidding',
        manualBaseValue: 1.2,
        schedule: { phaseId: 'prep', startMonth: 9, durationMonths: 6, predecessorId: 'c-tv-tk', linkType: 'SS', lagMonths: 6, curve: 'even', randomSeed: 19 },
        phaseWeights: { prep: 40, exec: 40, handover: 20, ops: 0 },
      },
      {
        id: 'c-tv-gs',
        code: 'V.7',
        group: 'consulting',
        name: 'Giám sát thi công XD & lắp đặt thiết bị',
        subScope: 'Tư vấn giám sát chất lượng, khối lượng, ATLĐ suốt quá trình thi công',
        legalBasis: 'TT 12/2021/TT-BXD (Bảng 2.19)',
        dataSource: 'legal_norm',
        vatRate: 10,
        calcMethod: 'norm_tt12',
        normKey: 'supervision',
        manualBaseValue: 12.1,
        schedule: { phaseId: 'exec', startMonth: 12, durationMonths: 27, predecessorId: 'c-xd', linkType: 'SS', lagMonths: 0, curve: 'even', randomSeed: 18 },
        phaseWeights: { prep: 0, exec: 90, handover: 10, ops: 0 },
      },
      {
        id: 'c-k-bh',
        code: 'VI.1',
        group: 'other',
        name: 'Bảo hiểm công trình bắt buộc trong TGXD',
        subScope: 'Bảo hiểm mọi rủi ro xây dựng (CAR/EAR) theo quy định nhà nước',
        legalBasis: 'NĐ 67/2023/NĐ-CP & TT 50/2022/TT-BTC',
        dataSource: 'legal_norm',
        vatRate: 10,
        calcMethod: 'norm_tt12',
        normKey: 'insurance_work',
        manualBaseValue: 2.2,
        schedule: { phaseId: 'exec', startMonth: 12, durationMonths: 24, predecessorId: 'c-xd', linkType: 'SS', lagMonths: 0, curve: 'descending', randomSeed: 201 },
        phaseWeights: { prep: 20, exec: 80, handover: 0, ops: 0 },
      },
      {
        id: 'c-k-tp',
        code: 'VI.2',
        group: 'other',
        name: 'Lệ phí thẩm định dự án & thiết kế (Cơ quan NN)',
        subScope: 'Lệ phí nộp Sở Xây dựng / Cục QL HĐXD khi thẩm định FS & TKKT',
        legalBasis: 'TT 27/2023/TT-BTC',
        dataSource: 'legal_norm',
        vatRate: 0,
        calcMethod: 'norm_tt12',
        normKey: 'appraisal_fee',
        manualBaseValue: 0.3,
        schedule: { phaseId: 'prep', startMonth: 8, durationMonths: 4, predecessorId: 'c-tv-tt', linkType: 'SS', lagMonths: 0, curve: 'even', randomSeed: 202 },
        phaseWeights: { prep: 100, exec: 0, handover: 0, ops: 0 },
      },
      {
        id: 'c-k-kt',
        code: 'VI.3',
        group: 'other',
        name: 'Chi phí kiểm toán độc lập báo cáo quyết toán',
        subScope: 'Kiểm toán vốn đầu tư hoàn thành khi bàn giao đưa vào sử dụng',
        legalBasis: 'TT 10/2020/TT-BTC (Điều 20)',
        dataSource: 'legal_norm',
        vatRate: 10,
        calcMethod: 'norm_tt12',
        normKey: 'audit_fee',
        manualBaseValue: 2.4,
        schedule: { phaseId: 'handover', startMonth: 38, durationMonths: 6, predecessorId: 'c-xd', linkType: 'FF', lagMonths: 4, curve: 'even', randomSeed: 203 },
        phaseWeights: { prep: 0, exec: 0, handover: 100, ops: 0 },
      },
      {
        id: 'c-k-qt',
        code: 'VI.4',
        group: 'other',
        name: 'Chi phí thẩm tra, phê duyệt quyết toán vốn ĐT',
        subScope: 'Phục vụ quyết toán dự án hoàn thành theo TT 10/2020/TT-BTC',
        legalBasis: 'TT 10/2020/TT-BTC (Điều 20)',
        dataSource: 'legal_norm',
        vatRate: 0,
        calcMethod: 'norm_tt12',
        normKey: 'settlement_verify',
        manualBaseValue: 1.4,
        schedule: { phaseId: 'handover', startMonth: 40, durationMonths: 4, predecessorId: 'c-k-kt', linkType: 'FF', lagMonths: 2, curve: 'even', randomSeed: 204 },
        phaseWeights: { prep: 0, exec: 0, handover: 100, ops: 0 },
      },
      {
        id: 'c-k-khac',
        code: 'VI.5',
        group: 'other',
        name: 'Rà phá bom mìn, đấu nối hạ tầng & chi phí khác',
        subScope: 'Đấu nối điện nước ngoài ranh, nghiệm thu PCCC, cắm mốc & quan trắc',
        legalBasis: 'Điều 5 NĐ 10/2021/NĐ-CP',
        dataSource: 'user_input',
        vatRate: 10,
        calcMethod: 'percent_base',
        percentBaseTarget: 'G_XD_TB',
        percentRate: 1.2,
        manualBaseValue: 18.0,
        schedule: { phaseId: 'exec', startMonth: 9, durationMonths: 30, predecessorId: 'c-tv-tt', linkType: 'SS', lagMonths: 0, curve: 'even', randomSeed: 20 },
        phaseWeights: { prep: 25, exec: 55, handover: 20, ops: 0 },
      },
    ],
    escalation: {
      method: 'avg_index',
      contingencyQtyPct: 5,
      avgAnnualIndexPct: 4.5,
      indexDeltaPct: 0.6,
      yearlyIndicesPct: [3.8, 4.5, 5.2, 4.8, 4.2, 4.0, 3.8, 3.8, 3.5, 3.5],
      groupIndicesPct: { construction: 4.8, equipment: 3.5, qlda: 3.0, consulting: 3.0, other: 3.2 },
      applyToLand: false,
      applyToContingency: true,
    },
    capital: {
      comboId: 'OPTIMAL_IDC',
      equityRatioPct: 35,
      maxDebtRatioPct: 50,
      debtInterestRatePct: 9.8,
      debtTermYears: 5,
      gracePeriodMonths: 18,
      repaymentMethod: 'cash_sweep',
      capitalizeIdc: true,
      usePreSalesForFunding: true,
      preSaleCollectionPctDuringExec: 65,
      preSaleAtHandoverPct: 30,
      salesStartOffsetMonths: 6,
      costOfEquityPct: 14.5,
      pricingMode: 'manual',
      targetNetMarginPct: 22,
      marketBenchmarkPrice: 66,
      lumpSumTargetRevenue: 4400,
      installments: [
        { id: 'i-1', label: 'Đặt cọc & Ký HĐMB', phase: 'during_exec', pct: 20 },
        { id: 'i-2', label: 'Xong phần móng / tầng 5', phase: 'during_exec', pct: 15 },
        { id: 'i-3', label: 'Cất nóc công trình', phase: 'during_exec', pct: 30 },
        { id: 'i-4', label: 'Thông báo bàn giao nhà', phase: 'handover', pct: 30 },
        { id: 'i-5', label: 'Cấp giấy chứng nhận (Sổ hồng)', phase: 'ops', pct: 5 },
      ],
      productPaymentPlans: {
        'p-apt': {
          productId: 'p-apt',
          presetName: 'Chuẩn 30–35–30–5%',
          installments: [
            { id: 'pa-1', label: 'Đặt cọc & HĐMB', phase: 'during_exec', pct: 20 },
            { id: 'pa-2', label: 'Xong móng / tầng 5', phase: 'during_exec', pct: 15 },
            { id: 'pa-3', label: 'Cất nóc', phase: 'during_exec', pct: 30 },
            { id: 'pa-4', label: 'Bàn giao căn hộ', phase: 'handover', pct: 30 },
            { id: 'pa-5', label: 'Cấp sổ hồng', phase: 'ops', pct: 5 },
          ],
        },
        'p-retail': {
          productId: 'p-retail',
          presetName: 'Nhanh 50–20–25–5%',
          installments: [
            { id: 'pr-1', label: 'Ký HĐMB Shophouse', phase: 'during_exec', pct: 30 },
            { id: 'pr-2', label: 'Hoàn thành khối đế', phase: 'during_exec', pct: 40 },
            { id: 'pr-3', label: 'Bàn giao kinh doanh', phase: 'handover', pct: 25 },
            { id: 'pr-4', label: 'Cấp sổ hồng', phase: 'ops', pct: 5 },
          ],
        },
      },
    },
    opex: {
      salesMktMode: 'pct_revenue',
      salesMarketingPct: 3.5,
      salesMarketingLumpSum: 140,
      brokeragePct: 2.0,
      discountPct: 1.0,
      gaMode: 'pct_revenue',
      gaPct: 2.0,
      gaLumpSum: 80,
      warrantyMode: 'pct_tmdt',
      warrantyMaintenancePct: 0.8,
      warrantyLumpSum: 18,
      corporateTaxPct: 20,
      vatOnSalesPct: 10,
    },
    manualPeriodOverrides: {},
    activeScenarioId: 'base',
    scenarios: createDefaultScenarios(),
  },
  {
    id: 'tpl-townhouse-bd',
    name: 'Khu đô thị thấp tầng Green Valley',
    location: 'Thuận An, Bình Dương',
    investor: 'Tập đoàn Nam Việt Land',
    category: 'infrastructure',
    grade: 'Cấp II',
    designStep: 'BCNCKT (FS)',
    currencyUnit: 'tỷ đồng',
    startYear: 2026,
    startQuarter: 2,
    legalChecklist: createDefaultLegalChecklist('townhouse'),
    land: {
      siteAreaM2: 42000,
      commercialLandAreaM2: 26000,
      greenInfraAreaM2: 8400,
      trafficAreaM2: 6200,
      publicInfraAreaM2: 1400,
      landCostMode: 'unit_area',
      landUseFeePerM2: 9.5,
      compensationPerM2: 4.2,
      resettlementPerM2: 0,
      otherLandCostBillion: 22,
      lumpSumLandBillion: 597.4,
      buildingDensityPct: 48,
      towerDensityPct: 48,
      far: 2.1,
      maxBuildingHeightM: 18,
      setbackM: 3,
      plannedPopulation: 1020,
      floorHeightM: 3.6,
      podiumFloorHeightM: 3.9,
      floorsAbove: 4,
      podiumFloors: 1,
      floorsBasement: 0,
      basementAreaM2: 0,
      basementUnitCost: 0,
      parkingRatioPer100M2: 0.8,
      shapeType: 'u_shape',
      towerCount: 4,
      podiumCoveragePct: 80,
      towerCoveragePct: 70,
      setbackStepPct: 0,
      rotationDeg: 0,
      facadeColor: '#fef3c7',
      showGlassCurtain: false,
    },
    products: [
      {
        id: 'p-lk',
        name: 'Nhà phố liền kề (210 căn)',
        productType: 'townhouse',
        allocationPct: 77.8,
        areaM2: 50400,
        sellableRatio: 100,
        avgUnitAreaM2: 240,
        unitBuildCost: 7.4,
        unitEquipmentCost: 0.7,
        unitSalePrice: 27.5,
        absorptionRate: 96,
        installmentPresetId: 'std-70',
      },
      {
        id: 'p-sh',
        name: 'Shophouse trục chính (45 căn)',
        productType: 'shophouse',
        allocationPct: 22.2,
        areaM2: 14400,
        sellableRatio: 100,
        avgUnitAreaM2: 320,
        unitBuildCost: 8.6,
        unitEquipmentCost: 0.9,
        unitSalePrice: 39.0,
        absorptionRate: 94,
        installmentPresetId: 'fast-70',
      },
    ],
    phases: [
      { id: 'prep', label: 'Chuẩn bị đầu tư', shortLabel: 'Chuẩn bị', startMonth: 0, durationMonths: 9, color: '#475569' },
      { id: 'exec', label: 'Thực hiện hạ tầng & xây thô', shortLabel: 'Thực hiện XD', startMonth: 6, durationMonths: 24, color: '#0f766e' },
      { id: 'handover', label: 'Bàn giao & Sổ hồng', shortLabel: 'Bàn giao', startMonth: 27, durationMonths: 6, color: '#d97706' },
      { id: 'ops', label: 'Thu hồi & Tất toán', shortLabel: 'Vận hành', startMonth: 33, durationMonths: 15, color: '#2563eb' },
    ],
    costItems: [
      {
        id: 'c-land',
        code: 'I.1',
        group: 'land',
        name: 'Chi phí đất & giải phóng mặt bằng',
        subScope: 'Tiền SDĐ, bồi thường GPMB và san lấp hạ tầng ngoài ranh',
        legalBasis: 'Luật Đất đai 2024',
        dataSource: 'user_input',
        vatRate: 0,
        calcMethod: 'design_qty',
        normKey: 'land_total',
        manualBaseValue: 597.4,
        schedule: { phaseId: 'prep', startMonth: 0, durationMonths: 9, linkType: 'FS', lagMonths: 0, curve: 'descending', randomSeed: 21 },
        phaseWeights: { prep: 90, exec: 10, handover: 0, ops: 0 },
      },
      {
        id: 'c-xd',
        code: 'II.1',
        group: 'construction',
        name: 'Xây dựng hạ tầng & nhà thô thấp tầng',
        subScope: 'San nền, đường nội khu, thoát nước, xây thô hoàn thiện mặt ngoài',
        legalBasis: 'TT 11/2021/TT-BXD',
        dataSource: 'design_calc',
        vatRate: 10,
        calcMethod: 'design_qty',
        normKey: 'design_product',
        manualBaseValue: 496.8,
        schedule: { phaseId: 'exec', startMonth: 6, durationMonths: 24, predecessorId: 'c-land', linkType: 'SS', lagMonths: 6, curve: 'bell', randomSeed: 22 },
        phaseWeights: { prep: 0, exec: 92, handover: 8, ops: 0 },
      },
      {
        id: 'c-tb',
        code: 'III.1',
        group: 'equipment',
        name: 'Thiết bị hạ tầng, trạm điện & chiếu sáng',
        subScope: 'Trạm biến áp, tủ RMU, đèn đường LED, trạm xử lý nước thải',
        legalBasis: 'TT 11/2021/TT-BXD',
        dataSource: 'design_calc',
        vatRate: 10,
        calcMethod: 'design_qty',
        normKey: 'equip_product',
        manualBaseValue: 48.2,
        schedule: { phaseId: 'exec', startMonth: 15, durationMonths: 15, predecessorId: 'c-xd', linkType: 'SS', lagMonths: 9, curve: 'ascending', randomSeed: 23 },
        phaseWeights: { prep: 0, exec: 80, handover: 20, ops: 0 },
      },
      {
        id: 'c-qlda',
        code: 'IV.1',
        group: 'qlda',
        name: 'Chi phí quản lý dự án',
        subScope: 'Nội suy tự động bảng 1.1 TT 12/2021',
        legalBasis: 'TT 12/2021 (Bảng 1.1)',
        dataSource: 'legal_norm',
        vatRate: 10,
        calcMethod: 'norm_tt12',
        normKey: 'qlda',
        manualBaseValue: 6.2,
        schedule: { phaseId: 'exec', startMonth: 3, durationMonths: 30, linkType: 'SS', lagMonths: 0, curve: 'even', randomSeed: 24 },
        phaseWeights: { prep: 20, exec: 65, handover: 15, ops: 0 },
      },
      {
        id: 'c-tv-tk',
        code: 'V.1',
        group: 'consulting',
        name: 'TV quy hoạch 1/500, FS & thiết kế BVTC',
        subScope: 'Thiết kế hạ tầng, mẫu nhà, thẩm tra TK',
        legalBasis: 'TT 12/2021/TT-BXD',
        dataSource: 'legal_norm',
        vatRate: 10,
        calcMethod: 'norm_tt12',
        normKey: 'design_2step',
        manualBaseValue: 5.5,
        schedule: { phaseId: 'prep', startMonth: 0, durationMonths: 9, linkType: 'SS', lagMonths: 0, curve: 'even', randomSeed: 25 },
        phaseWeights: { prep: 75, exec: 25, handover: 0, ops: 0 },
      },
      {
        id: 'c-tv-gs',
        code: 'V.2',
        group: 'consulting',
        name: 'TV giám sát thi công hạ tầng & nhà',
        subScope: 'Giám sát chất lượng & khối lượng công trường',
        legalBasis: 'TT 12/2021/TT-BXD',
        dataSource: 'legal_norm',
        vatRate: 10,
        calcMethod: 'norm_tt12',
        normKey: 'supervision',
        manualBaseValue: 4.9,
        schedule: { phaseId: 'exec', startMonth: 6, durationMonths: 24, predecessorId: 'c-xd', linkType: 'SS', lagMonths: 0, curve: 'even', randomSeed: 26 },
        phaseWeights: { prep: 0, exec: 90, handover: 10, ops: 0 },
      },
      {
        id: 'c-k-bh',
        code: 'VI.1',
        group: 'other',
        name: 'Bảo hiểm công trình bắt buộc (CAR)',
        subScope: 'Tự động tính theo khung TT 50/2022/TT-BTC',
        legalBasis: 'NĐ 67/2023 & TT 50/2022/TT-BTC',
        dataSource: 'legal_norm',
        vatRate: 10,
        calcMethod: 'norm_tt12',
        normKey: 'insurance_work',
        manualBaseValue: 0.9,
        schedule: { phaseId: 'exec', startMonth: 6, durationMonths: 20, predecessorId: 'c-xd', linkType: 'SS', lagMonths: 0, curve: 'even', randomSeed: 205 },
        phaseWeights: { prep: 0, exec: 100, handover: 0, ops: 0 },
      },
      {
        id: 'c-k-kt',
        code: 'VI.2',
        group: 'other',
        name: 'Kiểm toán & thẩm tra quyết toán vốn',
        subScope: 'Theo Thông tư 10/2020/TT-BTC',
        legalBasis: 'TT 10/2020/TT-BTC',
        dataSource: 'legal_norm',
        vatRate: 10,
        calcMethod: 'norm_tt12',
        normKey: 'audit_fee',
        manualBaseValue: 1.2,
        schedule: { phaseId: 'handover', startMonth: 27, durationMonths: 6, predecessorId: 'c-xd', linkType: 'FF', lagMonths: 3, curve: 'even', randomSeed: 206 },
        phaseWeights: { prep: 0, exec: 0, handover: 100, ops: 0 },
      },
      {
        id: 'c-k',
        code: 'VI.3',
        group: 'other',
        name: 'Chi phí khác (ĐTM, đo đạc, đấu nối, cấp sổ)',
        subScope: 'Các thủ tục hành chính & kết nối ngoài ranh',
        legalBasis: 'NĐ 10/2021/NĐ-CP',
        dataSource: 'user_input',
        vatRate: 10,
        calcMethod: 'lump_sum',
        manualBaseValue: 18.0,
        schedule: { phaseId: 'handover', startMonth: 6, durationMonths: 27, linkType: 'SS', lagMonths: 0, curve: 'even', randomSeed: 27 },
        phaseWeights: { prep: 35, exec: 45, handover: 20, ops: 0 },
      },
    ],
    escalation: {
      method: 'yearly_index',
      contingencyQtyPct: 5,
      avgAnnualIndexPct: 4.2,
      indexDeltaPct: 0.5,
      yearlyIndicesPct: [3.5, 4.2, 4.8, 4.2, 4.0, 3.8, 3.5, 3.5, 3.5, 3.5],
      groupIndicesPct: { construction: 4.5, equipment: 3.5, qlda: 2.8, consulting: 2.8, other: 3.0 },
      applyToLand: false,
      applyToContingency: true,
    },
    capital: {
      comboId: 'C_ED_PAR',
      equityRatioPct: 38,
      maxDebtRatioPct: 45,
      debtInterestRatePct: 9.5,
      debtTermYears: 4,
      gracePeriodMonths: 12,
      repaymentMethod: 'equal_principal',
      capitalizeIdc: true,
      usePreSalesForFunding: true,
      preSaleCollectionPctDuringExec: 60,
      preSaleAtHandoverPct: 35,
      salesStartOffsetMonths: 3,
      costOfEquityPct: 14.0,
      pricingMode: 'manual',
      targetNetMarginPct: 24,
      marketBenchmarkPrice: 31,
      lumpSumTargetRevenue: 1900,
      installments: [
        { id: 'i-1', label: 'Đặt cọc & HĐMB', phase: 'during_exec', pct: 25 },
        { id: 'i-2', label: 'Hoàn thiện hạ tầng & móng', phase: 'during_exec', pct: 35 },
        { id: 'i-3', label: 'Bàn giao nhà', phase: 'handover', pct: 35 },
        { id: 'i-4', label: 'Cấp sổ hồng', phase: 'ops', pct: 5 },
      ],
    },
    opex: {
      salesMktMode: 'pct_revenue',
      salesMarketingPct: 3.0,
      salesMarketingLumpSum: 55,
      brokeragePct: 1.5,
      discountPct: 0.5,
      gaMode: 'pct_revenue',
      gaPct: 2.0,
      gaLumpSum: 36,
      warrantyMode: 'pct_tmdt',
      warrantyMaintenancePct: 0.6,
      warrantyLumpSum: 8,
      corporateTaxPct: 20,
      vatOnSalesPct: 10,
    },
    manualPeriodOverrides: {},
    activeScenarioId: 'base',
    scenarios: createDefaultScenarios(),
  },
  {
    id: 'tpl-factory-bn',
    name: 'Tổ hợp Nhà xưởng & Logistics KCN Yên Phong',
    location: 'Bắc Ninh',
    investor: 'Công ty TNHH Hạ tầng Công nghiệp Bắc Bộ',
    category: 'industrial',
    grade: 'Cấp II',
    designStep: 'BCNCKT (FS)',
    currencyUnit: 'tỷ đồng',
    startYear: 2026,
    startQuarter: 1,
    legalChecklist: createDefaultLegalChecklist('factory'),
    land: {
      siteAreaM2: 65000,
      commercialLandAreaM2: 45000,
      greenInfraAreaM2: 13000,
      trafficAreaM2: 6000,
      publicInfraAreaM2: 1000,
      landCostMode: 'unit_area',
      landUseFeePerM2: 3.8,
      compensationPerM2: 0.5,
      resettlementPerM2: 0,
      otherLandCostBillion: 18,
      lumpSumLandBillion: 297.5,
      buildingDensityPct: 60,
      towerDensityPct: 60,
      far: 0.9,
      maxBuildingHeightM: 22,
      setbackM: 8,
      plannedPopulation: 850,
      floorHeightM: 8.5,
      podiumFloorHeightM: 4.5,
      floorsAbove: 2,
      podiumFloors: 1,
      floorsBasement: 0,
      basementAreaM2: 0,
      basementUnitCost: 0,
      parkingRatioPer100M2: 0.4,
      shapeType: 'industrial_hall',
      towerCount: 2,
      podiumCoveragePct: 90,
      towerCoveragePct: 80,
      setbackStepPct: 0,
      rotationDeg: 0,
      facadeColor: '#cbd5e1',
      showGlassCurtain: false,
    },
    products: [
      {
        id: 'p-fac',
        name: 'Nhà xưởng xây sẵn RBF (kết cấu thép)',
        productType: 'factory',
        allocationPct: 91.1,
        areaM2: 46000,
        sellableRatio: 96,
        avgUnitAreaM2: 4600,
        unitBuildCost: 5.2,
        unitEquipmentCost: 1.25,
        unitSalePrice: 12.8,
        absorptionRate: 95,
        installmentPresetId: 'handover-heavy',
      },
      {
        id: 'p-off',
        name: 'Khối văn phòng điều hành & tiện ích',
        productType: 'officetel',
        allocationPct: 8.9,
        areaM2: 4500,
        sellableRatio: 88,
        avgUnitAreaM2: 1125,
        unitBuildCost: 8.8,
        unitEquipmentCost: 2.1,
        unitSalePrice: 21.0,
        absorptionRate: 90,
        installmentPresetId: 'stretch-50',
      },
    ],
    phases: [
      { id: 'prep', label: 'Chuẩn bị pháp lý & GPXD', shortLabel: 'Chuẩn bị', startMonth: 0, durationMonths: 6, color: '#475569' },
      { id: 'exec', label: 'Thi công kết cấu & MEP', shortLabel: 'Thực hiện XD', startMonth: 6, durationMonths: 15, color: '#0f766e' },
      { id: 'handover', label: 'Nghiệm thu PCCC & Bàn giao', shortLabel: 'Bàn giao', startMonth: 21, durationMonths: 3, color: '#d97706' },
      { id: 'ops', label: 'Khai thác & Chuyển nhượng', shortLabel: 'Vận hành', startMonth: 24, durationMonths: 24, color: '#2563eb' },
    ],
    costItems: [
      {
        id: 'c-land',
        code: 'I.1',
        group: 'land',
        name: 'Chi phí thuê đất KCN 50 năm & san lấp',
        subScope: 'Phí thuê hạ tầng KCN trả tiền 1 lần',
        legalBasis: 'Luật Đất đai 2024',
        dataSource: 'user_input',
        vatRate: 0,
        calcMethod: 'design_qty',
        normKey: 'land_total',
        manualBaseValue: 297.5,
        schedule: { phaseId: 'prep', startMonth: 0, durationMonths: 6, linkType: 'FS', lagMonths: 0, curve: 'even', randomSeed: 31 },
        phaseWeights: { prep: 80, exec: 20, handover: 0, ops: 0 },
      },
      {
        id: 'c-xd',
        code: 'II.1',
        group: 'construction',
        name: 'Xây dựng nhà xưởng thép & hạ tầng nội khu',
        subScope: 'Móng đơn/cọc, nền công nghiệp, khung thép Zamil, vách tôn, đường container',
        legalBasis: 'TT 11/2021/TT-BXD',
        dataSource: 'design_calc',
        vatRate: 10,
        calcMethod: 'design_qty',
        normKey: 'design_product',
        manualBaseValue: 278.8,
        schedule: { phaseId: 'exec', startMonth: 6, durationMonths: 15, predecessorId: 'c-land', linkType: 'FS', lagMonths: 0, curve: 'bell', randomSeed: 32 },
        phaseWeights: { prep: 0, exec: 92, handover: 8, ops: 0 },
      },
      {
        id: 'c-tb',
        code: 'III.1',
        group: 'equipment',
        name: 'Hệ thống điện, trạm biến áp, PCCC tự động',
        subScope: 'Trạm biến áp, Sprinkler, báo cháy tự động, dock leveler',
        legalBasis: 'TT 11/2021/TT-BXD',
        dataSource: 'design_calc',
        vatRate: 10,
        calcMethod: 'design_qty',
        normKey: 'equip_product',
        manualBaseValue: 66.9,
        schedule: { phaseId: 'exec', startMonth: 12, durationMonths: 9, predecessorId: 'c-xd', linkType: 'FF', lagMonths: 0, curve: 'ascending', randomSeed: 33 },
        phaseWeights: { prep: 0, exec: 80, handover: 20, ops: 0 },
      },
      {
        id: 'c-qlda',
        code: 'IV.1',
        group: 'qlda',
        name: 'Chi phí quản lý dự án',
        subScope: 'Nội suy tự động bảng 1.1 TT 12/2021',
        legalBasis: 'TT 12/2021 (Bảng 1.1)',
        dataSource: 'legal_norm',
        vatRate: 10,
        calcMethod: 'norm_tt12',
        normKey: 'qlda',
        manualBaseValue: 5.5,
        schedule: { phaseId: 'exec', startMonth: 2, durationMonths: 22, linkType: 'SS', lagMonths: 0, curve: 'even', randomSeed: 34 },
        phaseWeights: { prep: 20, exec: 65, handover: 15, ops: 0 },
      },
      {
        id: 'c-tv-tk',
        code: 'V.1',
        group: 'consulting',
        name: 'TV thiết kế kỹ thuật & BVTC',
        subScope: 'Thiết kế nhà xưởng, thẩm tra & PCCC',
        legalBasis: 'TT 12/2021/TT-BXD',
        dataSource: 'legal_norm',
        vatRate: 10,
        calcMethod: 'norm_tt12',
        normKey: 'design_2step',
        manualBaseValue: 4.3,
        schedule: { phaseId: 'prep', startMonth: 0, durationMonths: 6, linkType: 'SS', lagMonths: 0, curve: 'even', randomSeed: 35 },
        phaseWeights: { prep: 80, exec: 20, handover: 0, ops: 0 },
      },
      {
        id: 'c-tv-gs',
        code: 'V.2',
        group: 'consulting',
        name: 'TV giám sát thi công & kiểm định',
        subScope: 'Giám sát lắp dựng thép, nền, MEP và PCCC',
        legalBasis: 'TT 12/2021/TT-BXD',
        dataSource: 'legal_norm',
        vatRate: 10,
        calcMethod: 'norm_tt12',
        normKey: 'supervision',
        manualBaseValue: 3.7,
        schedule: { phaseId: 'exec', startMonth: 6, durationMonths: 15, predecessorId: 'c-xd', linkType: 'SS', lagMonths: 0, curve: 'even', randomSeed: 36 },
        phaseWeights: { prep: 0, exec: 90, handover: 10, ops: 0 },
      },
      {
        id: 'c-k-bh',
        code: 'VI.1',
        group: 'other',
        name: 'Bảo hiểm công trình bắt buộc (CAR/EAR)',
        subScope: 'Theo NĐ 67/2023 & TT 50/2022/TT-BTC',
        legalBasis: 'NĐ 67/2023 & TT 50/2022/TT-BTC',
        dataSource: 'legal_norm',
        vatRate: 10,
        calcMethod: 'norm_tt12',
        normKey: 'insurance_work',
        manualBaseValue: 0.7,
        schedule: { phaseId: 'exec', startMonth: 6, durationMonths: 12, predecessorId: 'c-xd', linkType: 'SS', lagMonths: 0, curve: 'even', randomSeed: 207 },
        phaseWeights: { prep: 0, exec: 100, handover: 0, ops: 0 },
      },
      {
        id: 'c-k',
        code: 'VI.2',
        group: 'other',
        name: 'Chi phí khác (ĐTM, đấu nối điện/nước, nghiệm thu)',
        subScope: 'Lệ phí PCCC, cấp phép môi trường & đấu nối KCN',
        legalBasis: 'NĐ 10/2021/NĐ-CP',
        dataSource: 'user_input',
        vatRate: 10,
        calcMethod: 'lump_sum',
        manualBaseValue: 13.5,
        schedule: { phaseId: 'handover', startMonth: 6, durationMonths: 18, linkType: 'SS', lagMonths: 0, curve: 'even', randomSeed: 37 },
        phaseWeights: { prep: 30, exec: 50, handover: 20, ops: 0 },
      },
    ],
    escalation: {
      method: 'by_group',
      contingencyQtyPct: 5,
      avgAnnualIndexPct: 3.8,
      indexDeltaPct: 0.5,
      yearlyIndicesPct: [3.2, 3.8, 4.0, 3.8, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5],
      groupIndicesPct: { construction: 4.2, equipment: 3.1, qlda: 2.5, consulting: 2.5, other: 2.8 },
      applyToLand: false,
      applyToContingency: true,
    },
    capital: {
      comboId: 'E_D_C',
      equityRatioPct: 35,
      maxDebtRatioPct: 55,
      debtInterestRatePct: 8.9,
      debtTermYears: 6,
      gracePeriodMonths: 15,
      repaymentMethod: 'annuity',
      capitalizeIdc: true,
      usePreSalesForFunding: true,
      preSaleCollectionPctDuringExec: 40,
      preSaleAtHandoverPct: 50,
      salesStartOffsetMonths: 6,
      costOfEquityPct: 13.0,
      pricingMode: 'manual',
      targetNetMarginPct: 18,
      marketBenchmarkPrice: 13.5,
      lumpSumTargetRevenue: 650,
      installments: [
        { id: 'i-1', label: 'Đặt cọc thuê/mua xưởng', phase: 'during_exec', pct: 20 },
        { id: 'i-2', label: 'Xong kết cấu thép', phase: 'during_exec', pct: 20 },
        { id: 'i-3', label: 'Nghiệm thu PCCC & Bàn giao', phase: 'handover', pct: 50 },
        { id: 'i-4', label: 'Quyết toán hợp đồng', phase: 'ops', pct: 10 },
      ],
    },
    opex: {
      salesMktMode: 'pct_revenue',
      salesMarketingPct: 2.0,
      salesMarketingLumpSum: 14,
      brokeragePct: 1.0,
      discountPct: 0.0,
      gaMode: 'pct_revenue',
      gaPct: 1.8,
      gaLumpSum: 12,
      warrantyMode: 'pct_tmdt',
      warrantyMaintenancePct: 0.5,
      warrantyLumpSum: 4,
      corporateTaxPct: 20,
      vatOnSalesPct: 10,
    },
    manualPeriodOverrides: {},
    activeScenarioId: 'base',
    scenarios: createDefaultScenarios(),
  },
];
