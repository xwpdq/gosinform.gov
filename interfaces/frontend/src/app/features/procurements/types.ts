export type LawType = '44-FZ' | '223-FZ' | 'PP-615' | 'UNKNOWN';
export type CurrencyCode = 'RUB' | 'USD' | 'EUR' | 'OTHER';

export interface ProcurementLawsFilter {
  fz44: boolean;
  fz223: boolean;
  pp_rf_615: boolean;
}

export interface ProcurementSearchFilters {
  laws: ProcurementLawsFilter;
  price_from: number | null;
  price_to: number | null;
  currency_id: number;
  publish_date_from: string | null;
  publish_date_to: string | null;
  appl_submission_close_date_from: string | null;
  appl_submission_close_date_to: string | null;
  sort_by: string;
  sort_direction_desc: boolean;
  search_filter: string;
  records_per_page: number;
}

export interface ProcurementSearchRequest {
  inn?: string | null;
  raw_query_url?: string | null;
  filters: ProcurementSearchFilters;
  fetch_all_pages: boolean;
  refresh_cache: boolean;
}

export interface ProcurementNormalizedQuery {
  search_string: string;
  laws: ProcurementLawsFilter;
  price_from: number | null;
  price_to: number | null;
  currency_id: number;
  publish_date_from: string | null;
  publish_date_to: string | null;
  appl_submission_close_date_from: string | null;
  appl_submission_close_date_to: string | null;
  sort_by: string;
  sort_direction_desc: boolean;
  search_filter: string;
  records_per_page: number;
  page_number: number;
}

export interface ProcurementLot {
  lot_number: string | null;
  title: string | null;
  price: number | null;
  currency: CurrencyCode;
  raw_fields: Record<string, string>;
}

export interface ProcurementDocument {
  title: string;
  url: string;
  published_at: string | null;
}

export interface ProcurementItem {
  notice_info_id: string;
  law_type: LawType;
  registry_number: string | null;
  title: string | null;
  customer_name: string | null;
  customer_inn: string | null;
  publish_date: string | null;
  update_date: string | null;
  start_price: number | null;
  currency: CurrencyCode;
  status: string | null;
  notice_url: string;
  lots: ProcurementLot[];
  documents: ProcurementDocument[];
  raw_fields: Record<string, unknown>;
}

export interface ProcurementSearchResponse {
  search_key: string;
  normalized_query: ProcurementNormalizedQuery;
  total_found: number;
  pages_scanned: number;
  items: ProcurementItem[];
  is_partial: boolean;
  warnings: string[];
  from_cache: boolean;
  cached_at: string | null;
}

export interface ProcurementStreamMetaEvent {
  type: 'meta';
  search_key: string;
  normalized_query: ProcurementNormalizedQuery;
  total_found: number;
  pages_scanned: number;
  total_items: number;
  warnings: string[];
  from_cache: boolean;
  cached_at: string | null;
}

export interface ProcurementStreamItemEvent {
  type: 'item';
  search_key: string;
  index: number;
  total_items: number;
  item: ProcurementItem;
}

export interface ProcurementStreamWarningEvent {
  type: 'warning';
  search_key: string;
  detail: string;
}

export interface ProcurementStreamCompleteEvent {
  type: 'complete';
  search_key: string;
  total_found: number;
  pages_scanned: number;
  items_count: number;
  is_partial: boolean;
  warnings: string[];
  from_cache: boolean;
  cached_at: string | null;
}

export interface ProcurementStreamErrorEvent {
  type: 'error';
  detail: string;
}

export type ProcurementStreamEvent =
  | ProcurementStreamMetaEvent
  | ProcurementStreamItemEvent
  | ProcurementStreamWarningEvent
  | ProcurementStreamCompleteEvent
  | ProcurementStreamErrorEvent;

export interface ProcurementHistoryEntry {
  search_key: string;
  created_at: string;
  search_string: string;
  total_found: number;
  pages_scanned: number;
  status: 'ok' | 'partial' | 'empty' | 'error';
}

export interface ProcurementHistoryResponse {
  entries: ProcurementHistoryEntry[];
}

export interface TableFilters {
  law_type: string;
  customer_name_contains: string;
  status_contains: string;
  title_contains: string;
  min_price: string;
  max_price: string;
}
