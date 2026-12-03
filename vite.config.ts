import { guardReactDomReads } from "./scripts/guard-react-dom-reads";
import vinext from "vinext";
import { defineConfig } from "vite";

export default defineConfig({
  resolve: { alias: [{ find: /^react-native$/, replacement: "react-native-web" }] },
  // Bundle RN Web's CommonJS styling dependencies for the Vite development SSR runner.
  environments: { ssr: { optimizeDeps: { include: ["react-native-web"] } } },
  server: {
    // Forwarding a browser error during HMR reconnect can itself reject and repeat.
    forwardConsole: false,
  },
  optimizeDeps: { rolldownOptions: { plugins: [guardReactDomReads()] } },
  plugins: [guardReactDomReads(), vinext()],
});
