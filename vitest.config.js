import { defineConfig, configDefaults } from 'vitest/config'

// Let each test environment use its own logging default.
delete process.env.LOG_FORMAT

export default defineConfig({
  oxc: {
    jsx: {
      runtime: 'automatic',
      importSource: 'preact'
    }
  },
  resolve: {
    alias: {
      react: 'preact/compat',
      'react-dom': 'preact/compat'
    }
  },
  test: {
    globals: true,
    environment: 'node',
    clearMocks: true,
    deps: {
      optimizer: {
        client: {
          enabled: true,
          include: [
            'preact',
            'preact/compat',
            'preact/hooks',
            'lucide-preact',
            '@testing-library/preact',
            '@base-ui/react/menu',
            '@base-ui/react/popover',
            '@base-ui/react/slider',
            'react-colorful'
          ]
        }
      }
    },
    server: {
      deps: {
        // UI dependencies must resolve through our Preact aliases.
        // Inline OpenLayers too so its class identities stay consistent with optimisation enabled.
        // Transform optimiser chunks too: their external React imports need the aliases,
        // and shared chunks must keep one identity with and without Vite's version query.
        inline: [/\/\.vite\/vitest\//, /@dnd-kit/, /@base-ui/, /use-sync-external-store/, 'react-colorful', 'ol']
      }
    },
    coverage: {
      provider: 'v8',
      reportsDirectory: './coverage',
      reporter: ['text', 'lcov'],
      include: ['src/**/*.{js,jsx}'],
      exclude: [
        ...configDefaults.exclude,
        'src/client/stylesheets/**',
        'src/**/*.stories.{js,jsx}',
        '.public',
        'coverage',
        'postcss.config.js',
        'stylelint.config.js',
        'vitest.config.js',
        '.sonarlint',
        'babel.config.cjs'
      ],
      thresholds: {
        lines: 90,
        functions: 90,
        statements: 90,
        branches: 90
      }
    }
  }
})
