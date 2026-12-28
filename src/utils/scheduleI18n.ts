import type { ScheduleLang, ScheduleTaskStatus, TaskRiskLevel } from '../types/schedule';

export interface ScheduleI18n {
  // Common
  timelineAxis: string;
  day: string;
  week: string;
  month: string;
  quarter: string;
  year: string;
  unit: string;
  billion: string;
  million: string;
  close: string;
  apply: string;
  cancel: string;
  none: string;
  all: string;

  // Section titles
  sec00Title: string;
  sec00Sub: string;
  sec01Title: string;
  sec01Sub: string;
  sec02Title: string;
  sec02Sub: string;
  sec03Title: string;
  sec03Sub: string;
  sec04Title: string;
  sec04Sub: string;
  sec05Title: string;
  sec05Sub: string;

  // Timeline config
  projectStart: string;
  dataDate: string;
  workingCalendar: string;
  cal5: string;
  cal6: string;
  cal7: string;
  baselineRange: string;
  actualRange: string;
  holidays: string;
  addHoliday: string;
  resetWbs: string;

  // Gantt toolbar & toggles
  addTask: string;
  addMilestone: string;
  lockBaseline: string;
  activeBaseline: string;
  colBasic: string;
  colCpm: string;
  colControl: string;
  toggleName: string;
  toggleStart: string;
  toggleFinish: string;
  togglePct: string;
  toggleBaseline: string;
  toggleActual: string;
  toggleForecast: string;
  toggleFloat: string;
  toggleArrows: string;
  toggleDataDate: string;
  critical: string;
  nonCritical: string;
  cycleDetected: string;
  clickArrowHint: string;

  // WBS columns
  wbs: string;
  taskName: string;
  durDays: string;
  remDays: string;
  pctComplete: string;
  predecessors: string;
  responsible: string;
  status: string;
  risk: string;
  alert: string;
  remarks: string;
  planStart: string;
  planFinish: string;
  actualStart: string;
  actualFinish: string;
  forecastStart: string;
  forecastFinish: string;
  varianceBl: string;
  delayRootCause: string;
  predecessorEditorTitle: string;
  linkEditorTitle: string;
  deleteLink: string;
  addLink: string;
  invalidPredSyntax: string;

  // Status labels
  statuses: Record<ScheduleTaskStatus, string>;
  risks: Record<TaskRiskLevel, string>;

  // B2 Cost Control & Reconciliation
  approvedBudget: string;
  revisedBudget: string;
  committedCost: string;
  actualAccrual: string;
  actualPayment: string;
  forecastAtCompletion: string;
  remainingCost: string;
  varianceApproved: string;
  varianceRevised: string;
  settlementStatus: string;
  settlementPending: string;
  settlementInProgress: string;
  settlementSettled: string;
  reconciliationTitle: string;
  reconciliationExplain: string;
  allocatedBaseLabel: string;
  gdp1Label: string;
  gdp2Label: string;
  prelimTmdtLabel: string;
  idcLabel: string;
  fullTmdtLabel: string;
  diffCheckLabel: string;
  customTermsBadge: string;
  editItemTermsTitle: string;
  paymentTermsGroupTitle: string;
  advancePct: string;
  billingCycle: string;
  paymentLag: string;
  retentionPct: string;
  retentionRelease: string;
  settlementLag: string;

  // S-Curve
  periodicMode: string;
  cumulativeMode: string;
  bothMode: string;
  plannedAccrual: string;
  plannedPayment: string;
  forecastAccrual: string;
  forecastPayment: string;

  // B3 Impact & Mapping
  impactTitle: string;
  impactConfirm: string;
  impactProtected: string;
  mappingTitle: string;
  linkedBlocks: string;
  linkedCosts: string;
  linkedTasks: string;

  // B4 Dashboard
  filterTime: string;
  filterWbs: string;
  filterBlock: string;
  filterCostGroup: string;
  alertsTitle: string;
  noAlerts: string;
  clickToTrace: string;
  progressPlannedVsActual: string;
  criticalAndDelayed: string;
}

