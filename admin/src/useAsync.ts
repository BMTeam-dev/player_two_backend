import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from './api';

/** Carrega ao montar e quando `deps` mudam; `reload` repete. Ignora respostas de uma chamada antiga. */
export function useAsync<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(null);
    load().then(
      result => current && (setData(result), setLoading(false)),
      (e: unknown) => current && (setError(errorMessage(e)), setLoading(false)),
    );
    return () => {
      current = false;
    };
  }, [...deps, version]);

  const reload = useCallback(() => setVersion(v => v + 1), []);
  return { data, setData, error, loading, reload };
}
