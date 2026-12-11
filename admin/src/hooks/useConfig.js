import { useContext } from 'react';
import { ConfigContext } from '../Context/configContext';

export const useConfig = () => {
    const config = useContext(ConfigContext);
    if (!config) throw new Error('useConfig must be used inside a ConfigProvider');
    return config;
};

export default useConfig;
