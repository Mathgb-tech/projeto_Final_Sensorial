declare const SENSORIAL_API_URL: string;
declare const SENSORIAL_MAPTILER_API_KEY: string;

export const environment = {
  apiUrl: SENSORIAL_API_URL,
  maptilerApiKey: typeof SENSORIAL_MAPTILER_API_KEY === 'string' ? SENSORIAL_MAPTILER_API_KEY : '',
};
