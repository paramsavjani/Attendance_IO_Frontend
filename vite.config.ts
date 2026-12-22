import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

/**
 * The public pages get their own HTML file, with their own title and canonical link. Sharing the home page's made
 * Google treat them as copies of it. The app inside is the same.
 */
const PUBLIC_PAGES = [
  { path: "privacy-policy", title: "Privacy Policy | Attendance IO", description: "What Attendance IO stores about your attendance and account, how it is used, and how to have it deleted." },
  { path: "delete-account", title: "Delete Your Account | Attendance IO", description: "How to delete your Attendance IO account and the data that is removed with it." },
];

function publicPages(): Plugin {
  return {
    name: "public-pages",
    apply: "build",
    enforce: "post",
    generateBundle(_, bundle) {
      const home = bundle["index.html"];
      if (home?.type !== "asset") return;
      const html = String(home.source);
      for (const page of PUBLIC_PAGES) {
        const source = html
          .replace(/<title>[^<]*/, `<title>${page.title}`)
          .replace(/(<meta (?:name="description"|property="og:description") content=")[^"]*/g, `$1${page.description}`)
          .replace(/(<meta property="og:title" content=")[^"]*/, `$1${page.title}`)
          .replace(/((?:rel="canonical" href|property="og:url" content)="https:\/\/[^/"]+\/)/g, `$1${page.path}`)
          .replace(/\s*<script type="application\/ld\+json">.*?<\/script>/s, "");
        this.emitFile({ type: "asset", fileName: `${page.path}/index.html`, source });
      }
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(() => ({
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [react(), publicPages()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        // Split large vendor libraries out of the main bundle so each chunk
        // stays under the 500 kB warning limit and caches independently.
        manualChunks(id) {
          // Rollup's shared CommonJS helper goes with React, the chunk everything else already depends on.
          // Not in vendor: React needs the helper too, so vendor <-> react would load in a cycle (black screen).
          // Not left alone either: it would land in the lazy pdf.js chunk and load pdf.js at startup.
          if (id.includes("commonjsHelpers")) return "react";
          if (!id.includes("node_modules")) return;
          // pdf.js is only imported when a JD PDF is opened, so keep it out of the vendor chunk loaded at start
          if (/[\\/]node_modules[\\/]pdfjs-dist[\\/]/.test(id)) return "pdfjs";
          if (/[\\/]node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler|@remix-run)[\\/]/.test(id)) return "react";
          if (/[\\/]node_modules[\\/](recharts|d3-[^\\/]+|victory-vendor)[\\/]/.test(id)) return "charts";
          if (/[\\/]node_modules[\\/](react-markdown|remark-[^\\/]+|rehype-[^\\/]+|micromark[^\\/]*|mdast-[^\\/]+|hast-[^\\/]+|unified|unist-[^\\/]+|vfile[^\\/]*)[\\/]/.test(id)) return "markdown";
          if (/[\\/]node_modules[\\/]@capacitor/.test(id) || /[\\/]node_modules[\\/]@capgo[\\/]/.test(id) || /[\\/]node_modules[\\/]@capacitor-community[\\/]/.test(id)) return "capacitor";
          return "vendor";
        },
      },
    },
  },
  // Use absolute asset paths for Capacitor (served from https://localhost).
  // This avoids blank screens if the app is opened on a non-root route.
  base: '/',
}));
