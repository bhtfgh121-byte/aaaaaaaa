import type {
  CostItem,
  FsCostCategory,
  InternalCostCategory,
  LegalCostCategory,
  MethodOriginTag,
  RegulationFrameworkId,
  RegulationProfile,
} from '../types/fs';

export const METHOD_ORIGIN_META: Record<
  MethodOriginTag,
  { label: string; shortLabel: string; badgeClass: string; description: string }
> = {
  legal_regulation: {
    label: 'Quy định pháp luật QL chi phí ĐTXD',
    shortLabel: 'Pháp lý ĐTXD',
    badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-300',
    description: 'Cấu trúc, phương pháp xác định và định mức viện dẫn từ Luật/Nghị định/Thông tư Nhà nước.',
  },
  internal_fs: {
    label: 'Phương pháp lập FS nội bộ CĐT',
    shortLabel: 'Nội bộ CĐT',
    badgeClass: 'bg-teal-100 text-teal-800 border-teal-300',
    description: 'Quy tắc phân tích, phân loại quản trị, giả định đơn giá/thị trường nội bộ của chủ đầu tư (không phải quy định bắt buộc).',
  },
  cashflow_model: {
    label: 'Mô hình dự báo dòng tiền & tài chính',
    shortLabel: 'Dòng tiền FS',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
    description: 'Phương pháp quy đổi thời điểm phát sinh chi phí, thu tiền, vốn vay, thuế và chiết khấu NPV/IRR.',
  },
};

export const LEGAL_COST_LABELS: Record<LegalCostCategory, { code: string; name: string; color: string }> = {
  G_BT_TDC: { code: 'G_BT,TĐC', name: 'Bồi thường, hỗ trợ, tái định cư & đất', color: '#312e81' },
  G_XD: { code: 'G_XD', name: 'Chi phí xây dựng', color: '#0f766e' },
  G_TB: { code: 'G_TB', name: 'Chi phí thiết bị', color: '#0369a1' },
  G_QLDA: { code: 'G_QLDA', name: 'Chi phí quản lý dự án', color: '#475569' },
  G_TV: { code: 'G_TV', name: 'Chi phí tư vấn ĐTXD', color: '#6d28d9' },
  G_K: { code: 'G_K', name: 'Chi phí khác', color: '#b45309' },
  G_DP1: { code: 'G_DP1', name: 'Dự phòng khối lượng phát sinh', color: '#be123c' },
  G_DP2: { code: 'G_DP2', name: 'Dự phòng trượt giá', color: '#9f1239' },
};

export const INTERNAL_COST_LABELS: Record<InternalCostCategory, { code: string; name: string; inTmdtDefault: boolean }> = {
  INT_LAND: { code: 'INT-01', name: 'Đất đai & GPMB', inTmdtDefault: true },
  INT_LEGAL: { code: 'INT-02', name: 'Pháp lý & thủ tục dự án', inTmdtDefault: true },
  INT_DESIGN: { code: 'INT-03', name: 'Quy hoạch & Thiết kế', inTmdtDefault: true },
  INT_CONSTRUCTION: { code: 'INT-04', name: 'Thi công xây lắp', inTmdtDefault: true },
  INT_EQUIPMENT: { code: 'INT-05', name: 'Thiết bị & hệ thống MEP/TB', inTmdtDefault: true },
  INT_PM: { code: 'INT-06', name: 'Quản lý dự án (PMO)', inTmdtDefault: true },
  INT_CONSULTING: { code: 'INT-07', name: 'Tư vấn khác (GS, thẩm tra, ĐTM)', inTmdtDefault: true },
  INT_OTHER: { code: 'INT-08', name: 'Bảo hiểm, kiểm định & chi phí khác', inTmdtDefault: true },
  INT_CONTINGENCY: { code: 'INT-09', name: 'Dự phòng (DP1 + DP2)', inTmdtDefault: true },
  INT_SALES_MKT: { code: 'INT-10', name: 'Bán hàng & Tiếp thị (ngoài TMĐT XD)', inTmdtDefault: false },
  INT_FINANCE: { code: 'INT-11', name: 'Chi phí tài chính / Lãi vay (IDC)', inTmdtDefault: false },
};