export const SCHEDULE_I18N: Record<ScheduleLang, ScheduleI18n> = {
  vi: {
    timelineAxis: 'Trục thời gian chung:',
    day: 'Ngày',
    week: 'Tuần',
    month: 'Tháng',
    quarter: 'Quý',
    year: 'Năm',
    unit: 'Đơn vị:',
    billion: 'Tỷ đ',
    million: 'Triệu đ',
    close: 'Đóng',
    apply: 'Áp dụng thay đổi',
    cancel: 'Hủy',
    none: '—',
    all: 'Tất cả',

    sec00Title: 'Project Control Dashboard (Tổng hợp kiểm soát dự án)',
    sec00Sub: 'Theo dõi Tiến độ KH/TT, Critical Path, 5 tầng chi phí, EAC/ETC và Cảnh báo truy vết đến từng Task / CostItem / Block',
    sec01Title: 'Project Timeline Configuration',
    sec01Sub: 'Nguồn thời gian duy nhất cho Master Schedule, Gantt, S-Curve, Accrual & Payment',
    sec02Title: 'Master Schedule — WBS & Gantt (CPM Thực)',
    sec02Sub: 'Multi-Baseline BL00/BL01 · Ngày/Tuần/Tháng/Quý/Năm · Sửa Predecessor trực tiếp & trên mũi tên · Chẩn đoán trễ tự động',
    sec03Title: 'Project Cash Flow & S-Curve (Kế hoạch / Thực tế / Dự báo)',
    sec03Sub: 'Biểu đồ theo kỳ & lũy kế · Phân biệt rõ Accrual vs Payment (Actual & Forecast)',
    sec04Title: 'Cost Allocation — 5 tầng kiểm soát & Điều khoản riêng từng gói',
    sec04Sub: 'Đối chiếu cầu nối TMĐT chính xác (G_DP1 + G_DP2 + IDC) · Không suy diễn số liệu giả',
    sec05Title: 'Cross-Module Dependency Mapping (Block 3D ↔ CostItem ↔ WBS Task)',
    sec05Sub: 'Liên kết 2 chiều theo mã định danh thống nhất · Highlight chéo giữa Gantt, Chi phí và Khối 3D',

    projectStart: 'Ngày bắt đầu dự án',
    dataDate: 'Data Date (Ngày chốt)',
    workingCalendar: 'Lịch làm việc',
    cal5: '5 ngày/tuần (T2–T6)',
    cal6: '6 ngày/tuần (T2–T7)',
    cal7: '7 ngày/tuần (Liên tục)',
    baselineRange: 'Baseline đang chọn',
    actualRange: 'Actual Start / Finish',
    holidays: 'Ngày nghỉ lễ',
    addHoliday: 'Thêm',
    resetWbs: 'Khởi tạo lại WBS chuẩn',

    addTask: 'Công việc',
    addMilestone: 'Milestone',
    lockBaseline: 'Chốt Baseline mới',
    activeBaseline: 'Baseline:',
    colBasic: 'Cơ bản',
    colCpm: 'CPM (ES/EF/LS/LF/Float)',
    colControl: 'Quản trị & Dự báo',
    toggleName: 'Tên',
    toggleStart: 'Start',
    toggleFinish: 'Finish',
    togglePct: '% HT',
    toggleBaseline: 'Baseline',
    toggleActual: 'Actual',
    toggleForecast: 'Forecast',
    toggleFloat: 'Float',
    toggleArrows: 'Mũi tên',
    toggleDataDate: 'Data Date',
    critical: 'Găng',
    nonCritical: 'Không găng',
    cycleDetected: 'Phát hiện vòng lặp phụ thuộc (Cycle)',
    clickArrowHint: 'Mẹo: nhấp trực tiếp vào mũi tên trên Gantt để sửa FS/SS/FF/SF và Lag/Lead.',

    wbs: 'WBS',
    taskName: 'Tên công việc / Milestone',
    durDays: 'Ngày LV',
    remDays: 'Còn lại',
    pctComplete: '% HT',
    predecessors: 'Predecessor (FS/SS/FF/SF)',
    responsible: 'Phụ trách',
    status: 'Trạng thái',
    risk: 'Rủi ro',
    alert: 'Cảnh báo',
    remarks: 'Ghi chú',
    planStart: 'KH BĐ',
    planFinish: 'KH KT',
    actualStart: 'TT BĐ',
    actualFinish: 'TT KT',
    forecastStart: 'DB BĐ',
    forecastFinish: 'DB KT',
    varianceBl: 'Lệch BL',
    delayRootCause: 'Nguyên nhân trễ & cảnh báo',
    predecessorEditorTitle: 'Quản lý Predecessor & Lag/Lead',
    linkEditorTitle: 'Sửa trực tiếp liên kết trên Gantt',
    deleteLink: 'Xóa liên kết',
    addLink: 'Thêm liên kết',
    invalidPredSyntax: 'Cú pháp chưa hợp lệ (vd: 1.1FS+5, 2.3SS-2)',

    statuses: {
      not_started: 'Chưa bắt đầu',
      in_progress: 'Đang thực hiện',
      completed: 'Hoàn thành',
      delayed: 'Chậm tiến độ',
      on_hold: 'Tạm dừng',
    },
    risks: {
      low: 'Thấp',
      medium: 'Trung bình',
      high: 'Cao',
      critical: 'Nghiêm trọng',
    },

    approvedBudget: 'NS duyệt (Approved)',
    revisedBudget: 'NS điều chỉnh (Revised)',
    committedCost: 'Đã cam kết (Committed)',
    actualAccrual: 'Accrual thực tế',
    actualPayment: 'Thanh toán thực tế',
    forecastAtCompletion: 'Dự báo HT (FAC/EAC)',
    remainingCost: 'Còn lại (ETC)',
    varianceApproved: 'Chênh vs Duyệt',
    varianceRevised: 'Chênh vs ĐC',
    settlementStatus: 'Quyết toán',
    settlementPending: 'Chưa QT',
    settlementInProgress: 'Đang QT',
    settlementSettled: 'Đã QT',
    reconciliationTitle: 'Cầu nối đối chiếu TMĐT (Reconciliation Bridge — Zero Fake Data)',
    reconciliationExplain:
      'Khoản chênh lệch giữa tổng phân bổ (CostItems) và TMĐT không phải sai số làm tròn hay dữ liệu bị mất: bảng phân bổ lấy đúng các khoản mục có VAT (subtotalBeforeContingencyWithVat), trong khi Dự phòng khối lượng (G_DP1), Dự phòng trượt giá (G_DP2) và Lãi vay XD (IDC) được quản lý tách biệt ở mô hình FS.',
    allocatedBaseLabel: '∑ CostItems nguồn (baseWithVat)',
    gdp1Label: '+ G_DP1 (Dự phòng khối lượng)',
    gdp2Label: '+ G_DP2 (Dự phòng trượt giá)',
    prelimTmdtLabel: '= TMĐT sơ bộ chưa IDC (prelimTmdtWithVat)',
    idcLabel: '+ Lãi vay trong thời gian XD (IDC)',
    fullTmdtLabel: '= TMĐT đầy đủ (fullTmdt)',
    diffCheckLabel: 'Sai lệch đối chiếu',
    customTermsBadge: 'Riêng',
    editItemTermsTitle: 'Cấu hình riêng gói thầu / khoản mục',
    paymentTermsGroupTitle: 'Điều khoản thanh toán mặc định / theo nhóm',
    advancePct: 'Tạm ứng (%)',
    billingCycle: 'Chu kỳ NT (th)',
    paymentLag: 'Độ trễ TT (ngày)',
    retentionPct: 'Giữ lại BH (%)',
    retentionRelease: 'Giải tỏa BH (th)',
    settlementLag: 'Quyết toán sau HT (th)',

    periodicMode: 'Phát sinh kỳ',
    cumulativeMode: 'Lũy kế S-Curve',
    bothMode: 'Kết hợp',
    plannedAccrual: 'Accrual KH',
    plannedPayment: 'Payment KH',
    forecastAccrual: 'Accrual DB',
    forecastPayment: 'Payment DB',

    impactTitle: 'Phân tích tác động trước khi áp dụng (Impact Analysis)',
    impactConfirm: 'Xác nhận áp dụng',
    impactProtected: 'Cam kết bảo toàn: Không tự sửa Baseline đã khóa (BLxx), số liệu Actual hay đơn giá QTO đã xác nhận.',
    mappingTitle: 'Bảng ánh xạ phụ thuộc chéo',
    linkedBlocks: 'Block 3D liên kết',
    linkedCosts: 'CostItem liên kết',
    linkedTasks: 'WBS Task liên kết',

    filterTime: 'Khoảng kỳ:',
    filterWbs: 'Nhóm WBS:',
    filterBlock: 'Block 3D:',
    filterCostGroup: 'Nhóm chi phí:',
    alertsTitle: 'Cảnh báo & Rủi ro cần xử lý',
    noAlerts: 'Không có cảnh báo nào theo bộ lọc hiện tại.',
    clickToTrace: 'Nhấp để truy vết',
    progressPlannedVsActual: 'Tiến độ KH / TT',
    criticalAndDelayed: 'Đường găng / Trễ hạn',
  },

  en: {
    timelineAxis: 'Shared Timeline:',
    day: 'Day',
    week: 'Week',
    month: 'Month',
    quarter: 'Quarter',
    year: 'Year',
    unit: 'Unit:',
    billion: 'B VND',
    million: 'M VND',
    close: 'Close',
    apply: 'Apply Changes',
    cancel: 'Cancel',
    none: '—',
    all: 'All',

    sec00Title: 'Project Control Dashboard',
    sec00Sub: 'Planned vs Actual Progress, Critical Path, 5-Tier Cost Control, EAC/ETC & Traceable Alerts',
    sec01Title: 'Project Timeline Configuration',
    sec01Sub: 'Single source of time for Master Schedule, Gantt, S-Curve, Accrual & Payment',
    sec02Title: 'Master Schedule — WBS & Gantt (True CPM)',
    sec02Sub: 'Multi-Baseline BL00/BL01 · Day/Week/Month/Quarter/Year · Inline & Arrow Link Editing · Delay Diagnostics',
    sec03Title: 'Project Cash Flow & S-Curve (Plan / Actual / Forecast)',
    sec03Sub: 'Periodic & Cumulative curves · Separate Accrual vs Payment (Actual & Forecast)',
    sec04Title: 'Cost Allocation — 5-Tier Control & Per-Item Payment Terms',
    sec04Sub: 'Exact TMĐT Reconciliation Bridge (G_DP1 + G_DP2 + IDC) · Zero synthetic data',
    sec05Title: 'Cross-Module Dependency Mapping (3D Block ↔ CostItem ↔ WBS Task)',
    sec05Sub: 'Bidirectional shared-ID highlighting across Gantt, Cost items & 3D Blocks',

    projectStart: 'Project Start Date',
    dataDate: 'Data Date (Cutoff)',
    workingCalendar: 'Working Calendar',
    cal5: '5 days/week (Mon–Fri)',
    cal6: '6 days/week (Mon–Sat)',
    cal7: '7 days/week (Continuous)',
    baselineRange: 'Active Baseline',
    actualRange: 'Actual Start / Finish',
    holidays: 'Holidays',
    addHoliday: 'Add',
    resetWbs: 'Reset Standard WBS',

    addTask: 'Task',
    addMilestone: 'Milestone',
    lockBaseline: 'Lock New Baseline',
    activeBaseline: 'Baseline:',
    colBasic: 'Basic',
    colCpm: 'CPM (ES/EF/LS/LF/Float)',
    colControl: 'Control & Forecast',
    toggleName: 'Name',
    toggleStart: 'Start',
    toggleFinish: 'Finish',
    togglePct: '% Done',
    toggleBaseline: 'Baseline',
    toggleActual: 'Actual',
    toggleForecast: 'Forecast',
    toggleFloat: 'Float',
    toggleArrows: 'Arrows',
    toggleDataDate: 'Data Date',
    critical: 'Critical',
    nonCritical: 'Non-Critical',
    cycleDetected: 'Dependency cycle detected',
    clickArrowHint: 'Tip: click any dependency arrow on Gantt to edit FS/SS/FF/SF and Lag/Lead.',

    wbs: 'WBS',
    taskName: 'Task / Milestone Name',
    durDays: 'Dur (d)',
    remDays: 'Rem (d)',
    pctComplete: '% Done',
    predecessors: 'Predecessors (FS/SS/FF/SF)',
    responsible: 'Owner',
    status: 'Status',
    risk: 'Risk',
    alert: 'Alert',
    remarks: 'Remarks',
    planStart: 'Plan S',
    planFinish: 'Plan F',
    actualStart: 'Act S',
    actualFinish: 'Act F',
    forecastStart: 'Fcst S',
    forecastFinish: 'Fcst F',
    varianceBl: 'BL Var',
    delayRootCause: 'Delay Root Cause & Alerts',
    predecessorEditorTitle: 'Predecessors & Lag/Lead Editor',
    linkEditorTitle: 'Edit Gantt Dependency Link',
    deleteLink: 'Delete Link',
    addLink: 'Add Link',
    invalidPredSyntax: 'Invalid syntax (e.g. 1.1FS+5, 2.3SS-2)',

    statuses: {
      not_started: 'Not Started',
      in_progress: 'In Progress',
      completed: 'Completed',
      delayed: 'Delayed',
      on_hold: 'On Hold',
    },
    risks: {
      low: 'Low',
      medium: 'Medium',
      high: 'High',
      critical: 'Critical',
    },

    approvedBudget: 'Approved Budget',
    revisedBudget: 'Revised Budget',
    committedCost: 'Committed Cost',
    actualAccrual: 'Actual Accrual',
    actualPayment: 'Actual Payment',
    forecastAtCompletion: 'FAC / EAC',
    remainingCost: 'ETC (Remaining)',
    varianceApproved: 'Var vs Approved',
    varianceRevised: 'Var vs Revised',
    settlementStatus: 'Settlement',
    settlementPending: 'Pending',
    settlementInProgress: 'In Progress',
    settlementSettled: 'Settled',
    reconciliationTitle: 'TMĐT Reconciliation Bridge (Zero Fake Data)',
    reconciliationExplain:
      'The difference between allocated CostItems and total TMĐT is NOT missing data or rounding error: allocation distributes VAT-inclusive CostItems (subtotalBeforeContingencyWithVat), while Quantity Contingency (G_DP1), Escalation Contingency (G_DP2), and IDC remain tracked separately in the FS model.',
    allocatedBaseLabel: '∑ Source CostItems (baseWithVat)',
    gdp1Label: '+ G_DP1 (Quantity Contingency)',
    gdp2Label: '+ G_DP2 (Escalation Contingency)',
    prelimTmdtLabel: '= Preliminary TMĐT ex-IDC (prelimTmdtWithVat)',
    idcLabel: '+ Interest During Construction (IDC)',
    fullTmdtLabel: '= Full TMĐT (fullTmdt)',
    diffCheckLabel: 'Check Diff',
    customTermsBadge: 'Custom',
    editItemTermsTitle: 'Per-Item / Package Terms & Control',
    paymentTermsGroupTitle: 'Default / Group Payment Terms',
    advancePct: 'Advance (%)',
    billingCycle: 'Billing Cycle (mo)',
    paymentLag: 'Payment Lag (d)',
    retentionPct: 'Retention (%)',
    retentionRelease: 'Retention Release (mo)',
    settlementLag: 'Settlement Lag (mo)',

    periodicMode: 'Periodic',
    cumulativeMode: 'Cumulative S-Curve',
    bothMode: 'Combined',
    plannedAccrual: 'Plan Accrual',
    plannedPayment: 'Plan Payment',
    forecastAccrual: 'Fcst Accrual',
    forecastPayment: 'Fcst Payment',

    impactTitle: 'Impact Analysis Preview',
    impactConfirm: 'Confirm & Apply',
    impactProtected: 'Protected: Locked baselines (BLxx), actual records, and confirmed QTO unit prices are never auto-modified.',
    mappingTitle: 'Cross-Module Dependency Map',
    linkedBlocks: 'Linked 3D Blocks',
    linkedCosts: 'Linked CostItems',
    linkedTasks: 'Linked WBS Tasks',

    filterTime: 'Period:',
    filterWbs: 'WBS Group:',
    filterBlock: '3D Block:',
    filterCostGroup: 'Cost Group:',
    alertsTitle: 'Active Risks & Alerts',
    noAlerts: 'No alerts match the active filters.',
    clickToTrace: 'Click to trace',
    progressPlannedVsActual: 'Plan / Actual %',
    criticalAndDelayed: 'Critical / Delayed',
  },
};
