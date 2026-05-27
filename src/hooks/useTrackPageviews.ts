import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { capturePageview } from '../lib/posthog';

export function useTrackPageviews() {
  const location = useLocation();

  useEffect(() => {
    capturePageview(location.pathname + location.search);
  }, [location.pathname, location.search]);
}