export const FS_COST_LABELS: Record<FsCostCategory, { code: string; name: string; note: string }> = {
  FS_CAPEX_LAND: { code: 'CAPEX-LAND', name: 'Capex Đất & GPMB', note: 'Tính vào TMĐT trước IDC' },
  FS_CAPEX_HARD: { code: 'CAPEX-HARD', name: 'Capex Chi phí cứng (XD + TB)', note: 'Tính vào TMĐT trước IDC' },
  FS_CAPEX_SOFT: { code: 'CAPEX-SOFT', name: 'Capex Chi phí mềm (QLDA + TV + Khác)', note: 'Tính vào TMĐT trước IDC' },
  FS_CAPEX_CONTINGENCY: { code: 'CAPEX-CONT', name: 'Capex Dự phòng (DP1 + DP2)', note: 'Tính vào TMĐT trước IDC' },
  FS_CAPEX_IDC: { code: 'CAPEX-IDC', name: 'Lãi vay vốn hóa trong TGXD (IDC)', note: 'Tính riêng ở Financial Model' },
  FS_OPEX_SGA: { code: 'OPEX-SGA', name: 'Chi phí BH, MKT, G&A, Bảo hành', note: 'Không cộng vào TMĐT XD (tránh trùng lặp)' },
  FS_NON_TMDT_EXCLUDED: { code: 'EXCLUDED', name: 'Khoản mục loại trừ khỏi TMĐT', note: 'Theo dõi riêng, không cộng tổng' },
};

/** 6 khái niệm tài chính bắt buộc tách biệt trong toàn hệ thống */
export const SIX_FINANCIAL_CONCEPTS: Array<{
  id: string;
  title: string;
  definition: string;
  stageOwner: string;
  status: string;
}> = [
  {
    id: 'investment_cost',
    title: '1. Chi phí đầu tư (TMĐT)',
    definition: 'Tổng ngân sách vốn đầu tư toàn dự án theo 3 hệ thống phân loại (Pháp luật / Nội bộ / FS).',
    stageOwner: '03. Cost Estimation',
    status: 'Đang nâng cấp (GĐ 1)',
  },
  {
    id: 'work_value',
    title: '2. Giá trị công việc thực hiện',
    definition: 'Khối lượng hoàn thành nhân đơn giá theo tiến độ thi công thực tế/kế hoạch (accrual).',
    stageOwner: '05. Cost & Cash Flow',
    status: 'Giữ nguyên chờ GĐ 3',
  },
  {
    id: 'accounting_cogs',
    title: '3. Giá vốn kế toán (COGS)',
    definition: 'Chi phí đầu tư kết chuyển vào kết quả kinh doanh tương ứng phần sản phẩm đã bàn giao ghi nhận doanh thu.',
    stageOwner: '07. Financial Model',
    status: 'Giữ nguyên công thức cũ',
  },
  {
    id: 'cash_payment',
    title: '4. Dòng tiền thanh toán',
    definition: 'Tiền thực chi cho nhà thầu/cơ quan NN theo tạm ứng, nghiệm thu, độ trễ thanh toán và giữ lại bảo hành.',
    stageOwner: '05. Cost & Cash Flow',
    status: 'Giữ nguyên chờ GĐ 3',
  },
  {
    id: 'recognized_revenue',
    title: '5. Doanh thu ghi nhận',
    definition: 'Doanh thu kế toán ghi nhận theo điều kiện bàn giao sản phẩm cho khách hàng.',
    stageOwner: '06. Sales & Collection',
    status: 'Giữ nguyên công thức cũ',
  },
  {
    id: 'customer_cash_in',
    title: '6. Dòng tiền thu từ khách hàng',
    definition: 'Tiền thực thu theo tiến độ đặt cọc, ký HĐMB, các đợt thanh toán và nhận bàn giao.',
    stageOwner: '06. Sales & Collection',
    status: 'Giữ nguyên công thức cũ',
  },
];

