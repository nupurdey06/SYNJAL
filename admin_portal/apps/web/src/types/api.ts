export interface PageMeta {
  page: number;
  limit: number;
  total: number;
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
  meta?: PageMeta;
}

export interface ApiErrorBody {
  success: false;
  statusCode: number;
  errorCode: string;
  message: string;
  correlationId: string;
  timestamp: string;
}
