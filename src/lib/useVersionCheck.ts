import { useEffect, useState } from 'react';
import { BUILD_ID } from '@/lib/version';

interface RemoteVersion {
  buildId?: unknown;
}

export function useVersionCheck(): { updateAvailable: boolean } {
  const [updateAvailable, setUpdateAvailable] = useState(false);

  useEffect(() => {
    let mounted = true;

    const checkVersion = async () => {
      try {
        const response = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!response.ok) return;

        const data = await response.json() as RemoteVersion;
        const remoteBuildId = typeof data.buildId === 'string' ? data.buildId.trim() : '';
        if (mounted && remoteBuildId && remoteBuildId !== BUILD_ID) {
          setUpdateAvailable(true);
        }
      } catch {
        // Fail silent when offline/version.json is unavailable.
      }
    };

    void checkVersion();
    window.addEventListener('focus', checkVersion);
    const intervalId = window.setInterval(checkVersion, 5 * 60 * 1000);

    return () => {
      mounted = false;
      window.removeEventListener('focus', checkVersion);
      window.clearInterval(intervalId);
    };
  }, []);

  return { updateAvailable };
}