export const REGULATION_PROFILES: Record<RegulationFrameworkId, RegulationProfile> = {
  vn_2026: {
    id: 'vn_2026',
    name: 'Khung pháp lý Xây dựng 2026 (Hiệu lực từ 01/07/2026)',
    effectiveDate: '2026-07-01',
    scopeDescription:
      'Áp dụng cho các dự án đầu tư xây dựng mới thẩm định/phê duyệt từ ngày 01/07/2026 trở đi theo hệ thống Luật Xây dựng 2025.',
    transitionMode: 'new_project',
    transitionNote:
      'Dự án đã phê duyệt trước 01/07/2026 cần kiểm tra quy định chuyển tiếp trong Luật XD 135/2025/QH15 và NĐ 206/2026/NĐ-CP.',
    normDataWarning:
      'Lưu ý minh bạch: Các bảng tỷ lệ định mức % nội suy hiện có trong module Bảng tra (vnLegalNorms.ts) vẫn là dữ liệu tham chiếu gốc TT 12/2021/TT-BXD. Khi lập hồ sơ chính thức theo TT 36/2026/TT-BXD, vui lòng kiểm tra và hiệu chỉnh tỷ lệ định mức theo phụ lục mới ban hành.',
    documents: [
      {
        code: 'Luật 135/2025/QH15',
        title: 'Luật Xây dựng (2025)',
        agency: 'Quốc hội',
        issuedDate: '2025',
        effectiveDate: '2026-07-01',
        replaces: 'Luật XD 50/2014 & 62/2020',
        scope: 'Đạo luật gốc về hoạt động đầu tư xây dựng, phân cấp thẩm định & cấp phép.',
        status: 'effective',
      },
      {
        code: 'NĐ 206/2026/NĐ-CP',
        title: 'Quy định chi tiết về quản lý chi phí đầu tư xây dựng',
        agency: 'Chính phủ',
        issuedDate: '2026-06-15',
        effectiveDate: '2026-07-01',
        replaces: 'NĐ 10/2021/NĐ-CP',
        scope: 'Cơ cấu TMĐT, phương pháp xác định, thẩm định, phê duyệt & quản lý chi phí ĐTXD.',
        status: 'effective',
      },
      {
        code: 'TT 36/2026/TT-BXD',
        title: 'Hướng dẫn xác định và quản lý chi phí đầu tư xây dựng',
        agency: 'Bộ Xây dựng',
        issuedDate: '2026-06-26',
        effectiveDate: '2026-07-01',
        replaces: 'TT 11/2021/TT-BXD',
        amendedBy: 'Đính chính tại QĐ 1538/QĐ-BXD (28/08/2026)',
        scope: 'Hướng dẫn chi phí chung, nhà tạm, dự phòng, lập dự toán, giá ca máy/thiết bị.',
        status: 'effective',
      },
      {
        code: 'QĐ 1041/QĐ-BXD',
        title: 'Hướng dẫn xác định khối lượng công trình xây dựng',
        agency: 'Bộ Xây dựng',
        issuedDate: '2026-06-26',
        effectiveDate: '2026-07-01',
        scope: 'Chuẩn hóa đo bóc khối lượng từ hồ sơ thiết kế, tiêu chuẩn và khai thác dữ liệu BIM.',
        status: 'effective',
      },
      {
        code: 'Luật Đất đai 31/2024/QH15',
        title: 'Luật Đất đai (2024)',
        agency: 'Quốc hội',
        issuedDate: '2024-01-18',
        effectiveDate: '2024-08-01',
        scope: 'Tiền sử dụng đất, bồi thường GPMB, tái định cư, giá đất thị trường.',
        status: 'effective',
      },
      {
        code: 'QCVN 01:2021/BXD & QCVN 04:2021/BXD',
        title: 'Quy chuẩn Quy hoạch XD & Nhà chung cư',
        agency: 'Bộ Xây dựng',
        issuedDate: '2021',
        effectiveDate: '2021',
        scope: 'Tham chiếu kiểm tra chéo MĐXD, cây xanh, đỗ xe, cao độ, khoảng lùi.',
        status: 'reference',
      },
    ],
    updatedAt: '2026-12-26',
  },
  vn_2021_transitional: {
    id: 'vn_2021_transitional',
    name: 'Khung chuyển tiếp 2021–2024 (NĐ 10/2021 & TT 11-12/2021)',
    effectiveDate: '2021-02-09',
    scopeDescription:
      'Dành cho dự án chuyển tiếp đã lập/phê duyệt trước ngày 01/07/2026 hoặc cần đối chiếu lại số liệu lịch sử.',
    transitionMode: 'transitional',
    transitionNote:
      'Vui lòng lưu hồ sơ chuyển tiếp chứng minh đủ điều kiện áp dụng bộ văn bản cũ theo điều khoản chuyển tiếp của NĐ 206/2026/NĐ-CP.',
    documents: [
      {
        code: 'NĐ 10/2021/NĐ-CP',
        title: 'Quản lý chi phí đầu tư xây dựng (chuyển tiếp)',
        agency: 'Chính phủ',
        issuedDate: '2021-02-09',
        effectiveDate: '2021-02-09',
        scope: 'Cơ cấu TMĐT và phương pháp lập tổng mức đầu tư giai đoạn 2021–06/2026.',
        status: 'transitional',
      },
      {
        code: 'TT 11/2021/TT-BXD',
        title: 'Hướng dẫn xác định & quản lý chi phí ĐTXD',
        agency: 'Bộ Xây dựng',
        issuedDate: '2021-08-31',
        effectiveDate: '2021-10-15',
        scope: 'Công thức DP1, DP2 trượt giá theo chỉ số giá bình quân.',
        status: 'transitional',
      },
      {
        code: 'TT 12/2021/TT-BXD',
        title: 'Ban hành định mức xây dựng (Phụ lục VIII)',
        agency: 'Bộ Xây dựng',
        issuedDate: '2021-08-31',
        effectiveDate: '2021-10-15',
        scope: 'Bảng nội suy % chi phí QLDA & tư vấn ĐTXD.',
        status: 'transitional',
      },
      {
        code: 'QĐ 816/QĐ-BXD',
        title: 'Công bố Suất vốn đầu tư tham khảo',
        agency: 'Bộ Xây dựng',
        issuedDate: '2024',
        effectiveDate: '2024',
        scope: 'Tham chiếu suất vốn đầu tư XD và thiết bị theo loại công trình.',
        status: 'reference',
      },
      {
        code: 'NĐ 175/2024/NĐ-CP',
        title: 'Quản lý dự án đầu tư xây dựng',
        agency: 'Chính phủ',
        issuedDate: '2024-12-30',
        effectiveDate: '2024-12-30',
        scope: 'Phân nhóm dự án, phân loại, cấp công trình.',
        status: 'transitional',
      },
    ],
    updatedAt: '2026-12-26',
  },
  internal_custom: {
    id: 'internal_custom',
    name: 'Khung giả định nội bộ CĐT (Tùy chỉnh)',
    effectiveDate: '2026-12-26',
    scopeDescription:
      'Dùng cho nghiên cứu tiền khả thi nội bộ (Pre-FS), thẩm định M&A hoặc kịch bản quản trị riêng của doanh nghiệp.',
    transitionMode: 'internal_only',
    transitionNote: 'Mọi tỷ lệ, đơn giá và phân loại là giả định nội bộ, không dùng thay thế hồ sơ thẩm định cơ quan NN.',
    documents: [],
    updatedAt: '2026-12-26',
  },
};

