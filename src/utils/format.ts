export function fmtBillion(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return value.toLocaleString('vi-VN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function fmtNumber(value: number | null | undefined, decimals = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return value.toLocaleString('vi-VN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function fmtPct(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${value.toLocaleString('vi-VN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}%`;
}

export type CurrencyDisplayUnit = 'vnd' | 'million' | 'billion';

export function fmtMoney(
  billionVal: number | null | undefined,
  unit: CurrencyDisplayUnit,
  decimals?: number
): string {
  if (billionVal === null || billionVal === undefined || !Number.isFinite(billionVal)) return '—';
  if (unit === 'vnd') {
    const vnd = Math.round(billionVal * 1_000_000_000);
    return vnd.toLocaleString('vi-VN');
  }
  if (unit === 'million') {
    const mil = billionVal * 1000;
    const dec = decimals ?? 0;
    return mil.toLocaleString('vi-VN', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  }
  const dec = decimals ?? 2;
  return billionVal.toLocaleString('vi-VN', { minimumFractionDigits: dec, maximumFractionDigits: dec });
}

export function unitLabel(unit: CurrencyDisplayUnit): string {
  if (unit === 'vnd') return 'đồng';
  if (unit === 'million') return 'triệu đồng';
  return 'tỷ đồng';
}

export function fmtShortBillion(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const abs = Math.abs(value);
  if (abs >= 1000) {
    return `${(value / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 2 })}k`;
  }
  return value.toLocaleString('vi-VN', { maximumFractionDigits: 0 });
}

export function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escapeCell = (cell: string | number) => {
    const str = String(cell ?? '');
    if (str.includes('"') || str.includes(',') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent =
    '\uFEFF' +
    [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
