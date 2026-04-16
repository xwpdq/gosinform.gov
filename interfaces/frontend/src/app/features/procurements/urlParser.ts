import type { ProcurementSearchFilters } from './types';

function parseOptionalFloat(value: string | null): number | null {
  if (!value || value.trim() === '') {
    return null;
  }

  const parsed = Number(value.replace(',', '.'));
  if (!Number.isFinite(parsed)) {
    return null;
  }
  return parsed;
}

function parseOptionalDate(value: string | null): string | null {
  if (!value || value.trim() === '') {
    return null;
  }

  const trimmed = value.trim();
  if (!/^\d{2}\.\d{2}\.\d{4}$/.test(trimmed)) {
    return null;
  }

  return trimmed;
}

export function parseZakupkiQuery(rawUrl: string): { inn: string; filters: ProcurementSearchFilters } {
  const parsed = new URL(rawUrl);
  const params = parsed.searchParams;

  const recordsPerPageRaw = params.get('recordsPerPage') || '_10';
  const recordsPerPage = Number(recordsPerPageRaw.replace('_', ''));

  const inn = params.get('searchString')?.trim() ?? '';

  return {
    inn,
    filters: {
      laws: {
        fz44: params.get('fz44') === 'on',
        fz223: params.get('fz223') === 'on',
        pp_rf_615: params.get('ppRf615') === 'on',
      },
      price_from: parseOptionalFloat(params.get('priceFromGeneral')),
      price_to: parseOptionalFloat(params.get('priceToGeneral')),
      currency_id: Number(params.get('currencyIdGeneral') || '-1'),
      publish_date_from: parseOptionalDate(params.get('publishDateFrom')),
      publish_date_to: parseOptionalDate(params.get('publishDateTo')),
      appl_submission_close_date_from: parseOptionalDate(params.get('applSubmissionCloseDateFrom')),
      appl_submission_close_date_to: parseOptionalDate(params.get('applSubmissionCloseDateTo')),
      sort_by: params.get('sortBy') || 'UPDATE_DATE',
      sort_direction_desc: (params.get('sortDirection') || 'false') !== 'true',
      search_filter: params.get('search-filter') || 'Дата размещения',
      records_per_page: Number.isFinite(recordsPerPage) && recordsPerPage > 0 ? recordsPerPage : 10,
    },
  };
}
