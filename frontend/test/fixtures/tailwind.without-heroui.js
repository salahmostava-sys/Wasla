import config from '../../tailwind.config.js';
import { heroUIPlugin } from '../../tailwind.heroui.js';

export default {
  ...config,
  content: [],
  plugins: config.plugins.filter((plugin) => plugin !== heroUIPlugin),
};
