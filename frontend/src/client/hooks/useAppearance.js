import { useEffect, useState } from 'react';
import {
  getAppearanceSnapshot,
  subscribeAppearance,
} from '../../admin/services/api/appearance';

export function useAppearance() {
  const [config, setConfig] = useState(() => getAppearanceSnapshot());

  useEffect(() => {
    const sync = () => setConfig(getAppearanceSnapshot());
    const unsub = subscribeAppearance(sync);
    const onStorage = (event) => {
      if (event.key === 'ecom_appearance_config_v1') sync();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      unsub();
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  return config;
}

export default useAppearance;