/** Default 1-1 taxonomy mapping from legacy CostItem fields — zero double-counting */
export function inferTaxonomiesFromCostItem(item: CostItem): {
  legalCategory: LegalCostCategory;
  internalCategory: InternalCostCategory;
  fsCategory: FsCostCategory;
  methodOrigin: MethodOriginTag;
  includeInTmdt: boolean;
} {
  const lower = `${item.name} ${item.subScope ?? ''}`.toLowerCase();

  let legalCategory: LegalCostCategory = 'G_K';
  let internalCategory: InternalCostCategory = 'INT_OTHER';
  let fsCategory: FsCostCategory = 'FS_CAPEX_SOFT';

  switch (item.group) {
    case 'land':
      legalCategory = 'G_BT_TDC';
      internalCategory = 'INT_LAND';
      fsCategory = 'FS_CAPEX_LAND';
      break;
    case 'construction':
      legalCategory = 'G_XD';
      internalCategory = 'INT_CONSTRUCTION';
      fsCategory = 'FS_CAPEX_HARD';
      break;
    case 'equipment':
      legalCategory = 'G_TB';
      internalCategory = 'INT_EQUIPMENT';
      fsCategory = 'FS_CAPEX_HARD';
      break;
    case 'qlda':
      legalCategory = 'G_QLDA';
      internalCategory = 'INT_PM';
      fsCategory = 'FS_CAPEX_SOFT';
      break;
    case 'consulting':
      legalCategory = 'G_TV';
      if (lower.includes('thiết kế') || lower.includes('quy hoạch') || lower.includes('bvtc') || lower.includes('tkkt')) {
        internalCategory = 'INT_DESIGN';
      } else if (lower.includes('pháp lý') || lower.includes('chủ trương') || lower.includes('đtm') || lower.includes('môi trường')) {
        internalCategory = 'INT_LEGAL';
      } else {
        internalCategory = 'INT_CONSULTING';
      }
      fsCategory = 'FS_CAPEX_SOFT';
      break;
    case 'other':
      legalCategory = 'G_K';
      if (lower.includes('pháp lý') || lower.includes('lệ phí') || lower.includes('thẩm định')) {
        internalCategory = 'INT_LEGAL';
      } else {
        internalCategory = 'INT_OTHER';
      }
      fsCategory = 'FS_CAPEX_SOFT';
      break;
  }

  const methodOrigin: MethodOriginTag =
    item.calcMethod === 'norm_tt12'
      ? 'legal_regulation'
      : item.calcMethod === 'design_qty'
      ? 'internal_fs'
      : item.dataSource === 'legal_norm'
      ? 'legal_regulation'
      : 'internal_fs';

  return {
    legalCategory: item.legalCategory ?? legalCategory,
    internalCategory: item.internalCategory ?? internalCategory,
    fsCategory: item.fsCategory ?? fsCategory,
    methodOrigin: item.methodOrigin ?? methodOrigin,
    includeInTmdt: item.includeInTmdt !== undefined ? item.includeInTmdt : true,
  };
}
