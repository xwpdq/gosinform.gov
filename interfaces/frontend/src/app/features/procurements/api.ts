import type {
  ProcurementHistoryResponse,
  ProcurementSearchRequest,
  ProcurementSearchResponse,
  ProcurementStreamCompleteEvent,
  ProcurementStreamErrorEvent,
  ProcurementStreamEvent,
  ProcurementStreamItemEvent,
  ProcurementStreamMetaEvent,
  ProcurementStreamWarningEvent,
  TableFilters,
} from './types';

const API_PREFIX = '/api/v1';

async function parseResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    let detail = `HTTP ${response.status}`;
    try {
      const payload = (await response.json()) as { detail?: string };
      if (typeof payload.detail === 'string' && payload.detail.trim() !== '') {
        detail = payload.detail;
      }
    } catch {}
    throw new Error(detail);
  }

  return (await response.json()) as T;
}

export async function fetchProcurements(request: ProcurementSearchRequest): Promise<ProcurementSearchResponse> {
  const response = await fetch(`${API_PREFIX}/procurements/search`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(request),
  });

  return parseResponse<ProcurementSearchResponse>(response);
}

export async function fetchHistory(limit = 20): Promise<ProcurementHistoryResponse> {
  const response = await fetch(`${API_PREFIX}/procurements/history?limit=${limit}`);
  return parseResponse<ProcurementHistoryResponse>(response);
}

export interface ProcurementStreamHandlers {
  onMeta?: (event: ProcurementStreamMetaEvent) => void;
  onItem?: (event: ProcurementStreamItemEvent) => void;
  onWarning?: (event: ProcurementStreamWarningEvent) => void;
  onComplete?: (event: ProcurementStreamCompleteEvent) => void;
  onError?: (event: ProcurementStreamErrorEvent) => void;
}

function dispatchStreamEvent(event: ProcurementStreamEvent, handlers: ProcurementStreamHandlers): void {
  if (event.type === 'meta') {
    handlers.onMeta?.(event);
    return;
  }
  if (event.type === 'item') {
    handlers.onItem?.(event);
    return;
  }
  if (event.type === 'warning') {
    handlers.onWarning?.(event);
    return;
  }
  if (event.type === 'complete') {
    handlers.onComplete?.(event);
    return;
  }
  if (event.type === 'error') {
    handlers.onError?.(event);
  }
}

export async function streamProcurements(
  request: ProcurementSearchRequest,
  handlers: ProcurementStreamHandlers,
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch(`${API_PREFIX}/procurements/search/stream`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/x-ndjson',
    },
    body: JSON.stringify(request),
    signal,
  });

  if (!response.ok) {
    let detail = `HTTP ${response.status}`;
    try {
      const payload = (await response.json()) as { detail?: string };
      if (typeof payload.detail === 'string' && payload.detail.trim() !== '') {
        detail = payload.detail;
      }
    } catch {}
    throw new Error(detail);
  }

  if (!response.body) {
    throw new Error('Поток ответа недоступен.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const processBuffer = () => {
    let newlineIndex = buffer.indexOf('\n');
    while (newlineIndex >= 0) {
      const chunk = buffer.slice(0, newlineIndex).trim();
      buffer = buffer.slice(newlineIndex + 1);
      newlineIndex = buffer.indexOf('\n');

      if (!chunk) {
        continue;
      }

      try {
        const event = JSON.parse(chunk) as ProcurementStreamEvent;
        dispatchStreamEvent(event, handlers);
      } catch {
        handlers.onError?.({ type: 'error', detail: 'Некорректный формат потокового ответа.' });
      }
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      processBuffer();
    }

    buffer += decoder.decode();
    processBuffer();
  } finally {
    reader.releaseLock();
  }
}

export async function downloadExport(
  searchKey: string,
  format: 'csv' | 'json' | 'xlsx',
  filters: TableFilters,
): Promise<void> {
  const params = new URLSearchParams();
  params.set('search_key', searchKey);
  params.set('format', format);

  if (filters.law_type) {
    params.set('law_type', filters.law_type);
  }
  if (filters.customer_name_contains.trim()) {
    params.set('customer_name_contains', filters.customer_name_contains.trim());
  }
  if (filters.status_contains.trim()) {
    params.set('status_contains', filters.status_contains.trim());
  }
  if (filters.title_contains.trim()) {
    params.set('title_contains', filters.title_contains.trim());
  }
  if (filters.min_price.trim()) {
    params.set('min_price', filters.min_price.trim());
  }
  if (filters.max_price.trim()) {
    params.set('max_price', filters.max_price.trim());
  }

  const response = await fetch(`${API_PREFIX}/procurements/export?${params.toString()}`);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const blob = await response.blob();
  const disposition = response.headers.get('Content-Disposition') || '';
  const filenameMatch = disposition.match(/filename="?([^\"]+)"?/i);
  const filename = filenameMatch?.[1] || `procurements.${format}`;

  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}
