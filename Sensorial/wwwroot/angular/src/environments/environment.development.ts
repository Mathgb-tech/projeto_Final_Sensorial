declare const SENSORIAL_MAPTILER_API_KEY: string;

export const environment = {
  apiUrl: 'https://localhost:7201/api',
  maptilerApiKey: typeof SENSORIAL_MAPTILER_API_KEY === 'string' ? SENSORIAL_MAPTILER_API_KEY : '',
};
